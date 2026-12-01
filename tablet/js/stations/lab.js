// Science Lab: samples from the ROV, timed analysis on three instruments, and research topics.
import { tell } from '../notify.js';
import { sim } from '../sim.js';
import { el, toast } from '../util.js';
import { drawScreen } from '../analysisView.js';
import { funds, supplies, money, installs, priceOf, supOf, atDryDock, researching, researched, reorder, pendingGrants, RELATED_OFF, GRANT_ANALYSIS } from '../economy.js';
import { SAMPLE_KINDS, LABS, TOPICS, samples, sampleName, jobs, points, research, startAnalysis, startTopic, tickLab } from '../science.js';

const fmt = (secs) => { const m = Math.max(0, Math.ceil(secs / 60)); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };

// upgrade groups (owner, 2026-12-01)
const CATS = [['AURAs'], ['Ship'], ['Remora'], ['Tern']];
const catOf = (t) => (t.id.startsWith('aura-') ? 'AURAs' : t.id.startsWith('shuttle-') ? 'Tern' : t.id.startsWith('rov-') ? 'Remora' : 'Ship');
export function mount(body, ctx) {
  body.style.flexDirection = 'column';
  let tab = ctx.labTab || 'samples', sig = '', screens = [], shown = {}, raf = 0, alive = true;
  const tabs = el('div', { class: 'tabs' });
  const view = el('div', { class: 'tab-body', style: 'flex:1;min-height:0' });
  const only = !!ctx.labOnly;   // opened from a bench, not the main computer: one page, no tabs
  body.append(...(only ? [view] : [tabs, view]));
  const go = (t) => { tab = t; sig = ''; update(); };

  function update() {
    tickLab();
    const s = sim.s, sm = samples(), jb = jobs(), pts = points(), done = research.done();
    const next = JSON.stringify([tab, sm, jb.map((j) => [j.sample, Math.floor((j.end - s.clock) / 60)]), pts, done, Math.round(supplies()), installs().map((j) => [j.id, Math.ceil(j.left / 3600), !!j.stalled, !!j.paused]), researching().map((r) => [r.id, Math.ceil(r.left / 3600)]), atDryDock()]);
    if (next === sig) return;
    sig = next;
    tabs.replaceChildren(...[['samples', 'Samples'], ['analysis', 'Analysis'], ['research', 'Upgrades']].map(([id, label]) =>
      el('button', { class: 'btn chip' + (tab === id ? ' on' : ''), text: label, onclick: () => go(id) })));
    screens = []; view.className = 'tab-body' + (tab === 'research' ? ' bay-grid lab-res' : tab === 'analysis' ? ' lab-an' : '');   // laid out to fit the screen without scrolling
    if (tab === 'samples') {
      view.replaceChildren(...(sm.length ? [...sm].reverse().map((q) => el('div', { class: 'card task' },
        el('div', { class: 'grow' }, el('h3', { text: sampleName(q, sm) }),
          el('p', { style: 'color:var(--dim)', text: `${q.site} · ${q.tool} · ${q.status === 'done' ? q.result : q.status === 'running' ? 'being analysed' : 'waiting for analysis'}` })),
        q.status === 'done' ? el('span', { class: 'ok', text: 'Done' }) : q.status === 'running' ? el('span', { style: 'color:var(--amber)', text: 'Running' })
          : only ? el('span', { style: 'color:var(--dim)', text: 'Waiting' }) : el('button', { class: 'btn chip', text: 'Analyse', onclick: () => go('analysis') }))) :
        [el('div', { class: 'empty', text: 'No samples yet. Launch Remora from the Science Lab and collect some.' })]));
    } else if (tab === 'analysis') {
      view.replaceChildren(...Object.entries(LABS).map(([id, lab]) => {
        const job = jb.find((j) => j.lab === id), raw = sm.filter((q) => q.status === 'raw' && SAMPLE_KINDS[q.kind].lab === id);
        const running = job && sm.find((q) => q.id === job.sample), finished = sm.filter((q) => q.status === 'done' && SAMPLE_KINDS[q.kind].lab === id);
        const canvas = el('canvas', { class: 'an-screen', 'aria-label': `${lab.name} display` });
        screens.push({ id, canvas });
        return el('div', { class: 'card' }, canvas, el('div', { class: 'grow' }, el('h3', { text: lab.name }),
          el('p', { style: 'color:var(--dim);margin:0.3rem 0' }, job ? `Running ${sampleName(sm.find((q) => q.id === job.sample) || { kind: 'water', site: '', id: job.sample }, sm)}. ${fmt(job.end - s.clock)} left.` : 'Idle.'),
          el('div', { class: 'row' }, ...(running ? [] : raw.map((q) => el('button', { class: 'btn chip', text: `Run ${sampleName(q, sm)}`, onclick: () => {
            if (startAnalysis(q.id)) tell('science', `${lab.name}: ${sampleName(q, sm)} started`); sig = ''; update(); } })))),
          el('div', { class: 'row' }, ...(!job ? [...finished].reverse().slice(0, 4).map((q) => el('button', { class: 'btn chip' + (shown[id] === q.id ? ' on' : ''), text: `Show ${sampleName(q, sm)}`, onclick: () => { shown[id] = shown[id] === q.id ? null : q.id; sig = ''; update(); } })) : [])),
          !job && !raw.length && !finished.length && el('p', { style: 'color:var(--dim)', text: 'No samples for this instrument.' })));   // screen on the left, words and buttons on the right
      }));
    } else {
      // Upgrades (owner, 2026-11-30): bought with money, then installed in the dry dock at the UOA base or at sea by Engineering
      const ins = installs(), hrs = (sec) => { const h = Math.ceil(sec / 3600); return h >= 48 ? `${Math.round(h / 24)} days` : `${h} h`; };
      view.replaceChildren(el('div', { class: 'card econ' },
          el('div', {}, el('div', { class: 'lbl', text: 'Funds' }), el('div', { class: 'num', text: money(funds()) })),
          el('div', {}, el('div', { class: 'lbl', text: 'Supplies' }), el('div', { class: 'num', text: `${Math.round(supplies())}%` })),
          el('p', { style: 'color:var(--dim)', text: `Fund an upgrade and my research team takes it on, while I keep analysing samples. Then it is fitted. Grants: ${money(GRANT_ANALYSIS)} for each new finding, paid when the findings reach UOA (Comms: Transmit report)${pendingGrants() ? `; ${money(pendingGrants())} waiting to be sent` : ''}. Dry-dock work needs the ship alongside at ${sim.dockPoi() ? sim.dockPoi().name : 'the UOA base'}${atDryDock() ? ' (we are there)' : ''}.` })),
        // what the research team is on now (owner, 2026-12-02: "better feedback of what they are researching and how long")
        (() => { const q = researching(); if (!q.length) return el('div', { class: 'card lab-now' }, el('div', { class: 'lbl', text: 'Research team' }), el('p', { style: 'color:var(--dim)', text: 'Idle. Fund an upgrade below and they start on it at once.' }));
          const r = q[0], f = 1 - r.left / r.total;
          return el('div', { class: 'card lab-now' }, el('div', { class: 'lbl', text: 'Research team: working on' }),
            el('div', { class: 'row' }, el('b', { text: r.name }), el('span', { class: 'warn', text: `${Math.round(f * 100)}% · ${hrs(r.left)} left` })),
            el('div', { class: 'lab-bar' }, el('i', { style: `width:${(f * 100).toFixed(1)}%` })),
            q.length > 1 ? el('p', { style: 'color:var(--dim)', text: `Next: ${q.slice(1).map((x) => x.name).join(', ')}.` }) : null); })(),
        // grouped by what they improve (owner, 2026-12-01), each with its requirements on lines of their own
        ...CATS.flatMap(([cat, test]) => { const list = TOPICS.filter((t) => catOf(t) === cat); return list.length ? [el('h3', { class: 'lab-cat', text: cat }), ...list.map((t) => {
          const rq = researching(), ri = rq.findIndex((x) => x.id === t.id), j = ins.find((x) => x.id === t.id), p = priceOf(t), off = p < t.price;
          const need = t.requires ? TOPICS.find((x) => x.id === t.requires) : null;
          // owner, 2026-12-01: Research, Labor and Supplies for every upgrade, and "Needs dry dock" where the yard has to fit it
          const reqs = el('div', { class: 'lab-req' }, el('b', { text: 'Requirements:' }), el('span', { text: `Research ${t.rh || 6} h` }),
            el('span', { text: `Labor ${hrs(t.install.h * 3600)}` }), el('span', { text: `Supplies ${supOf(t)}%` }),
            t.install.where === 'dock' ? el('span', { class: 'warn', text: 'Needs dry dock' }) : null,
            need ? el('span', { text: `First: ${need.name}` }) : null);
          const mv = (d) => el('button', { class: 'btn chip', text: d < 0 ? '▲' : '▼', disabled: d < 0 ? ri === 0 : ri === rq.length - 1, onclick: () => { reorder('res', t.id, d); sig = ''; update(); } });
          const state = done.includes(t.id) ? el('span', { class: 'ok', text: 'Installed' })
            : ri >= 0 ? el('div', { class: 'row' }, el('span', { class: 'warn', text: ri ? `Research queued (#${ri + 1})` : `Researching: ${Math.round(100 * (1 - rq[0].left / rq[0].total))}%, ${hrs(rq[0].left)} left` }), rq.length > 1 ? mv(-1) : null, rq.length > 1 ? mv(1) : null)
            : j ? el('span', { class: 'warn', text: j.where === 'dock' ? (atDryDock() ? `Unlocked. Yard: ${hrs(j.left)} left` : `Unlocked. Waiting for the dry dock (${hrs(j.left)})`) : j.stalled ? 'Unlocked. Fitting stopped: no supplies' : j.paused ? 'Unlocked. Engineering: repairs first' : `Unlocked. Engineering: ${hrs(j.left)} on its list` })
            : el('button', { class: 'btn chip', text: `Fund ${money(p)}`, disabled: funds() < p || (t.requires && !done.includes(t.requires) && !researched(t.requires)), onclick: () => {
              const r = startTopic(t.id);
              if (r.ok) { const q = researching(), at = q.findIndex((x) => x.id === t.id), wait = q.slice(0, Math.max(0, at)).reduce((a, x) => a + x.left, 0);
                tell('science', at <= 0 ? `Funded: ${t.name}. My research team starts on it now: about ${hrs(t.rh * 3600)}. Then it goes to be fitted.` : `Funded: ${t.name}. It is number ${at + 1} on the research list: it starts in about ${hrs(wait)}, then takes about ${hrs(t.rh * 3600)}.`, 'mission'); }
              sig = ''; update(); } });
          return el('div', { class: 'card task' },
            el('div', { class: 'grow' }, el('h3', { text: t.name }), el('p', { style: 'color:var(--dim)', text: `${t.text.replace(/ Needs [^.]* first\./, '')}${off ? ` ${Math.round(RELATED_OFF * 100)}% off: we already have the related technology.` : ''}` }), reqs), state);
        })] : []; }));
    }
  }
  // the instrument screens animate on their own clock; progress comes from the running job
  function frame() {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    if (tab !== 'analysis') return;
    const s = sim.s, t = performance.now() / 1000, jb = jobs(), sm = samples();
    for (const sc of screens) {
      if (!sc.canvas.isConnected) continue;
      const job = jb.find((j) => j.lab === sc.id), q = job ? sm.find((x) => x.id === job.sample) : sm.find((x) => x.id === shown[sc.id]) || null;
      drawScreen(sc.canvas, sc.id, q, job ? Math.max(0, Math.min(1, (s.clock - job.start) / (job.end - job.start))) : q ? 1 : 0, t, Object.fromEntries(Object.entries(SAMPLE_KINDS).map(([k, v]) => [k, v.label])));
    }
  }
  update();
  raf = requestAnimationFrame(frame);
  return { update, destroy() { alive = false; cancelAnimationFrame(raf); } };
}
