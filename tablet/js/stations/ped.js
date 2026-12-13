// PED (personal electronic device): ship status, missions, findings, tasks, journal, settings.
// The iPhone PED (ped/ at the site root) shows the same things, kept in step through GitHub.
import { funds, supplies, money } from '../economy.js';
import { fill } from '../player.js';
import { el, pad, toast } from '../util.js';
import { getQuality, setQuality, getConsoles, setConsoles, getBezel, setBezel, RETRO_READY, RETRO_ONLY } from '../art.js';
import { devOpen, setDevOpen } from '../unlocks.js';
import { editOn, setEditOn, clearRewrites, rewriteCount } from '../editText.js';
import { sim, clockText, TIMESCALE, TIME_SCALES, setTimeScale } from '../sim.js';
import { gameState, saveManager } from '../persist.js';
import { startChoice } from '../newGame.js';
import { DIFFICULTY, getDifficulty, setDifficulty } from '../arms.js';
import { detectionLevels, getDetection, setDetection } from '../traffic.js';
import { syncNow, requestSync, syncState, onSyncChange } from '../sync.js';
import { getConfig, connect as connectSync, clearConfig, makeJournalEntry, newTask, isJournal } from '../../../utils/ledgerSync.js';
import { getSound, setSound, chirp, ping, mailZoom, testSound, audioState, audioOut, initAudio, sfx } from '../audio.js';
import { playTheme, stopTheme, themePlaying } from '../theme.js';
import { knownCrew } from './crew.js';
import { openSoundBoard } from '../soundboardKit.js';
import missionManager from '../../../game/systems/missionManager.js';

let appVersion = '…';
try { if (window.caches) caches.keys().then((k) => { const v = k.find((n) => n.startsWith('aquanova-')); appVersion = v ? v.slice(9) : 'not saved offline'; }); } catch (e) { /* ignore */ }
/** Forget the saved offline copy and load every file again from the server. Saves are not touched.
 *  The browser's own HTTP cache can keep old files for minutes (GitHub Pages allows 10), so each file is
 *  re-fetched with cache "reload" before the page restarts. */
async function updateNow() {
  try {
    const regs = navigator.serviceWorker ? await navigator.serviceWorker.getRegistrations() : [];
    await Promise.all(regs.map((r) => r.unregister()));
    const keys = window.caches ? await caches.keys() : [];
    await Promise.all(keys.map((k) => caches.delete(k)));
  } catch (e) { console.warn('Update clear failed', e); }
  try {
    const sw = new URL('../../../sw.js', import.meta.url);
    const text = await (await fetch(sw, { cache: 'reload' })).text();
    const list = JSON.parse(text.slice(text.indexOf('const ASSETS = [') + 15, text.indexOf('];', text.indexOf('const ASSETS = [')) + 1));
    const q = [...list]; let fails = 0;
    await Promise.all(Array.from({ length: 6 }, async () => { while (q.length) { const a = q.shift(); try { await fetch(new URL(a, sw), { cache: 'reload' }); } catch (e) { fails++; } } }));
    if (fails) console.warn('Update: could not refresh', fails, 'files');
  } catch (e) { console.warn('Update refresh failed', e); }
  location.replace(location.pathname + '?v=' + Date.now());
}

/** Ask the server which build is current (the service worker file carries the version). */
async function latestBuild() {
  try {
    const text = await (await fetch(new URL('../../../sw.js', import.meta.url), { cache: 'no-store' })).text();
    const m = /const VERSION = '([^']+)'/.exec(text), t = /const BUILT = '([^']*)'/.exec(text); return m ? { v: m[1], built: t ? t[1] : '' } : null;
  } catch (e) { return null; }
}

// Bug notes: short findings the owner writes while playing. Kept on this device; "Copy all" puts them on the clipboard to paste into a chat.
const BUG_KEY = 'aquaNova_bugnotes';
const loadBugs = () => { try { return JSON.parse(localStorage.getItem(BUG_KEY)) || []; } catch (e) { return []; } };
const saveBugs = (list) => { try { localStorage.setItem(BUG_KEY, JSON.stringify(list)); } catch (e) { /* ignore */ } };
const MISSION_OF = { 'oera-sea-trials': 'seaTrials' };   // older saves stored this offer without a mission id
const mName = (id, fallback) => (missionManager.missions.get(id) || {}).name || fallback || id;

export function mount(body, ctx) {
  body.classList.add('more-st');
  const tabs = el('div', { class: 'tabs' }), tb = el('div', { class: 'tab-body' });
  body.append(tabs, tb);
  let cur = 'status', refs = {}, syncLine = null, setTab = 'general';   // setTab: the Settings section open
  const stat = (label, key) => { const n = el('div', { class: 'num' }); refs[key] = n; return el('div', { class: 'card' }, el('div', { class: 'lbl', text: label }), n); };

  const syncText = () => {
    if (syncState.status === 'off') return 'Not connected.';
    if (syncState.status === 'syncing') return 'Syncing…';
    if (syncState.status === 'error') return 'Sync failed: ' + syncState.error;
    return syncState.at ? 'Synced at ' + syncState.at.toLocaleTimeString() : 'Connected.';
  };

  const views = {
    status() {
      refs = {};
      return [el('div', { class: 'readouts', style: 'grid-template-columns:repeat(auto-fit,minmax(13rem,1fr))' },
        stat('Location', 'loc'), stat('Position', 'pos'), stat('Depth', 'dep'), stat('Heading', 'hdg'), stat('Speed', 'spd'), stat('Battery', 'bat'), stat('Oxygen', 'o2'), stat('Hull', 'hull'), stat('Funds', 'funds'), stat('Supplies', 'sup'))];
    },
    missions() {
      const active = missionManager.getActiveMissions().filter(Boolean);
      const objs = gameState.getProperty('mission.objectives') || [];
      const offers = []; const seen = new Set();
      for (const m of gameState.getProperty('mission.inbox') || []) {
        const id = m.missionId || MISSION_OF[m.id];
        if (id && !seen.has(id) && !missionManager.activeMissions.has(id) && !missionManager.completedMissions.has(id)) { seen.add(id); offers.push({ id, from: m.from }); }
      }
      const done = [...missionManager.completedMissions];
      return [
        el('div', { class: 'lbl', text: 'Active' }),
        ...(active.length ? active.map((m) => { const o = objs.filter((x) => x.missionId === m.id); const n = o.filter((x) => x.status === 'completed').length;
          return el('div', { class: 'card mission' }, el('h3', { text: m.name }), el('p', { text: m.description || '' }), el('div', { class: 'meta' }, el('span', { text: `${n} of ${o.length} tasks done` }))); }) : [el('div', { class: 'empty', text: 'No active missions.' })]),
        el('div', { class: 'lbl', text: 'Available' }),
        ...(offers.length ? offers.map((o) => el('div', { class: 'card mission' }, el('h3', { text: mName(o.id) }),
          el('p', { text: `Offered by ${o.from || 'UOA'}. Read the orders in Comms, then accept.` }),
          el('div', { class: 'row' }, el('button', { class: 'btn primary', text: 'Open Comms', onclick: () => { ctx.closePed && ctx.closePed(); ctx.openScene('comms'); } })))) : [el('div', { class: 'empty', text: 'No missions on offer.' })]),
        ...(done.length ? [el('div', { class: 'lbl', text: 'Completed' }), ...done.map((id) => el('div', { class: 'card mission done' }, el('h3', { text: mName(id) })))] : []),
      ];
    },
    contacts() {
      const person = (c) => el('div', { class: 'card contact' }, el('h3', { text: fill(c.name) }),
        el('div', { class: 'meta' }, el('span', { text: [c.role, c.company].filter(Boolean).join(' · ') })), el('p', { text: fill(c.bio) || 'No biography on file.' }));
      const me = gameState.getProperty('contacts.crew.captain');
      const crew = knownCrew().filter((c) => gameState.getProperty('progress.met.' + c.id));   // only people the Captain has actually met
      const outside = Object.values(gameState.getProperty('contacts.contacts') || {}).filter((c) => c && c.known && c.name);
      return [
        ...(me && me.name ? [el('div', { class: 'lbl', text: 'You' }), person(me)] : []),
        el('div', { class: 'lbl', text: 'Crew' }), ...(crew.length ? crew.map(person) : [el('div', { class: 'empty', text: 'You have not met the crew yet.' })]),
        ...(outside.length ? [el('div', { class: 'lbl', text: 'Outside the ship' }), ...outside.map(person)] : []),
      ];
    },
    findings() {
      const f = gameState.getProperty('mission.discoveries') || [];
      return f.length ? f.map((d) => el('div', { class: 'card' }, el('h3', { text: d.name || d.title || 'Finding' }), el('p', { text: d.description || d.text || '' }))) : [el('div', { class: 'empty', text: 'No findings yet. Samples and scans will be filed here.' })];
    },
    tasks() {
      const input = el('input', { class: 'field', type: 'text', placeholder: 'New task…', enterkeyhint: 'done' });
      const save = (tasks) => { saveManager.setPedTasks(tasks); requestSync(); render(); };
      const add = () => { const v = input.value.trim(); if (!v) return; save([...saveManager.getPedTasks(), newTask(v)]); };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
      const change = (id, fn) => save(saveManager.getPedTasks().map((t) => t.id === id ? { ...t, ...fn(t), modified: Date.now() } : t));
      const live = saveManager.getPedTasks().filter((t) => !t.deleted);
      const objs = gameState.getProperty('mission.objectives') || [];
      const groups = missionManager.getActiveMissions().filter(Boolean).map((m) => [m, objs.filter((o) => o.missionId === m.id)]).filter(([, o]) => o.length);
      return [...groups.flatMap(([m, o]) => { const shown = o.filter((x) => x.status !== 'waiting'), more = o.length - shown.length;   // done steps and the current one; the rest wait their turn
        return [el('div', { class: 'lbl', text: m.name }), ...shown.map((x) => el('div', { class: `card task mission-obj ${x.status === 'completed' ? 'done' : ''}` }, el('span', { class: 'dot' }), el('span', { text: x.description }))), ...(more ? [el('div', { class: 'empty', text: `${more} more step${more === 1 ? '' : 's'} to come` })] : [])]; }),
        ...(groups.length ? [] : [el('div', { class: 'lbl', text: 'Mission tasks' }), el('div', { class: 'empty', text: 'No mission tasks. Accept a mission to see its tasks here.' })]),
        el('div', { class: 'lbl', text: 'My tasks' }),
        el('div', { class: 'row' }, input, el('button', { class: 'btn primary', text: 'Add', onclick: add })),
        ...(live.length ? live.map((t) => el('div', { class: `card task ${t.done ? 'done' : ''}` },
          el('button', { class: 'dot', 'aria-label': 'Toggle task', onclick: () => change(t.id, (x) => ({ done: !x.done })) }), el('span', { class: 'grow', text: t.text }),
          el('button', { class: 'btn chip', text: 'Delete', onclick: () => change(t.id, () => ({ deleted: true })) }))) : [el('div', { class: 'empty', text: 'No tasks.' })])];
    },
    journal() {
      const ta = el('textarea', { class: 'field', placeholder: 'Write a journal note…', rows: 3 });
      const save = el('button', { class: 'btn primary', text: 'Save note', onclick: () => {
        if (!ta.value.trim()) return;
        saveManager.addJournal(makeJournalEntry(ta.value.trim())); requestSync(); toast('Note saved'); render();
      } });
      const notes = ((saveManager.getActiveLogbook() || {}).entries || []).filter(isJournal).reverse();
      return [ta, el('div', { class: 'row' }, save),
        ...(notes.length ? notes.map((e) => el('div', { class: 'card entry' }, el('div', { class: 'meta' }, el('span', { text: new Date(e.logbook.timestamp).toLocaleString() })), el('p', { text: e.logbook.content }))) : [el('div', { class: 'empty', text: 'No notes yet.' })])];
    },
    settings() {
      const connected = !!getConfig();
      const token = el('input', { class: 'field', type: 'password', placeholder: 'GitHub token (ghp_…)', autocapitalize: 'off', autocorrect: 'off' });
      const pass = el('input', { class: 'field', type: 'password', placeholder: 'Passphrase (8 or more characters)', autocapitalize: 'off', autocorrect: 'off' });
      syncLine = el('p', { text: syncText() });
      // where the iPhone app lives (owner, 2026-12-02: the old /AquaNova/ped/ address gave a 404)
      const PED_URL = 'https://nickwest27.github.io/AquaNova/tablet/ped/';
      const pedLink = el('p', {}, 'iPhone PED app: ', el('a', { href: PED_URL, target: '_blank', rel: 'noopener', text: PED_URL, style: 'color:var(--cyan);word-break:break-all' }),
        el('br'), el('small', { style: 'color:var(--dim)', text: 'Open it in Safari on the iPhone, then Share, Add to Home Screen.' }));
      const sync = el('div', { class: 'card setting' }, el('div', { class: 'lbl', text: 'Sync with the iPhone PED' }), pedLink,
        ...(connected ? [syncLine,
          el('div', { class: 'row' }, el('button', { class: 'btn primary', text: 'Sync now', onclick: () => syncNow({ manual: true }) }),
            el('button', { class: 'btn danger', text: 'Disconnect', onclick: () => { clearConfig(); syncState.status = 'off'; render(); } }))]
          : [el('p', { text: 'How to connect:' }),
            el('ol', { class: 'steps' },
              el('li', { text: 'On github.com, make a classic token with only the "gist" permission.' }),
              el('li', { text: 'Type the token below. Choose a passphrase of 8 or more characters.' }),
              el('li', { text: 'Tap Connect. On the phone, use the same token and passphrase.' })),
            token, pass, syncLine,
            el('div', { class: 'row' }, el('button', { class: 'btn primary', text: 'Connect', onclick: async () => {
              if (!token.value.trim() || !pass.value) { toast('Fill in both boxes', 'error'); return; }
              try { await connectSync(token.value, pass.value); } catch (e) { toast(e.message, 'error'); return; }   // keep what was typed
              await syncNow({ manual: true }); render();
            } }))]));

      // time compression: how many game seconds pass in one real second (default 1 = real time).
      const ts = TIMESCALE, tsLabel = (n) => (n === 1 ? 'Real time (default)' : `${n}×`);
      const time = el('div', { class: 'card setting' }, el('div', { class: 'lbl', text: 'Time compression' }),
        el('p', { text: ts === 1 ? 'Real time: one game second per real second.' : `1 real second = ${ts} game seconds, so 1 real minute = ${ts} game minutes${ts >= 60 ? ` (${ts / 60} hours)` : ''}.` }),
        el('div', { class: 'row' }, ...TIME_SCALES.map((n) => el('button', { class: 'btn' + (n === ts ? ' primary' : ''), text: tsLabel(n), onclick: () => { setTimeScale(n); gameState.updateProperty('settings.timeScale', n); render(); } }))),
        el('p', { text: 'Ship turns, speed changes and travel times all follow it. Sleep still jumps ahead.' }));

      // difficulty: how good the rounds are that other ships send at us (owner, 2026-12-03). Choose it at the start; it can change any time.
      const dif = getDifficulty();
      const diff = el('div', { class: 'card setting' }, el('div', { class: 'lbl', text: 'Difficulty: enemy weapons' }),
        el('p', { text: DIFFICULTY[dif].note }),
        el('div', { class: 'row' }, ...Object.entries(DIFFICULTY).map(([k, d]) => el('button', { class: 'btn' + (k === dif ? ' primary' : ''), text: d.label + (k === 'normal' ? ' (default)' : ''), onclick: () => { setDifficulty(k); render(); } }))),
        el('p', { text: 'It sets how good the MAKOs are that other ships launch at the Aqua Nova. Decoys, damage and your own MAKOs do not change.' }));

      // detection level: how well sonar hears (owner, 2026-12-10). Standard is the year 2074's better sonar; Expert is the harsh sea.
      const dl = getDetection(), dls = detectionLevels();
      const det = el('div', { class: 'card setting' }, el('div', { class: 'lbl', text: 'Sonar: detection level' }),
        el('p', { text: dls[dl].note }),
        el('div', { class: 'row' }, ...Object.entries(dls).map(([k, d]) => el('button', { class: 'btn' + (k === dl ? ' primary' : ''), text: d.label + (k === 'standard' ? ' (default)' : ''), onclick: () => { setDetection(k); render(); } }))),
        el('p', { text: 'It sets how far the Aqua Nova and the AURAs hear, how much the layer and the sea noise hide, and how far hostile ships hear you. It can change any time.' }));

      // sound mixer: Master scales everything. A slider plays its sound when you let go.
      const snd = getSound();
      const slider = (label, key, preview) => {
        const val = el('span', { class: 'mix-val', text: Math.round((snd[key] ?? 1) * 100) + '%' });
        const inp = el('input', { type: 'range', min: '0', max: '100', step: '5', value: String(Math.round((snd[key] ?? 1) * 100)), class: 'mix', 'aria-label': label });
        inp.addEventListener('input', () => { setSound({ [key]: inp.value / 100 }); val.textContent = inp.value + '%'; });
        inp.addEventListener('change', () => preview && preview());
        return el('label', { class: 'mix-row' }, el('span', { text: label }), inp, val);
      };
      const sound = el('div', { class: 'card setting' }, el('div', { class: 'lbl', text: 'Sound' }),
        el('div', { class: 'row' },
          el('button', { class: 'btn', text: snd.on ? 'Turn sound off' : 'Turn sound on', onclick: () => { setSound({ on: !getSound().on }); if (getSound().on) chirp(); render(); } }),
          el('button', { class: 'btn primary', text: 'Test sound', onclick: () => { const st = testSound(); toast(`Sound engine: ${st.state}`); setTimeout(render, 400); } }),
          el('button', { class: 'btn', text: themePlaying() ? 'Stop theme' : 'Play theme', onclick: () => { if (themePlaying()) { stopTheme(); render(); return; } initAudio(); const o = audioOut(); if (o && playTheme(o.ac, o.master)) { toast('Beneath the Waves'); setTimeout(render, 300); } else toast('Sound is not running yet', 'warn'); } }),
          el('button', { class: 'btn', text: 'Sound board', onclick: () => { initAudio(); openSoundBoard(() => { initAudio(); const o = audioOut(); return o ? { ac: o.ac, out: o.master } : null; }, toast); } })),
        slider('Master', 'vol', chirp), slider('Ship', 'hum'), slider('Ambient', 'ambient'), slider('Communicator', 'comm', chirp), slider('Notices', 'notice', ping), slider('Interface', 'ui', () => mailZoom(true)), slider('Effects', 'fx', () => sfx('doorOpen')),
        el('p', { text: `Sound engine: ${audioState().state}. If you hear nothing, turn the ringer switch off mute and raise the volume.` }));

      // version: build number, a check against the server, and the update button
      const verLine = el('p', { text: `Build ${appVersion}.` });
      const upBtn = el('button', { class: 'btn primary', text: 'Update now', onclick: (e) => { e.currentTarget.textContent = 'Updating…'; e.currentTarget.disabled = true; updateNow(); } });
      const check = async () => {
        verLine.textContent = `Build ${appVersion}. Checking…`;
        const r = await latestBuild(), v = r && r.v, at = r && r.built ? `, made ${r.built}` : '';
        verLine.textContent = v == null ? `Build ${appVersion}. Could not reach the server.` : v === appVersion ? `Build ${appVersion}${at}. Up to date.` : `Build ${appVersion}. Update available (build ${v}${at}).`;
        upBtn.classList.toggle('glow', v != null && v !== appVersion);
      };
      const version = el('div', { class: 'card setting' }, el('div', { class: 'lbl', text: 'Game version' }), verLine,
        el('div', { class: 'row' }, el('button', { class: 'btn', text: 'Check for update', onclick: check }), upBtn));
      setTimeout(check, 400);

      // bug notes
      const bugBox = el('textarea', { class: 'field', placeholder: 'What went wrong? A few words are enough.', rows: 2 });
      const bugList = el('div', { class: 'bug-list' });
      const drawBugs = () => {
        const list = loadBugs();
        bugList.replaceChildren(...(list.length ? [...list].reverse().map((b) => el('div', { class: 'bug-note' },
          el('div', { class: 'meta' }, el('span', { text: `${b.clock} · ${b.where}` }), el('button', { class: 'btn chip', text: 'Delete', onclick: () => { saveBugs(loadBugs().filter((x) => x.id !== b.id)); drawBugs(); } })),
          el('p', { text: b.text }))) : [el('div', { class: 'empty', text: 'No bug notes.' })]));
      };
      const addBug = () => {
        const v = bugBox.value.trim(); if (!v) return;
        const s = sim.s, st = `${s.lat.toFixed(3)}, ${s.lon.toFixed(3)}; ${s.docked ? 'docked' : `${Math.round(s.speed)} kt, ${Math.round(s.depth)} m`}; hull ${Math.round(s.hull)}%`;   // the state is kept with the note, so nothing has to be remembered
        saveBugs([...loadBugs(), { id: Date.now(), clock: clockText(), where: ctx.place ? ctx.place() : '', text: v, build: appVersion, st }]);
        bugBox.value = ''; toast('Bug note saved'); drawBugs();
      };
      const copyBugs = async () => {
        const list = loadBugs(); if (!list.length) { toast('No bug notes to copy'); return; }
        const text = `Aqua Nova notes, build ${appVersion}. Log each one, sort it (bug, art, map, story, UI or idea) and tell me what to test.\n` + list.map((b, i) => `${i + 1}. [${b.clock}, ${b.where}${b.st ? '; ' + b.st : ''}] ${b.text}`).join('\n');
        try { await navigator.clipboard.writeText(text); toast('Copied. Paste it into the chat.'); } catch (e) { bugBox.value = text; toast('Copy failed. The text is in the box: select and copy it.', 'warn'); }
      };
      drawBugs();
      const bugs = el('div', { class: 'card setting' }, el('div', { class: 'lbl', text: 'Bug notes' }),
        el('p', { text: 'Write what you find while you play. Each note keeps the game time, the place and the build. Copy them all and paste them into the chat later.' }),
        bugBox, el('div', { class: 'row' }, el('button', { class: 'btn primary', text: 'Add note', onclick: addBug }), el('button', { class: 'btn', text: 'Copy all', onclick: copyBugs })), bugList);

      // display (owner, 2026-12-07: "better organize my PED display page"): two cards, Rooms and Consoles; each row is a name, one line on what
      // it does, and its choices. The chosen one is lit.
      const choice = (name, hint, opts, cur, set) => el('div', { class: 'set-row' },
        el('div', { class: 'set-name' }, el('b', { text: name }), el('small', { text: hint })),
        el('div', { class: 'set-opts' }, ...opts.map(([k, t]) => el('button', { class: 'btn' + (k === cur ? ' primary' : ''), text: t, onclick: () => { set(k); render(); } }))));
      const CONSOLE_NAMES = { bay: 'launch bay', main: 'Main display (NAV, HLM, SNR)', eng: 'engineering computer', shipmap: 'ship map' };
      const screen = el('div', { class: 'card setting' }, el('div', { class: 'lbl', text: 'Screen' }),
        choice('Monitor bezel', 'Fill the space round the game picture with a pixel monitor case, or leave it dark.', [[false, 'Off'], [true, 'On']], getBezel(), setBezel),
        el('p', { text: 'The game is one 4:3 picture, 320 x 240 pixels grown by the biggest whole number your screen fits, so every pixel is the same size.' }));
      const rooms = el('div', { class: 'card setting' }, el('div', { class: 'lbl', text: 'Rooms' }),
        choice('Pictures', 'The room pictures: as they were painted, or 320 x 240 in the 64 colours.', [['original', 'Original'], ['retro', 'Retro pixels']], getQuality(), setQuality),
        el('p', { text: 'Tap areas never move.' }));
      // HD is the standard (owner, 2026-12-08); the retro console pages are parked under Developer until we come back to them
      const consoles = el('div', { class: 'card setting' }, el('div', { class: 'lbl', text: 'Developer: retro consoles (parked)' }),
        choice('Style', 'For testing the retro work: the pages a console opens in HD (standard) or as 320 x 240 pixel screens.', [['hd', 'HD'], ['retro', 'Retro pixels']], getConsoles(), setConsoles),
        el('p', { text: `Retro pixel versions so far: ${RETRO_READY.map((k) => CONSOLE_NAMES[k] || k).join(', ')}. Always pixels (no HD version yet): ${RETRO_ONLY.map((k) => CONSOLE_NAMES[k] || k).join(', ')}.` }));

      // developer switch (owner, 2026-12-02): every station and room open, for testing on the iPad. Stored on this device only.
      const dev = devOpen();
      const devCard = el('div', { class: 'card setting' }, el('div', { class: 'lbl', text: 'Developer: open everything' }),
        el('p', { text: dev ? 'ON: every station and room is open, whatever the story has reached.' : 'OFF: stations and rooms open as the story commissions them.' }),
        el('div', { class: 'row' }, ...[[false, 'Off (play)'], [true, 'On (testing)']].map(([k, t]) => el('button', { class: 'btn' + (k === dev ? ' primary' : ''), text: t, onclick: () => { setDevOpen(k); render(); toast(k ? 'Everything open' : 'Story locks back on'); } }))),
        el('p', { text: 'For testing only. It changes nothing in the save: turn it off and the story locks are as they were.' }));

      const ed = editOn();
      const editCard = el('div', { class: 'card setting' }, el('div', { class: 'lbl', text: 'Developer: rewrite dialogue' }),
        el('p', { text: ed ? 'ON: a pencil shows on crew replies in the communicator.' : 'OFF: no pencil.' }),
        el('div', { class: 'row' }, ...[[false, 'Off (play)'], [true, 'On (writing)']].map(([k, t]) => el('button', { class: 'btn' + (k === ed ? ' primary' : ''), text: t, onclick: () => { setEditOn(k); render(); } }))),
        el('div', { class: 'row' }, el('button', { class: 'btn', text: `Clear saved rewrites (${rewriteCount()})`, onclick: () => { clearRewrites(); render(); toast('Rewrites cleared'); } })),
        el('p', { text: 'A rewrite applies to that speaker and that exact sentence. Keep names and numbers as they are. Tap the pencil, type the new wording, Save. It shows on this device at once, and a REWRITE note goes into the bug notes. Copy all and paste it into the chat: the change is then made in the game for everyone.' }));

      // sections (owner, 2026-12-02: "settings need child pages: a developer section, one for audio")
      const newGame = el('div', { class: 'card setting' }, el('div', { class: 'lbl', text: 'New game: Campaign or Mission' }), startChoice(), el('p', { class: 'hint', text: 'Starts from the beginning and replaces the game you are playing (you are asked first).' }));
      const SECTIONS = [['general', 'General', [diff, det, time, sync, newGame, version]], ['display', 'Display', [screen, rooms]], ['sound', 'Sound', [sound]], ['dev', 'Developer', [devCard, consoles, editCard, bugs]]]   // text size gone, bug notes under Developer (owner, 2026-12-02);
      if (!SECTIONS.some(([k]) => k === setTab)) setTab = 'general';
      const nav = el('div', { class: 'row set-tabs' }, ...SECTIONS.map(([k, t]) => el('button', { class: `btn chip ${k === setTab ? 'on' : ''}`, text: t, onclick: () => { setTab = k; render(); } })));
      return [nav, ...SECTIONS.find(([k]) => k === setTab)[2]];
    },
  };
  const TITLES = { status: 'Status', missions: 'Missions', tasks: 'Tasks', contacts: 'Contacts', findings: 'Findings', journal: 'Journal', settings: 'Settings' };
  function render() {
    syncLine = null;
    tabs.replaceChildren(...Object.keys(TITLES).map((k) => el('button', { class: `btn chip ${k === cur ? 'on' : ''}`, text: TITLES[k], onclick: () => { cur = k; render(); } })),
      ...(ctx.commReady && ctx.commReady() ? [el('button', { class: `btn chip comm-btn${ctx.commUnread() ? ' unread' : ''}`, text: 'Communicator', 'aria-label': 'Open communicator', onclick: () => ctx.openComm() })] : []));
    tb.replaceChildren(...views[cur]());
    update();
  }
  function update() {
    if (cur !== 'status' || !refs.loc) return;
    const s = sim.s;
    refs.loc.textContent = s.at ? s.at.name : 'Open water'; refs.loc.style.fontSize = '1.2rem';
    refs.pos.innerHTML = `${s.lat.toFixed(3)}°N<br>${Math.abs(s.lon).toFixed(3)}°W`; refs.pos.style.fontSize = '1.3rem';
    refs.dep.innerHTML = `${Math.round(s.depth)}<small>m</small>`; refs.hdg.textContent = pad(s.heading) + '°'; refs.spd.innerHTML = `${s.speed.toFixed(1)}<small>kt</small>`;
    refs.bat.textContent = Math.round(s.battery) + '%'; refs.o2.textContent = Math.round(s.oxygen) + '%'; refs.hull.textContent = Math.round(s.hull) + '%'; if (refs.funds) { refs.funds.textContent = money(funds()); refs.sup.textContent = Math.round(supplies()) + '%'; }
  }
  const off = onSyncChange(() => { if (syncLine) syncLine.textContent = syncText(); if (syncState.status === 'syncing') return;
    const f = tb.querySelector('input,textarea');
    if (f && (f.value || document.activeElement === f)) return;           // never wipe what the player is typing
    if (cur === 'settings' ? !!getConfig() : (cur === 'tasks' || cur === 'journal')) render();   // show what the phone sent
  });
  render();
  return { update, destroy() { off(); } };
}
