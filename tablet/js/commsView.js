// The Comms console's controller (Nicole's station; owner, 2026-12-08: one 320 x 240 picture, drawn by pxComms.js). Four pages:
// LINKS (the four links and what they carry), CTRL (antennas, source, dish, report, EMF), CONTACTS (four tuning heads, HF, VHF, UHF and LPI, and a transcript
// box; the box can show the directory or the guard watch instead) and MAIL (an email client: folders, the message list, a preview; a letter fills the page). It holds what each page says, and the two banks of keys:
// top = things you do, bottom = what you see. (Ported from the old HTML console, stations/comms*.js.)
import { tell } from './notify.js';
import { fill } from './player.js';
import { sim, gameDateText, clockText, timeBase } from './sim.js';
import { mailZoom, sfx, sfxLoop } from './audio.js';
import { gameState } from './persist.js';
import { toast } from './util.js';
import { GUARD, guardOn, toggleGuard, watchList, addWatch, removeWatch, fixOf } from './guard.js';
import { ANTS, ant, setAnt, antDepth, deployBuoy, stowBuoy, buoyState, buoyDepth, buoyNeed, BUOY_KT, SOURCES, cm, LINKS, BANDS, linkState, activeLink, canTransmit, bestSource,
  DIAL, loadContacts, isActive, hailed, tune, hail, emf, authCode, bandOpen, distNm, rangeOf } from './commsModel.js';
import { startReport, transferring } from './transfer.js';
import missions from '../../game/systems/missionManager.js';
import { logAccepted } from './missionLog.js';
import { isGenerated, acceptOffer, declineOffer, pendingOffer, activeDef, quitMission, requestOrders } from './missionGen.js';

export const BUOY = BUOY_KT;
export const COMMS_TABS = [['lnk', 'LINKS'], ['ctl', 'CONTROLS'], ['con', 'CONTACTS'], ['mal', 'MAIL']];
export const ui = { tab: null, link: 1, data: false, ant: 'mast', cview: 'ant', kind: 'base', guard: false, cmode: 0, fine: false, msg: '', dirPage: 0, mailTop: 0, reading: null, page: 0, quitArmed: 0, folder: 'in', sel: null, zoom: null, toast: null, seen: null };
const KINDS = [['base', 'BASES'], ['ship', 'SHIPS'], ['sub', 'SUBS'], ['org', 'ORGS']];
export const KIND_NAME = Object.fromEntries(KINDS);
const MISSION_OF = { 'oera-sea-trials': 'seaTrials' };   // older saves stored this message without a mission id
const say = (t, tone) => tell('comms', t, tone || '');
export const inbox = () => gameState.getProperty('mission.inbox') || [];
const setInbox = (list) => gameState.updateProperty('mission.inbox', list);
export const unread = () => inbox().filter((m) => !m.read).length;
const stateOf = (id) => (missions.completedMissions.has(id) ? 'done' : missions.activeMissions.has(id) ? 'active' : isGenerated(id) && !(pendingOffer() && pendingOffer().id === id) ? 'closed' : 'new');
const when = (iso) => (iso ? new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
export const stamp = (m) => String(m.gameClock != null ? gameDateText(m.gameClock).replace('  ', ', ').slice(0, -3) : when(m.receivedAt)).toUpperCase();
const FROM_FULL = { 'UOA Operations': 'U.O.A. - United Oceans Alliance (Operations)' };
export const deg3 = (n) => String(Math.round(((n % 360) + 360) % 360)).padStart(3, '0');
const pad = (n, w) => String(Math.round(n)).padStart(w, '0');
const degm = (b) => `${pad(Math.floor(b), 3)}.${pad((b % 1) * 60, 2)}`;
const ll = (p) => `${Math.abs(p.lat).toFixed(2)}${p.lat >= 0 ? 'N' : 'S'} ${Math.abs(p.lon).toFixed(2)}${p.lon >= 0 ? 'E' : 'W'}`;
const km = (n) => `${Math.round(n).toLocaleString('en-US')} KM`;
export const freqText = (b, m) => (b === 'LPI' ? `${m.toFixed(1)} KHZ` : `${m.toFixed(3)} MHZ`);
/** cut text into lines of at most cols characters (words kept whole; a paragraph break is a blank line) */
export function wrap(text, cols) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const w of para.split(/\s+/).filter(Boolean)) {
      if (!line) line = w; else if (line.length + 1 + w.length <= cols) line += ' ' + w; else { out.push(line); line = w; }
      while (line.length > cols) { out.push(line.slice(0, cols)); line = line.slice(cols); }
    }
    out.push(line);
  }
  return out;
}

export function init() { loadContacts(); if (!ui.tab) ui.tab = unread() ? 'mal' : 'lnk'; }
export const setTab = (t) => { ui.tab = t; sim.touch(); };

// ---- the report, orders ----
export function transmit() {
  const r = startReport();
  if (!r.ok) tell('comms', r.why === 'busy' ? 'A transmission is already under way' : `Cannot transmit: ${r.L.label} is ${r.st.status.toLowerCase()}`, 'warn');
  sim.touch();
}
export function ordersState() {
  const act = activeDef(), off = pendingOffer(), t = canTransmit();
  return { act, off, link: t.ok };
}
function ordersKey() {
  const o = ordersState();
  if (o.act) return { l: 'ORDERS', v: ui.quitArmed ? 'TAP AGAIN' : 'QUIT', warn: true, on: !!ui.quitArmed, fn: () => {
    if (!ui.quitArmed) { ui.quitArmed = Date.now(); setTimeout(() => { ui.quitArmed = 0; sim.touch(); }, 4000); sim.touch(); return; }
    quitMission(); ui.quitArmed = 0; tell('comms', 'Mission abandoned. The requester has been told.', 'warn'); sim.touch(); } };
  if (o.off) return { l: 'ORDERS', v: 'WAITING', off: true };
  return { l: 'ORDERS', v: 'REQUEST', off: !o.link, fn: () => { const r = requestOrders(); tell('comms', r.ok ? 'Request sent. UOA will answer when they have something.' : r.why === 'link' ? 'No link. Bring an antenna up first.' : 'Not now.', r.ok ? '' : 'warn'); sim.touch(); } };
}

// ---- mail ----
const FIELD = (m) => [['FROM', FROM_FULL[m.from] || m.from], ['TO', 'Captain of the Aqua Nova'], ['DATE', stamp(m)], ['SUBJECT', fill(m.subject)]];
export const letter = (id) => {
  const m = inbox().find((x) => x.id === id); if (!m) return null;
  const mid = m.missionId || MISSION_OF[m.id], st = mid ? stateOf(mid) : null;
  return { m, mid, st, fields: FIELD(m).map(([k, v]) => [k, String(v).toUpperCase()]), lines: wrap(String(fill(m.text)).toUpperCase(), 51) };
};
export const LPP = 12;   // text lines on a page of the letter
// The 90s window zoom (owner, 2026-11-29): four outline frames grow from the row to the page, and shrink back. The page below keeps drawing; pxComms.js draws the frames.
export const ZOOM_MS = 260, TOAST_MS = 4200;
const animate = (until) => { const iv = setInterval(() => { sim.touch(); if (Date.now() >= until) { clearInterval(iv); sim.touch(); } }, 40); };
export const ROW = { x: 59, y: 33, w: 132, h: 17 };   // where a mail row sits (the zoom starts and ends here)
export function openMessage(id, rect = null) {
  const m = inbox().find((x) => x.id === id); if (!m) return;
  if (!m.read) setInbox(inbox().map((x) => (x.id === id ? { ...x, read: true } : x)));
  ui.reading = id; ui.sel = id; ui.page = 0; ui.zoom = { dir: 1, t0: Date.now(), rect: rect || ROW };
  try { mailZoom(true); } catch (e) { console.warn('mail sound', e); }
  animate(Date.now() + ZOOM_MS); sim.touch();
}
export function closeMessage() {
  if (ui.reading == null) return; ui.reading = null; ui.zoom = { dir: -1, t0: Date.now(), rect: ui.zoom ? ui.zoom.rect : ROW };
  try { mailZoom(false); } catch (e) { console.warn('mail sound', e); }
  animate(Date.now() + ZOOM_MS); sim.touch();
}
/** how far the zoom has gone, 0..1 (1 when there is none): the frames and the page both read it */
export const zoomP = () => { const z = ui.zoom; if (!z) return 1; const p = (Date.now() - z.t0) / ZOOM_MS; if (p >= 1) { ui.zoom = null; return 1; } return p; };
/** A new message in the inbox: a toast slides in from the top and out again. Looked at on every draw. */
export function watchMail() {
  const n = inbox().length; if (ui.seen == null) { ui.seen = n; return; }
  if (n > ui.seen) { ui.seen = n; const m = inbox()[n - 1]; ui.toast = { id: m.id, from: m.from, subject: m.subject, t0: Date.now() }; animate(Date.now() + TOAST_MS); } else ui.seen = n;
}
/** the toast's height above its resting place, 0..1 (null when there is none) */
export const toastP = () => { const t = ui.toast; if (!t) return null; const a = Date.now() - t.t0; if (a >= TOAST_MS) { ui.toast = null; return null; } return Math.min(1, a / 260, (TOAST_MS - a) / 260); };
export const toastOpen = () => { const t = ui.toast; if (!t) return; ui.toast = null; ui.tab = 'mal'; ui.folder = 'in'; openMessage(t.id); };
export const folderPick = (f) => { ui.folder = f; ui.reading = null; sim.touch(); };
const turn = (d) => { const L = letter(ui.reading); if (!L) return; const n = Math.max(1, Math.ceil(L.lines.length / LPP)); ui.page = Math.max(0, Math.min(n - 1, ui.page + d)); sim.touch(); };
export const MAIL_ROWS = 8;
export const mailScroll = (d) => { ui.mailTop = Math.max(0, Math.min(Math.max(0, inbox().length - MAIL_ROWS), ui.mailTop + d)); sim.touch(); };
export const previewOf = () => { const list = inbox(); const m = (ui.sel && list.find((x) => x.id === ui.sel)) || list[list.length - 1]; return m ? { m, fields: [['FROM', String(m.from).toUpperCase()], ['DATE', stamp(m)], ['SUBJECT', String(fill(m.subject)).toUpperCase()]], lines: wrap(String(fill(m.text)).toUpperCase(), 19) } : null; };
export const shortTime = (m) => stamp(m).slice(-5);

// ---- the links page ----
export function linkData(n = ui.link) {
  const s = sim.s, L = LINKS[n - 1], st = linkState(L, s);
  const sig = [['SIG STRENGTH', st.dB == null ? '--' : `${st.dB >= 0 ? '+' : ''}${st.dB} DB`], ['EST DIST', L.relay ? km(st.dist) : `${(st.dist / 1.852).toFixed(0)} NM`], ['FREQ RANGE', L.fr.toUpperCase()],
    ['TRACKED', st.tgt.name], ['BEARING', `${pad(st.brg, 3)}${L.relay ? ` EL ${Math.round(st.elev)}` : ''}`], ['IDENT', L.relay ? 'UOA RELAY' : 'SHORE STATION']];
  const banner = st.up ? ['LINK ESTABLISHED', 'ok'] : st.fading ? ['FADING: RISE TO IMPROVE', 'warn'] : st.status === 'NO LOCK' ? ['NO LOCK: AIM THE DISH', 'bad'] : [`NO CARRIER ${Math.round(st.eff)}M NEED ${L.max}M`, 'bad'];
  const sat = L.relay ? [
    ['COURSE', degm(st.brg)], ['ELEVATION', `${Math.round(st.elev)}`], ['SAT POS', ll(st.tgt)], ['COMLAN', `A-${100 + L.n * 13}`], ['DATA TRANS', st.up ? L.rate.toUpperCase() : '0'], ['ORBIT', 'GEO'],
    ['SPEED', '3.07 KM/S'], ['DIST', km(st.dist)], ['GEO LOCK', st.up ? 'LOCKED' : st.fading ? 'WEAK' : 'LOST'], ['TRACKING', st.up ? 'ARMED' : 'STANDBY'], ['SIG SOURCE', st.tgt.name], ['ALPHA CHAN', st.up ? (L.tx ? 'SEND' : 'RCV') : 'IDLE'],
  ] : [
    ['COURSE', degm(st.brg)], ['SURFACE', st.up ? 'CLEAR' : 'SUBMERGED'], ['STN POS', ll(st.tgt)], ['COMLAN', `B-${100 + L.n * 13}`], ['DATA TRANS', st.up ? L.rate.toUpperCase() : '0'], ['PROPAGATION', L.band === 'VLF' ? 'GROUND WAVE' : 'SKY WAVE'],
    ['POWER', L.band === 'VLF' ? '1.8 MW' : '10 KW'], ['DIST', `${(st.dist / 1.852).toFixed(0)} NM`], ['LOCK', st.up ? 'LOCKED' : st.fading ? 'WEAK' : 'LOST'], ['TRACKING', st.up ? 'ARMED' : 'STANDBY'], ['SIG SOURCE', st.tgt.name], ['ALPHA CHAN', st.up ? (L.tx ? 'SEND' : 'RCV') : 'IDLE'],
  ];
  return { L, st, sig: sig.map(([k, v]) => [k, String(v).toUpperCase()]), banner, sat: sat.map(([k, v]) => [k, String(v).toUpperCase()]), satLabel: L.relay ? 'INTEL SAT COM' : 'SHORE STATION COM' };
}
export const bandRows = () => BANDS.map((b) => { const ok = antDepth(b.ant) <= b.max; return { id: b.id, fr: b.fr, ok, v: b.ant === 'hull' ? 'ANY' : ok ? 'OPEN' : `<${b.max}M` }; });
export const txSource = () => SOURCES.find((q) => q.id === cm.source).link;

// ---- the controls page ----
const antStep = (k) => Math.max(1, Math.round(ANTS[k].max / 8));
export function antInfo(k) {
  const a = ant(k), D = ANTS[k], s = sim.s;
  if (D.tether) {
    const st = buoyState(), fix = a.fix;
    return { label: D.label.toUpperCase(), frac: a.ext / D.max,
      txt: st === 'fixing' ? 'LOST' : `${a.ext.toFixed(0)} OF ${D.max} M${Math.abs(a.set - a.ext) > 0.5 ? (a.set > a.ext ? ' ▲' : ' ▼') : ''}`,
      note: st === 'fixing' ? `TETHER PARTED. SPARE IN ${Math.ceil((fix.dur - fix.t) / 60)} MIN` : st === 'stowed' ? 'STOWED' : st === 'reeling' ? 'REELING IN' : st === 'surface' ? (s.speed > BUOY_KT - 1 ? `STREAMING HARD: PARTS OVER ${BUOY_KT} KT` : 'ON THE SURFACE')
        : a.ext >= D.max - 1 && buoyNeed(s) > D.max ? `PULLED UNDER: ${Math.round(buoyDepth(s))} M. SLOW OR COME UP` : `RISING: ${Math.round(buoyDepth(s))} M` };
  }
  return { label: D.label.toUpperCase(), frac: a.ext / D.max, txt: `${a.ext.toFixed(0)} / ${D.max} M${Math.abs(a.set - a.ext) > 0.3 ? (a.set > a.ext ? ' ▲' : ' ▼') : ''}`,
    note: `ANTENNA DEPTH ${antDepth(k, s).toFixed(0)} M${s.speed > D.kt ? ` · TOO FAST (OVER ${D.kt} KT)` : ''}` };
}
export function dishInfo() {
  const L = activeLink(), st = linkState(L);
  if (L.relay) return { aim: `AIM ${deg3(st.aim)}  SAT ${deg3(st.brg)}`, note: cm.auto ? 'AUTO TRACK ON. THE DISH FOLLOWS THE SAT.' : `OFF BY ${Math.round(st.off)}. ${st.off <= st.tol ? 'ON TARGET.' : 'TURN THE DISH.'}` };
  return { aim: 'OMNI', note: 'RADIO NEEDS NO AIMING.' };
}
export const emfInfo = () => {
  if (!cm.emf) return null;
  const e = emf(sim.s);
  return { uT: e.uT, bar: Math.min(1, Math.max(0, (e.uT - 30) / 600)), brg: e.brg, rel: e.brg == null ? null : e.brg - sim.s.heading, note: e.what ? `${e.what}${e.name ? `: ${e.name}` : ''}, ${e.brg} DEG, ${e.d.toFixed(1)} NM`.toUpperCase() : 'BACKGROUND FIELD ONLY.' };
};
export const sourceRows = () => SOURCES.map((x) => ({ id: x.id, label: x.label.toUpperCase(), status: linkState(LINKS[x.link - 1]).status, on: cm.source === x.id }));
export const reportState = () => { const t = canTransmit(); return t.ok ? `READY ON ${t.L.label}, ${t.st.dB} DB.` : `CANNOT TRANSMIT: ${t.L.label} IS ${t.st.status}.`; };

// ---- the contacts page ----
const D = () => DIAL[cm.band];
export const dirList = () => (cm.contacts || []).filter((c) => c.kind === ui.kind && isActive(c));
export const DIR_ROWS = 6;
export const dirMore = () => { const n = Math.max(1, Math.ceil(dirList().length / DIR_ROWS)); ui.dirPage = (ui.dirPage + 1) % n; sim.touch(); };
export const tuneTo = (c) => { tune(c.band, c.mhz); ui.msg = `Tuned to ${c.name}.`; sim.touch(); };
export const tuneNote = () => {
  const here = (cm.contacts || []).find((c) => isActive(c) && c.band === cm.band && Math.abs(c.mhz - cm.mhz) < D().fine * 0.6);
  return here && hailed().includes(here.id) ? `ON ${here.name}.` : "MATCH A CONTACT'S FREQUENCY, THEN HAIL.";
};
export const callLog = () => cm.log[0] || null;
export const callRows = (e) => [['CALL ORIGIN', 'AQN-101-' + new Date(timeBase.epoch).getUTCFullYear()], ['TO STATION', authCode(e.id) + '-' + e.band], ['AUTH CODE', authCode('aqn' + e.id)], ['LINK', e.secure ? 'SECURED' : 'UNSECURED'], ['CALL ROUTE', e.route], ['RANGE', `${e.dist} NM`]];
export const guardRows = () => GUARD.map((g) => ({ g, on: guardOn(g.id), open: bandOpen(g.band) }));
export const watchRows = () => watchList();
export const heardRows = () => cm.heard.slice(0, 6).map((h) => ({ h, fix: h.emergency ? fixOf(h.id) : null }));
export const guardToggle = (id) => { toggleGuard(id); sim.touch(); };
export const watchRemove = (w) => { removeWatch(w.band, w.mhz); sim.touch(); };
export const courseToFix = (fx) => { sim.setWpt(sim.newFix({ lat: fx.lat, lon: fx.lon, name: 'FIX' })); ui.msg = 'Course plotted to the fix.'; sim.touch(); };
export const guardTune = (g) => { tune(g.band, g.mhz); ui.msg = `Tuned to ${g.name}.`; sim.touch(); };
export function doHail() {
  const r = hail(); ui.msg = r.msg || '';
  if (r.ok) { sfx('radioSquelch', 0.7); toast(r.msg); } else if (!r.closed) { sfx('radioSquelch', 0.5); const st = sfxLoop('radioStatic', 0.8); setTimeout(() => st.stop(), 1800); }
  sim.touch();
}
// ---- the four tuning heads (owner, 2026-12-08): HF, VHF, UHF and LPI, each with its own frequency; the picked head is the one the keys tune and hail on ----
export const HEADS = Object.keys(DIAL);
export function headInfo(b) {
  const d = DIAL[b], mhz = cm.band === b ? cm.mhz : cm.mem[b], here = (cm.contacts || []).find((c) => isActive(c) && c.band === b && Math.abs(c.mhz - mhz) < d.fine * 0.6);
  return { b, mhz, on: cm.band === b, open: bandOpen(b), frac: (mhz - d.min) / (d.max - d.min), freq: b === 'LPI' ? mhz.toFixed(1) : mhz.toFixed(3), unit: b === 'LPI' ? 'KHZ' : 'MHZ',
    who: here && hailed().includes(here.id) ? here.name.toUpperCase() : null, carrier: !!here && bandOpen(b) && distNm(sim.s, here) <= rangeOf(here), mode: BANDS.find((x) => x.id === b).mode, ant: headAnt(b) };
}
/** a head's antenna: a mast (HF and VHF share it), the comm buoy (UHF) or the hull array (LPI, nothing to raise) */
export function headAnt(b) {
  const k = BANDS.find((x) => x.id === b).ant;
  if (k === 'hull') return { k, label: 'HULL ARRAY', txt: 'ANY DEPTH', frac: 1, note: 'FIXED TO THE HULL. NOTHING TO RAISE.', short: 'HULL ARRAY', title: 'THE HULL ARRAY' };
  const i = antInfo(k), a = ant(k);
  return { k, ...i, short: `${k === 'buoy' ? 'BUOY' : 'MAST'} ${Math.round(a.ext)} M`, title: k === 'buoy' ? 'THE COMM BUOY' : 'THE MAST' };
}
/** raise / lower a head's antenna one step (the buoy: stream or retract); returns false when there is none */
export function headMove(b, dir) {
  const { k } = headAnt(b); if (k === 'hull') return false;
  if (ANTS[k].tether) return dir > 0 ? deployBuoy() : stowBuoy();
  setAnt(k, ant(k).set + dir * antStep(k)); return true;
}
export function headSet(b, to) {   // 0 = stow, 1 = full out
  const { k } = headAnt(b); if (k === 'hull') return false;
  if (ANTS[k].tether) return to ? deployBuoy() : stowBuoy();
  setAnt(k, to ? ANTS[k].max : 0); return true;
}
export const stepToggle = () => { ui.fine = !ui.fine; sim.touch(); };
export const monitorNow = () => { ui.msg = addWatch(cm.band, cm.mhz) ? 'On the monitor list.' : 'Already watched.'; sim.touch(); };
export const pickHead = (b) => { if (cm.band !== b) tune(b, cm.mem[b]); ui.msg = ''; sim.touch(); };
export const nudgeHead = (b, sgn) => { if (cm.band !== b) tune(b, cm.mem[b]); bump(sgn); };
// What the box under the heads shows: the transcript of the calls, or the directory (BASES, SHIPS, SUBS, ORGS), or the guard watch. The VIEW key steps through them.
export const VIEWS = [['log', 'TRANSCRIPT'], ['base', 'BASES'], ['ship', 'SHIPS'], ['sub', 'SUBS'], ['org', 'ORGS'], ['guard', 'GUARD']];
export const viewId = () => VIEWS[ui.cmode][0];
export function nextView() { ui.cmode = (ui.cmode + 1) % VIEWS.length; const id = viewId(); if (id !== 'log' && id !== 'guard') ui.kind = id; ui.guard = id === 'guard'; ui.dirPage = 0; sim.touch(); }
export const toggleSecure = () => { cm.secure = !cm.secure; sim.touch(); };
const hm = (secs) => `${pad(Math.floor(secs / 3600) % 24, 2)}:${pad(Math.floor(secs / 60) % 60, 2)}`;
/** The conversations on the links, oldest first, as lines of 50 characters: [{ t, col: 'lbl'|'white'|'bad'|'yel', fix? }]. Our calls and their answers, and what the guard watch heard. */
export function transcriptLines(cols = 50) {
  const ev = [...cm.log.map((e) => ({ at: e.at, band: e.band, mhz: e.mhz, who: e.name, text: e.text, secure: e.secure, bad: e.distress, you: true })),
    ...cm.heard.map((h) => ({ at: h.at, band: h.band, mhz: h.mhz, who: h.name, text: h.text, bad: h.emergency, brg: h.brg, id: h.id, fix: h.emergency ? fixOf(h.id) : null }))].sort((a, b) => a.at - b.at);
  const out = [];
  for (const e of ev) {
    out.push({ t: `${hm(e.at)} ${e.band} ${e.band === 'LPI' ? e.mhz.toFixed(1) : e.mhz.toFixed(3)} ${e.you ? 'YOU>' : String(e.brg != null ? pad(e.brg, 3) + 'D' : '')} ${String(e.who).toUpperCase()}${e.secure ? ' (SECURE)' : ''}`.slice(0, cols), col: e.bad ? 'bad' : 'lbl' });
    for (const t of wrap(String(e.text).toUpperCase(), cols - 2)) out.push({ t: '  ' + t, col: e.bad ? 'bad' : 'white' });
    if (e.fix) out.push({ t: `  FIX +/-${e.fix.err} NM: TAP FOR COURSE`, col: 'yel', fix: e.fix, id: e.id });
  }
  return out;
}
const bump = (sgn) => { tune(cm.band, cm.mhz + sgn * (ui.fine ? D().fine : D().coarse)); sim.touch(); };

// ---- the keys ----
const key = (l, v, fn, on, off, extra = {}) => ({ l, v, fn, on, off, ...extra });
const antKeys = () => {
  const k = ui.ant, D1 = ANTS[k], a = ant(k), step = antStep(k), set = () => { ui.cview = 'ant'; };
  if (D1.tether) return [key('FLOAT', null, () => { set(); deployBuoy(); }), key('REEL IN', null, () => { set(); stowBuoy(); })];
  return [key('LOWER', null, () => { set(); setAnt(k, a.set - step); }), key('RAISE', null, () => { set(); setAnt(k, a.set + step); }), key('STOW', null, () => { set(); setAnt(k, 0); }), key('MAX', null, () => { set(); setAnt(k, D1.max); })];
};
const srcKeys = (withTx) => [...SOURCES.map((x) => key(x.id === 'radio' ? 'RADIO' : x.label.toUpperCase(), null, () => { cm.source = x.id; sim.touch(); }, cm.source === x.id)),
  key('BEST', null, () => { const b = bestSource(); if (b) cm.source = b.id; else toast('No usable link. Raise an antenna.', 'warn'); sim.touch(); }), ...(withTx ? [key('TRANSMIT', null, transmit, false, !canTransmit().ok || transferring())] : [])];
const dishKeys = () => {
  const L = activeLink(), nudge = (d) => { if (!L.relay) return; cm.auto = false; cm.aim[L.n] = (cm.aim[L.n] + d + 360) % 360; sim.touch(); };
  return [key('<< 10', null, () => nudge(-10), false, !L.relay), key('< 1', null, () => nudge(-1), false, !L.relay), key('1 >', null, () => nudge(1), false, !L.relay), key('10 >>', null, () => nudge(10), false, !L.relay),
    key('AUTO', cm.auto ? 'ON' : 'OFF', () => { if (cm.auto) { const st = linkState(L); if (L.relay) cm.aim[L.n] = Math.round(st.brg); } cm.auto = !cm.auto; sim.touch(); }, cm.auto, !L.relay)];
};
export function commands() {
  const tab = ui.tab;
  if (tab === 'lnk') return {
    top: [...SOURCES.map((x) => key(x.id === 'radio' ? 'RADIO' : x.label.toUpperCase(), null, () => { cm.source = x.id; sim.touch(); }, cm.source === x.id)), key('BEST', null, () => { const b = bestSource(); if (b) cm.source = b.id; else toast('No usable link. Raise an antenna.', 'warn'); sim.touch(); })],
    bottom: [...LINKS.map((L) => key(`LINK ${L.n}`, null, () => { ui.link = L.n; sim.touch(); }, ui.link === L.n)), key('DATA', ui.data ? 'ON' : 'OFF', () => { ui.data = !ui.data; sim.touch(); }, ui.data)],
  };
  if (tab === 'ctl') return {
    top: ui.cview === 'ant' ? antKeys() : ui.cview === 'src' ? srcKeys(true) : ui.cview === 'dish' ? dishKeys() : [key('DETECTOR', cm.emf ? 'ON' : 'OFF', () => { cm.emf = !cm.emf; sim.touch(); }, cm.emf)],
    bottom: [key('ANTENNA', ANTS[ui.ant].label.split(' ').pop().toUpperCase(), () => { if (ui.cview === 'ant') { const ks = Object.keys(ANTS); ui.ant = ks[(ks.indexOf(ui.ant) + 1) % ks.length]; } ui.cview = 'ant'; sim.touch(); }, ui.cview === 'ant'),
      key('SOURCE', null, () => { ui.cview = 'src'; sim.touch(); }, ui.cview === 'src'), key('DISH', null, () => { ui.cview = 'dish'; sim.touch(); }, ui.cview === 'dish'), key('EMF', null, () => { ui.cview = 'emf'; sim.touch(); }, ui.cview === 'emf')],
  };
  if (tab === 'con') return {
    top: [key('HAIL', null, doHail), key('<', null, () => bump(-1)), key('>', null, () => bump(1)), key('STEP', ui.fine ? 'FINE' : 'COARSE', stepToggle, ui.fine),
      key('MONITOR', null, monitorNow)],
    bottom: [...HEADS.map((b) => key(b, null, () => pickHead(b), cm.band === b)), key('VIEW', VIEWS[ui.cmode][1], nextView, viewId() !== 'log')],
  };
  // MAIL
  if (ui.reading != null) {
    const L = letter(ui.reading), n = L ? Math.max(1, Math.ceil(L.lines.length / LPP)) : 1;
    const offer = L && L.mid && L.st === 'new', gen = L && L.mid && isGenerated(L.mid);
    return {
      top: offer ? [key('ACCEPT', null, () => { if (gen ? acceptOffer(L.mid) : missions.startMission(L.mid)) logAccepted(L.mid); sim.touch(); }), ...(gen ? [key('DECLINE', L.m.compulsory ? 'COSTS STANDING' : null, () => { declineOffer(L.mid); sim.touch(); })] : [])] : [],
      bottom: [key('BACK', null, closeMessage), key('PAGE UP', `${ui.page + 1}/${n}`, () => turn(-1), false, ui.page <= 0), key('PAGE DOWN', null, () => turn(1), false, ui.page >= n - 1)],
    };
  }
  return { top: [key('TRANSMIT', null, transmit, false, !canTransmit().ok || transferring()), ordersKey()], bottom: [key('UP', null, () => mailScroll(-1), false, ui.mailTop <= 0), key('DOWN', null, () => mailScroll(1), false, ui.mailTop >= Math.max(0, inbox().length - 9))] };
}
export { clockText };
