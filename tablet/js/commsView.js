// The Comms console's controller (Nicole's station; owner, 2026-12-08: one 320 x 240 picture, drawn by pxComms.js). Four pages:
// LINKS (the four links and what they carry), CTRL (antennas, source, dish, report, EMF), CONTACTS (directory, tuning, call, guard watch)
// and MAIL (the link, outbox, orders and the inbox; a letter fills the page). It holds what each page says, and the two banks of keys:
// top = things you do, bottom = what you see. (Ported from the old HTML console, stations/comms*.js.)
import { tell } from './notify.js';
import { fill } from './player.js';
import { sim, gameDateText, clockText, timeBase } from './sim.js';
import { mailZoom, sfx, sfxLoop } from './audio.js';
import { gameState } from './persist.js';
import { toast } from './util.js';
import { GUARD, guardOn, toggleGuard, watchList, addWatch, removeWatch, fixOf } from './guard.js';
import { ANTS, ant, setAnt, antDepth, deployBuoy, stowBuoy, buoyState, buoyDepth, buoyNeed, BUOY_KT, SOURCES, cm, LINKS, BANDS, linkState, activeLink, canTransmit, bestSource,
  DIAL, loadContacts, isActive, hailed, tune, hail, emf, authCode, bandOpen } from './commsModel.js';
import { startReport, transferring } from './transfer.js';
import missions from '../../game/systems/missionManager.js';
import { logAccepted } from './missionLog.js';
import { isGenerated, acceptOffer, declineOffer, pendingOffer, activeDef, quitMission, requestOrders } from './missionGen.js';

export const BUOY = BUOY_KT;
export const COMMS_TABS = [['lnk', 'LINKS'], ['ctl', 'CONTROLS'], ['con', 'CONTACTS'], ['mal', 'MAIL']];
export const ui = { tab: null, link: 1, data: false, ant: 'mast', kind: 'base', guard: false, fine: false, msg: '', dirPage: 0, mailTop: 0, reading: null, page: 0, quitArmed: 0 };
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
export function openMessage(id) {
  const m = inbox().find((x) => x.id === id); if (!m) return;
  if (!m.read) setInbox(inbox().map((x) => (x.id === id ? { ...x, read: true } : x)));
  ui.reading = id; ui.page = 0;
  try { mailZoom(true); } catch (e) { console.warn('mail sound', e); }
  sim.touch();
}
export function closeMessage() { if (ui.reading == null) return; ui.reading = null; try { mailZoom(false); } catch (e) { console.warn('mail sound', e); } sim.touch(); }
const turn = (d) => { const L = letter(ui.reading); if (!L) return; const n = Math.max(1, Math.ceil(L.lines.length / LPP)); ui.page = Math.max(0, Math.min(n - 1, ui.page + d)); sim.touch(); };
export const mailScroll = (d) => { ui.mailTop = Math.max(0, Math.min(Math.max(0, inbox().length - 9), ui.mailTop + d)); sim.touch(); };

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
export const txSource = () => activeLink().n;

// ---- the controls page ----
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
/** The links an antenna carries, and its state: OPERATIVE (all of them can be used at this depth), DEGRADED (some) or INOPERATIVE (none). The ESM reads the same antennas. */
export const CARRIES = { mast: ['HF', 'VHF', 'AM', 'LASER'], buoy: ['UHF'], wire: ['VLF', 'ELF'], esm: ['HF', 'VHF', 'UHF'] };
export const carriesText = (k) => CARRIES[k].map((id) => (id === 'UHF' && k === 'buoy' ? 'SATELLITE' : id)).join(' ');
export function antStatus(k) {
  const n = CARRIES[k].filter((id) => bandOpen(id)).length, all = CARRIES[k].length;
  return n === all ? ['OPERATIVE', 'ok'] : n ? ['DEGRADED', 'warn'] : ['INOPERATIVE', 'bad'];
}
const antStep = (k) => Math.max(1, Math.round(ANTS[k].max / 8));
/** an antenna's buttons: [label, action]. The mast: LOWER, RAISE, STOW, MAX. The comm buoy: RETRIEVE, STREAM. The VLF wire: RETRIEVE, STREAM, STOW, MAX. (owner, 2026-12-08) */
export function antButtons(k) {
  const D1 = ANTS[k], a = ant(k), st = antStep(k), pick = (fn) => () => { ui.ant = k; fn(); sim.touch(); };
  if (D1.tether) return [['RETRIEVE', pick(stowBuoy)], ['STREAM', pick(deployBuoy)]];
  const names = k === 'mast' ? ['LOWER', 'RAISE'] : ['RETRIEVE', 'STREAM'];
  return [[names[0], pick(() => setAnt(k, ant(k).set - st))], [names[1], pick(() => setAnt(k, ant(k).set + st))], ['STOW', pick(() => setAnt(k, 0))], ['MAX', pick(() => setAnt(k, D1.max))]];
}

// ---- the contacts page ----
const D = () => DIAL[cm.band];
export const dirList = () => (cm.contacts || []).filter((c) => c.kind === ui.kind && isActive(c));
export const DIR_ROWS = 9;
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
function doHail() {
  const r = hail(); ui.msg = r.msg || '';
  if (r.ok) { sfx('radioSquelch', 0.7); toast(r.msg); } else if (!r.closed) { sfx('radioSquelch', 0.5); const st = sfxLoop('radioStatic', 0.8); setTimeout(() => st.stop(), 1800); }
  sim.touch();
}
const BAND_DEFAULT = { HF: 10, VHF: 158, UHF: 280, LPI: 20 };
const nextBand = () => { const ks = Object.keys(DIAL); const b = ks[(ks.indexOf(cm.band) + 1) % ks.length]; tune(b, BAND_DEFAULT[b]); ui.dirPage = 0; sim.touch(); };
const bump = (sgn) => { tune(cm.band, cm.mhz + sgn * (ui.fine ? D().fine : D().coarse)); sim.touch(); };

// ---- the keys ----
const key = (l, v, fn, on, off, extra = {}) => ({ l, v, fn, on, off, ...extra });
const antKeys = () => antButtons(ui.ant).map(([l, fn]) => key(l, null, fn));
export function commands() {
  const tab = ui.tab;
  if (tab === 'lnk') return {
    top: [],
    bottom: [...LINKS.map((L) => key(`LINK ${L.n}`, null, () => { ui.link = L.n; sim.touch(); }, ui.link === L.n)), key('DATA', ui.data ? 'ON' : 'OFF', () => { ui.data = !ui.data; sim.touch(); }, ui.data)],
  };
  if (tab === 'ctl') return {
    top: antKeys(),
    bottom: Object.keys(ANTS).map((k) => key(ANTS[k].label.toUpperCase(), null, () => { ui.ant = k; sim.touch(); }, ui.ant === k)),
  };
  if (tab === 'con') return {
    top: [key('BAND', cm.band, nextBand), key('<', null, () => bump(-1)), key('>', null, () => bump(1)), key('HAIL', null, doHail), key('MONITOR', null, () => { ui.msg = addWatch(cm.band, cm.mhz) ? 'On the monitor list.' : 'Already watched.'; sim.touch(); })],
    bottom: [key('KIND', KIND_NAME[ui.kind], () => { const ks = KINDS.map((q) => q[0]); ui.kind = ks[(ks.indexOf(ui.kind) + 1) % ks.length]; ui.dirPage = 0; ui.guard = false; sim.touch(); }, !ui.guard),
      key('GUARD', null, () => { ui.guard = !ui.guard; sim.touch(); }, ui.guard), key('STEP', ui.fine ? 'FINE' : 'COARSE', () => { ui.fine = !ui.fine; sim.touch(); }, ui.fine),
      key('SECURE', cm.secure ? 'ON' : 'OFF', () => { cm.secure = !cm.secure; sim.touch(); }, cm.secure), key('MORE', null, dirMore, false, ui.guard || dirList().length <= DIR_ROWS)],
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
