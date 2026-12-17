import { ledger, funds, supplies, money, researching, installs } from '../economy.js';
import { clearHeld } from '../notify.js';
import { fill } from '../player.js';
import { el, modal, toast } from '../util.js';
import { saveManager, gameState, addLogEntry, snapshotSim, restoreSim, anchorAway, restartGame, isEjected, ejectedState } from '../persist.js';
import * as campaigns from '../campaigns.js';
import { sim, clockText } from '../sim.js';
import { requestSync } from '../sync.js';
import missionManager from '../../../game/systems/missionManager.js';
import { all as repAll, history as repHistory, label as repLabel } from '../reputation.js';

const entryText = (e) => (e.logbook ? fill(e.logbook.content) : '');
/** Who wrote an entry: A.R.I.A (her own save points) or the Captain. Older mission logs have no author of her own: they start "ARIA,". */
export function authorOf(l) {
  const a = l.author && l.author.name, aria = /^A\.?R\.?I\.?A$/i.test(a || '') || (l.type === 'mission_log' && /^ARIA,/.test(l.content || ''));
  return aria ? 'A.R.I.A, ship computer' : `${a || 'Captain'}${l.author && l.author.role && a !== 'Captain' ? ', ' + l.author.role : ''}`;
}
const COLD = 'Load a logbook to carry on. Until then the ship is waiting.';

export function mount(body, ctx) {
  body.classList.add('log-st');
  const list = el('div', { class: 'log-list' });
  const book = () => saveManager.getActiveLogbook();

  const add = el('button', { class: 'btn primary', text: '+ New entry', onclick: () => {
    const ta = el('textarea', { placeholder: "Captain's log…" });
    modal({ title: 'New log entry', body: ta, actions: [{ label: 'Cancel' }, { label: 'Save', primary: true, run: () => {
      if (!ta.value.trim()) return;
      addLogEntry(ta.value.trim(), { type: 'personal_log' }); toast('Log entry saved'); requestSync(); render();
    } }] });
    setTimeout(() => ta.focus(), 50);
  } });
  const title = el('div', { class: 'lbl grow' });
  // two pages: the entries, and Standings (how the groups think of us: quiet, no numbers)
  const entriesPane = el('div', { style: 'display:flex;flex-direction:column;flex:1;min-height:0;gap:0.7rem' }, el('div', { class: 'row' }, add, title), list);
  const standPane = el('div', { class: 'log-list', style: 'display:none' }), accPane = el('div', { class: 'log-list', style: 'display:none' });
  const lbPane = el('div', { style: 'display:none;flex-direction:column;flex:1;min-height:0;gap:0.7rem' });
  let page = isEjected() ? 'logbooks' : 'entries';
  const tabs = el('div', { class: 'tabs' });
  const note = el('div', { class: 'lb-note', style: 'color:var(--amber, #FFB838);min-height:1.2rem' });
  const say = (t) => { note.textContent = t; };
  const paintTabs = () => {
    const cold = isEjected();   // nothing is loaded: the Logbooks page is the only page
    if (cold) page = 'logbooks';
    tabs.replaceChildren(...[['entries', 'Entries'], ['standings', 'Standings'], ['accounts', 'Accounts'], ['logbooks', 'Logbooks']].map(([id, t]) => el('button', { class: 'btn chip' + (page === id ? ' on' : '') + (cold && id !== 'logbooks' ? ' off' : ''), 'aria-disabled': cold && id !== 'logbooks' ? 'true' : null, text: t, onclick: () => {
      if (cold && id !== 'logbooks') { say(COLD); return; }
      page = id; paintTabs(); if (id === 'standings') paintStandings(); if (id === 'accounts') paintAccounts(); if (id === 'logbooks') paintBooks(); } })));
    entriesPane.style.display = page === 'entries' ? 'flex' : 'none'; standPane.style.display = page === 'standings' ? '' : 'none'; accPane.style.display = page === 'accounts' ? '' : 'none'; lbPane.style.display = page === 'logbooks' ? 'flex' : 'none';
  };
  // ---- Logbooks (owner, 2026-12-17): the files on this device. Eject puts the logbook away (the ship stays as it is); Load carries on with the same one, or starts another at its latest entry.
  let held = null;   // the strip under the list: the eject toast, remove, or "what is this?" for an imported file
  const strip = (tone, title, text, buttons) => {
    const c = el('div', { class: 'card lb-strip', style: `border:2px solid ${tone === 'bad' ? '#E04358' : '#FFB838'};background:#0C213D` },
      el('h3', { text: title, style: `color:${tone === 'bad' ? '#E04358' : '#FFB838'};font-size:1.1rem;margin-bottom:0.4rem` }), text ? el('p', { text }) : null,
      el('div', { class: 'actions', style: 'margin-top:0.7rem;display:flex;gap:0.6rem;justify-content:flex-end' }, buttons.map(([t, cls, run]) => el('button', { class: `btn chip ${cls || ''}`, text: t, onclick: () => { held = null; paintBooks(); if (run) run(); } }))));
    return c;
  };
  const fileIn = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async (e) => {
    const f = e.target.files[0]; fileIn.value = ''; if (!f) return;
    const r = await saveManager.previewLogbook(f);
    if (!r.ok) { held = strip('bad', 'This file cannot be added', r.error || 'It is not a logbook.', [['OK', 'primary']]); paintBooks(); return; }
    const sm = r.summary, dup = r.sameId || (r.sameCampaign || []).length;
    held = strip(dup ? 'warn' : 'info', sm.name, `${sm.description ? sm.description + ' ' : ''}${sm.entries} entries${sm.missions ? `, ${sm.missions} missions` : ''}.${sm.openingEntry ? ` Opening: "${sm.openingEntry.slice(0, 110)}"` : ''}${dup ? ' You already have a copy of this logbook on this device. Both will be kept.' : ''}`,
      [[dup ? 'Keep both' : 'Add to the list', 'primary', async () => { try { const lb = await campaigns.importFile(f); say(`${lb.name} is on the list.`); } catch (err) { say(err.message || 'Import failed'); } paintBooks(); }], ['Not now']]);
    paintBooks();
  } });
  function ejectToast() {
    held = strip('warn', 'Eject the logbook?', 'Make a logbook entry to save your progress. All unsaved progress will be lost.', [['Eject', 'warn', () => { campaigns.eject(); say(''); paintTabs(); paintBooks(); }], ['Cancel']]);
    paintBooks();
  }
  function paintBooks() {
    const cold = isEjected(), ej = ejectedState(), dim = 'color:var(--dim)';
    const rows = campaigns.shelf().map((r) => {
      const loaded = !cold && r.active, mine = cold && ej && ej.id === r.id;
      const info = [!r.hasProgress ? 'Never loaded' : null, r.captain ? `${r.captain}` : null, r.day ? `day ${r.day}` : null, `${r.entries} entr${r.entries === 1 ? 'y' : 'ies'}`].filter(Boolean).join(', ');
      const act = el('div', { class: 'actions', style: 'gap:0.6rem' }, el('button', { class: 'btn chip', text: 'Export', onclick: () => { try { if (loaded) snapshotSim(); saveManager.exportLogbook(r.id); } catch (e) { say('Export failed.'); console.error(e); } } }),
        loaded ? el('button', { class: 'btn warn chip', text: 'Eject', onclick: ejectToast }) : null,
        cold ? el('button', { class: 'btn primary chip', text: 'Load', onclick: async () => { try { const how = await campaigns.load(r.id); if (how === 'continued') { say(''); paintTabs(); paintBooks(); ctx.refresh && ctx.refresh(); } } catch (e) { say(e.message); } } }) : null,
        !loaded && !campaigns.isBase(r.id) ? el('button', { class: 'btn warn chip', text: 'Remove', onclick: () => { held = strip('bad', `Remove ${r.name}?`, 'The logbook file is deleted from this device, with all its entries. Export it first if you want to keep it.',
          [['Remove', 'warn', async () => { try { await campaigns.remove(r.id); say(`${r.name} is removed.`); } catch (e) { say(e.message); } paintBooks(); }], ['Not now']]); paintBooks(); } }) : null);
      return el('div', { class: 'card lbook', 'data-state': loaded ? 'loaded' : 'ejected', style: loaded ? 'border-color:var(--green, #3DDC84)' : '' },
        el('div', { class: 'meta' }, el('span', { text: loaded ? 'LOADED' : 'EJECTED' }), el('span', { text: mine ? 'ship kept: ' + info : info })), el('h3', { text: r.name }), el('p', { text: r.description }), act);
    });
    lbPane.replaceChildren(el('div', { class: 'row' }, el('button', { class: 'btn primary', text: 'Import a logbook', onclick: () => fileIn.click() }), fileIn,
      el('div', { class: 'lbl grow', text: cold ? 'No logbook loaded' : 'Logbook files on this device' })), note, ...(held ? [held] : []), el('div', { class: 'log-list', style: held ? 'flex:none;width:100%;max-height:45%' : '' }, rows));
  }
  const WORDS = { Hostile: 'They will not deal with us.', Cold: 'They keep us at arm\'s length.', Neutral: 'No opinion either way.', Warm: 'They speak well of us.', Trusted: 'They would vouch for us.' };
  function paintStandings() {
    const dim = 'color:var(--dim)';
    const hist = repHistory().filter((h) => h.why && Object.values(h.d).some((d) => Math.abs(d) >= 1.5)).slice(-8).reverse();
    standPane.replaceChildren(
      el('div', { class: 'card' }, el('div', { class: 'lbl', text: 'How the groups regard the Aqua Nova' }),
        ...repAll().map((f) => el('div', { style: 'display:flex;gap:1rem;align-items:baseline;margin-top:0.6rem' },
          el('b', { style: 'min-width:13rem', text: f.name }), el('span', { style: 'min-width:5rem', text: f.tier }), el('span', { style: dim, text: WORDS[f.tier] })))),
      el('div', { class: 'card' }, el('div', { class: 'lbl', text: 'Recent' }),
        ...(hist.length ? hist.map((h) => el('p', { style: 'margin-top:0.5rem;' + dim, text: `${h.why}: ` + Object.entries(h.d).filter(([, d]) => Math.abs(d) >= 1.5).map(([g, d]) => `${repLabel(g)} ${d > 0 ? 'up' : 'down'}`).join(', ') })) : [el('p', { style: 'margin-top:0.5rem;' + dim, text: 'Nothing yet.' })])));
  }
  // Accounts (owner, 2026-11-30): the ship's money. Funds and supplies, what is being researched and fitted, and every payment in and out.
  function paintAccounts() {
    const dim = 'color:var(--dim)', when = (c) => clockText(c);
    const L = ledger().slice().reverse(), inn = L.filter((x) => x.a > 0).reduce((a, x) => a + x.a, 0), out = L.filter((x) => x.a < 0).reduce((a, x) => a - x.a, 0);
    const work = [...researching().map((r, i) => `Lab: ${r.name} (${i ? 'queued' : `${Math.ceil(r.left / 3600)} h research left`})`), ...installs().map((j) => `${j.where === 'dock' ? 'Dry dock' : 'Engineering'}: ${j.name} (${Math.ceil(j.left / 3600)} h to fit)`)];
    accPane.replaceChildren(
      el('div', { class: 'card' }, el('div', { class: 'lbl', text: 'The ship\'s account' }),
        el('div', { style: 'display:flex;gap:2.5rem;margin-top:0.5rem;align-items:baseline' }, el('b', { style: 'font-size:1.6rem', text: money(funds()) }), el('span', { text: `Supplies ${Math.round(supplies())}%` }), el('span', { style: dim, text: `Shown: ${money(inn)} in, ${money(out)} out` }))),
      el('div', { class: 'card' }, el('div', { class: 'lbl', text: 'Under way' }), ...(work.length ? work.map((w) => el('p', { style: 'margin-top:0.4rem', text: w })) : [el('p', { style: 'margin-top:0.4rem;' + dim, text: 'No research or fitting under way.' })])),
      el('div', { class: 'card' }, el('div', { class: 'lbl', text: 'Ledger' }), ...(L.length ? L.map((x) => el('div', { class: 'acc-row' }, el('span', { style: dim, text: when(x.c) }), el('b', { class: x.a < 0 ? 'out' : 'in', text: `${x.a < 0 ? '−' : '+'}${money(Math.abs(x.a))}` }), el('span', { text: x.why }))) : [el('p', { style: 'margin-top:0.4rem;' + dim, text: 'Nothing yet.' })])));
  }
  body.append(tabs, entriesPane, standPane, accPane, lbPane); paintTabs(); paintBooks();
  const onLock = () => { if (isEjected()) { page = 'logbooks'; paintTabs(); paintBooks(); say(COLD); } };
  document.addEventListener('logbook-locked', onLock);

  function revert(entry) {
    modal({ title: 'Revert to this entry?', body: el('p', { text: 'The ship and mission return to this moment. Later entries are removed.' }),
      actions: [{ label: 'Cancel' }, { label: 'Revert', primary: true, kind: 'danger', run: () => {
        try { saveManager.revertToEntry(entry.logbook.entryId); saveManager.flush(); restoreSim(); anchorAway(); missionManager.restoreFromState(); missionManager.rearm(); clearHeld(); document.dispatchEvent(new CustomEvent('game-reverted')); sim.touch(); requestSync(); toast('Reverted'); ctx.refreshScene && ctx.refreshScene(); render(); } catch (e) { toast(e.message, 'error'); }
      } }] });
  }

  function restart() {
    modal({ title: 'Restart from the beginning?', body: el('p', { text: 'The game returns to M.LOG-0001. Every later logbook entry, journal note, task and mission progress is removed, on the iPad and on the iPhone. Export the logbook first if you want a copy.' }),
      actions: [{ label: 'Cancel' }, { label: 'Restart', primary: true, kind: 'danger', run: () => {
        try { restartGame(); } catch (e) { toast(e.message, 'error'); }
      } }] });
  }

  function render() {
    const lb = book();
    title.textContent = lb ? lb.name : 'No logbook';
    const entries = lb && lb.entries ? [...lb.entries].filter((e) => !['journal', 'discovery_log'].includes(e.logbook && e.logbook.type)).reverse() : [];   // mission reports and the Captain's own entries; notes live in the PED (journal, findings)
    list.replaceChildren(...(entries.length ? entries.map((e) => {
      const l = e.logbook, tasks = l.tasks || [];   // a logbook entry is a document: it lists its tasks and never crosses them out
      return el('div', { class: 'card entry' },
        el('div', { class: 'meta' }, el('span', { text: new Date(l.timestamp).toLocaleString() }), el('span', { text: l.entryId })),
        el('h3', { text: (l.type || 'log').replace(/_/g, ' ') }),
        el('div', { class: 'meta', style: 'margin:0 0 0.3rem' }, el('span', { class: 'by', text: 'Written by ' + authorOf(l) })),
        el('p', { text: entryText(e) }),
        tasks.length ? el('ul', {}, tasks.map((t) => el('li', { text: t }))) : null,
        l.entryId === 'M.LOG-0001' && e.gameSnapshot ? el('div', { class: 'actions' }, el('button', { class: 'btn warn chip', text: 'Restart from the beginning', onclick: restart })) :
        e.gameSnapshot && e.metadata && e.metadata.canRevert !== false ? el('div', { class: 'actions' }, el('button', { class: 'btn warn chip', text: 'Revert', onclick: () => revert(e) })) : null);
    }) : [el('div', { class: 'empty', text: 'No entries yet.' })]));
  }
  render();
  return { update() {}, destroy() { document.removeEventListener('logbook-locked', onLock); } };
}
