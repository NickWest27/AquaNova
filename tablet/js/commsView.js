// The Comms console's controller (Nicole's station; owner, 2026-12-08: one 320 x 240 picture, drawn by pxComms.js). Four pages:
// LINKS (the four links and what they carry), CTRL (antennas, source, dish, report, EMF), CONTACTS (directory, tuning, call, guard watch)
// and COMMS (the tab id is mal: every message that comes or goes, one row each; a letter fills the page). It holds what each page says, and the two banks of keys:
// top = things you do, bottom = what you see. (Ported from the old HTML console, stations/comms*.js.)
import { tell } from './notify.js';
import { fixOf, llText } from './guard.js';
import { fill } from './player.js';
import { keepFast } from './pxAnim.js';
import { sim, gameDateText, clockText, timeBase } from './sim.js';
import { mailZoom, sfx, sfxLoop } from './audio.js';
import { gameState } from './persist.js';
import { toast } from './util.js';
import { ANTS, ant, setAnt, antDepth, deployBuoy, stowBuoy, buoyState, buoyDepth, buoyNeed, BUOY_KT, SOURCES, cm, LINKS, BANDS, linkState, activeLink, canTransmit, bestSource,
  DIAL, loadContacts, isActive, hailed, tune, hail, emf, authCode, bandOpen, distNm, scan, stationAt, talkKey, talkLog, GUARDS, allContacts, rangeOf, COMMON_VHF, onCommon, isShip, met, knownRange, rangeFacts, knownBearing, setTarget } from './commsModel.js';
import { startReport, transferring, logSent } from './transfer.js';
import missions from '../../game/systems/missionManager.js';
import { logAccepted } from './missionLog.js';
import { debriefsDue, sendDebrief } from './debrief.js';
import { storyDebriefDue } from './reports.js';
import { isGenerated, acceptOffer, declineOffer, pendingOffer, activeDef, quitMission, requestOrders, reportAsked } from './missionGen.js';

export const BUOY = BUOY_KT;
export const COMMS_TABS = [['lnk', 'LINKS'], ['ctl', 'CONTROLS'], ['con', 'CONTACTS'], ['mal', 'COMMS']];
export const ui = { tab: null, link: 1, data: false, ant: 'mast', kind: 'base', contact: null, fail: null, msg: '', dirTop: 0, mailTop: 0, reading: null, top: 0, quitArmed: 0, zoom: null, rep: false };
const KINDS = [['base', 'BASES'], ['ship', 'SHIPS'], ['sub', 'SUBS'], ['org', 'ORGS'], ['heard', 'HEARD']];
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
export function transmit(kind = 'science') {   // 'science' | 'position' | 'action'
  ui.rep = false;
  const r = startReport(kind);
  if (!r.ok) tell('comms', r.why === 'busy' ? 'A transmission is already under way' : `Cannot transmit: ${r.L.label} is ${r.st.status.toLowerCase()}`, 'warn');
  sim.touch();
}
/** DEBRIEF: shown on the Comms page while a completed mission has its debrief to send (debrief.js) */
function debriefKey() {
  const due = debriefsDue(), l = canTransmit().ok;
  return { l: 'DEBRIEF', v: due.length ? 'SEND' : null, off: !due.length || !l, on: false, fn: () => { const r = sendDebrief(); tell('comms', r.ok ? `Debrief sent: ${r.name}.` : r.why === 'link' ? 'No link: bring an antenna up first.' : 'No debrief to send.', r.ok ? '' : 'warn'); sim.touch(); } };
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
  return { l: 'ORDERS', v: 'REQUEST', off: !o.link, fn: () => { const r = requestOrders(); if (r.ok) logSent('Request for orders', 'Requesting orders from UOA. Nothing to report.'); tell('comms', r.ok ? 'Request sent. UOA will answer when they have something.' : r.why === 'link' ? 'No link. Bring an antenna up first.' : 'Not now.', r.ok ? '' : 'warn'); sim.touch(); } };
}

// ---- messages (owner, 2026-12-08: the COMMS page is where any message comes or goes) ----
const VIA = { 'SAT-COM': 'SATELLITE', LASER: 'LASER', HF: 'HF RADIO', VLF: 'VLF' };
export const fillText = (t) => fill(t);
export const viaOf = (m) => (m.via ? VIA[m.via] || String(m.via).toUpperCase() : '--');
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const dayTime = (m) => {
  if (m.gameClock != null) { const t = stamp(m); return [t.split(',')[0].slice(0, 6), t.slice(-5)]; }
  const d = new Date(m.receivedAt || 0); return [`${pad(d.getDate(), 2)} ${MON[d.getMonth()]}`, `${pad(d.getHours(), 2)}:${pad(d.getMinutes(), 2)}`];
};
export const dateOf = (m) => dayTime(m)[0];
export const timeOf = (m) => dayTime(m)[1];
/** every message, what came and what went, newest first (a sent one has out: true) */
export const messages = () => {
  const key = (m) => m.at || Date.parse(m.receivedAt) || 0;
  return [...inbox().map((m, i) => ({ m, i, k: key(m) })), ...(gameState.getProperty('mission.outbox') || []).filter((m) => m.subject).map((m, i) => ({ m: { ...m, out: true }, i: 1e6 + i, k: key(m) }))]
    .sort((x, y) => (y.k - x.k) || (y.i - x.i)).map((x) => x.m);
};
const FIELD = (m) => (m.out ? [['FROM', 'Aqua Nova'], ['TO', m.to || 'UOA Operations'], ['DATE', stamp(m)], ['SUBJECT', fill(m.subject)]]
  : [['FROM', FROM_FULL[m.from] || m.from], ['TO', 'Captain of the Aqua Nova'], ['DATE', stamp(m)], ['SUBJECT', fill(m.subject)]]);
export const letter = (id) => {
  const m = messages().find((x) => x.id === id); if (!m) return null;
  const mid = m.missionId || MISSION_OF[m.id], st = mid ? stateOf(mid) : null;
  return { m, mid, st, fields: FIELD(m).map(([k, v]) => [k, String(v).toUpperCase()]), lines: wrap(String(fill(m.text)).toUpperCase(), 38), gen: !!(mid && isGenerated(mid)), via: viaOf(m), link: LINKS.find((x) => x.label === m.via) || activeLink() };
};
/** ACCEPT and DECLINE on an open offer: the two buttons in the letter's left column (owner, 2026-12-08: no keys for them) */
export function declineLetter(L) { if (!L || !L.gen || L.st !== 'new') return; declineOffer(L.mid); sim.touch(); }
export function acceptLetter(L) { if (!L || !L.mid || L.st !== 'new') return; if (isGenerated(L.mid) ? acceptOffer(L.mid) : missions.startMission(L.mid)) logAccepted(L.mid); sim.touch(); }
export const LPP = 9;   // text lines the letter shows at once
// The 90s window zoom (owner, 2026-11-29; the HD console had it): four outline frames grow from the row to the page, and shrink back. The page below keeps drawing; pxComms.js draws the frames.
export const ZOOM_MS = 450;
const animate = (until) => { keepFast(until - Date.now() + 80); sim.touch(); };
export const ROW = { x: 3, y: 46, w: 312, h: 17 };
export function openMessage(id, rect = null) {
  const m = messages().find((x) => x.id === id); if (!m) return;
  if (!m.out && !m.read) setInbox(inbox().map((x) => (x.id === id ? { ...x, read: true } : x)));
  ui.reading = id; ui.top = 0; ui.zoom = { dir: 1, t0: Date.now(), rect: rect || ROW };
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
/** the letter's first shown line (a scroll bar on the page moves it; UP and DOWN too) */
export const letterTo = (n) => { const L = letter(ui.reading); if (!L) return; ui.top = Math.max(0, Math.min(Math.max(0, L.lines.length - LPP), n)); sim.touch(); };
export const letterBy = (d) => letterTo(ui.top + d * 3);
export const mailTo = (n) => { ui.mailTop = Math.max(0, Math.min(Math.max(0, messages().length - MAIL_ROWS), n)); sim.touch(); };
export const MAIL_ROWS = 6;
export const mailScroll = (d) => { ui.mailTop = Math.max(0, Math.min(Math.max(0, messages().length - MAIL_ROWS), ui.mailTop + d)); sim.touch(); };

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
export const bandRows = () => BANDS.map((b) => { const ok = bandOpen(b.id); return { id: b.id, fr: b.fr, ok, v: b.ant === 'hull' ? 'ANY' : ok ? 'OPEN' : `<${b.max}M` }; });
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
export const CARRIES = { mast: ['HF', 'VHF', 'AM', 'LASER'], buoy: ['VHF', 'UHF'], wire: ['VLF', 'ELF'], esm: ['HF', 'VHF', 'UHF'] };
/** Can this antenna itself use the band at its depth now? (VHF rides both the mast and the buoy, so each card shows its own.) The ESM reads any of them. */
export const carriedOpen = (k, id) => (k === 'esm' ? bandOpen(id) : antDepth(k) <= BANDS.find((b) => b.id === id).max);
export function antStatus(k) {
  const n = CARRIES[k].filter((id) => carriedOpen(k, id)).length, all = CARRIES[k].length;
  return n === all ? ['OPERATIVE', 'ok'] : n ? ['DEGRADED', 'warn'] : ['INOPERATIVE', 'bad'];
}
/** the signal on an antenna: the best of the links that ride it (the mast: laser and HF), in dB, and how strong that is for the link, 0..1 (dB is null with no carrier) */
export function antSignal(k) {
  let best = null;
  for (const L of LINKS) { if (L.ant !== k) continue; const st = linkState(L); if (st.dB != null && (!best || st.dB > best.dB)) best = { dB: st.dB, frac: Math.max(0, Math.min(1, st.dB / L.base)) }; }
  return best || { dB: null, frac: 0 };
}
const antStep = (k) => Math.max(1, Math.round(ANTS[k].max / 8));
/** an antenna's buttons: [label, action]. The mast: LOWER, RAISE, STOW, MAX. The comm buoy: RETRIEVE, STREAM. The VLF wire: RETRIEVE, STREAM, STOW, MAX. (owner, 2026-12-08) */
export function antButtons(k) {
  const D1 = ANTS[k], a = ant(k), st = antStep(k), pick = (fn) => () => { ui.ant = k; fn(); sim.touch(); document.dispatchEvent(new CustomEvent('antenna-set', { detail: { ant: k } })); };   // the comms lesson listens (commission.js)
  if (D1.tether) return [['RETRIEVE', pick(stowBuoy)], ['STREAM', pick(deployBuoy)]];
  const names = k === 'mast' ? ['LOWER', 'RAISE'] : ['RETRIEVE', 'STREAM'];
  return [[names[0], pick(() => setAnt(k, ant(k).set - st))], [names[1], pick(() => setAnt(k, ant(k).set + st))], ['STOW', pick(() => setAnt(k, 0))], ['MAX', pick(() => setAnt(k, D1.max))]];
}

// ---- the contacts page ----
// A list of the stations of one TYPE (bases, ships, subs, orgs) and the calls Nicole and Aria have heard (they listen on every channel, always).
// A tap opens the contact (zoom and sound as a message); HAIL tunes to it and calls, and the answer shows on the page. (owner, 2026-12-08)
export const DIR_ROWS = 8;
export const dirList = () => {
  if (ui.kind === 'heard') return cm.heard.slice(0, 40).map((h, i) => ({ key: 'h' + i, id: h.id, name: h.name, kind: 'heard', band: h.band, mhz: h.mhz, heard: h, brg: h.brg }));
  return (cm.contacts || []).filter((c) => c.kind === ui.kind && isActive(c) && met(c)).map((c) => ({ key: c.id, id: c.id, name: c.name, kind: c.kind, band: c.band, mhz: c.mhz, range: c.range, c }));
};
/** the directory scrolls (a bar on the page), it does not page (owner, 2026-12-08) */
export const dirTo = (n) => { ui.dirTop = Math.max(0, Math.min(Math.max(0, dirList().length - DIR_ROWS), n)); sim.touch(); };
export const rangeText = (it) => (it.band === 'LPI' ? 'ACOUSTIC' : it.range > 9999 ? 'VIA SAT' : `${it.range} NM`);
export const distText = (it) => {   // a range only where the ship has a way to know it (owner, B-067): else the bearing she holds, else nothing
  const c = it.c || (cm.contacts || []).find((x) => x.id === it.id) || allContacts().find((x) => x.id === it.id), f = c ? rangeFacts(c) : null;
  if (f) return `${f.approx ? '~' : ''}${Math.round(f.nm)} NM${f.ageS ? ` ${Math.round(f.ageS)}S AGO` : ''}`;
  const kb = c ? knownBearing(c) : null, fd = (cm.found || []).find((x) => x.id === it.id), brg = kb != null ? kb : it.brg != null ? it.brg : fd ? fd.brg : null;
  return brg != null ? `BRG ${deg3(brg)}` : '--';
};
export const callLog = (id) => cm.log.find((e) => e.id === id) || null;
export const callRows = (e) => [['CALL ORIGIN', 'AQN-101-' + new Date(timeBase.epoch).getUTCFullYear()], ['TO STATION', authCode(e.id) + '-' + e.band], ['AUTH CODE', authCode('aqn' + e.id)], ['LINK', e.secure ? 'SECURED' : 'UNSECURED'], ['CALL ROUTE', e.route], ...(e.dist == null ? [] : [['RANGE', `${e.dist} NM`]])];
/** what the contact page says: the call's particulars and the answer (or why there was none) */
export function contactLines(it) {
  const e = callLog(it.id), out = [];
  if (it.heard) out.push(`HEARD ${clockText(it.heard.at)}, BEARING ${deg3(it.heard.brg)}${it.heard.err != null ? ` +/-${it.heard.err} DEG, ${it.heard.q} SIGNAL` : ''}`, ...wrap(String(it.heard.text).toUpperCase(), 38), '');
  { const fx = it.heard && it.heard.emergency ? fixOf(it.id) : null; if (fx) out.push(`ESM FIX ${llText(fx.lat, fx.lon)}`, `+/- ${fx.err} NM`, ''); }
  if (e) { callRows(e).forEach(([k, v]) => out.push(`${k.padEnd(12)}${v}`)); out.push('', ...wrap(`${e.name}: ${e.text}`.toUpperCase(), 38)); }
  else if (ui.fail && ui.fail.id === it.id) out.push(...wrap(ui.fail.msg.toUpperCase(), 38));
  return out;
}
export function openContact(it, rect = null) {
  ui.contact = it; ui.top = 0; ui.msg = ''; ui.fail = null; ui.zoom = { dir: 1, t0: Date.now(), rect: rect || ROW };
  try { mailZoom(true); } catch (e) { console.warn('mail sound', e); }
  animate(Date.now() + ZOOM_MS); sim.touch();
}
export function closeContact() {
  if (!ui.contact) return; ui.contact = null; ui.zoom = { dir: -1, t0: Date.now(), rect: ui.zoom ? ui.zoom.rect : ROW };
  try { mailZoom(false); } catch (e) { console.warn('mail sound', e); }
  animate(Date.now() + ZOOM_MS); sim.touch();
}
export const contactTo = (n) => { const it = ui.contact; if (!it) return; ui.top = Math.max(0, Math.min(Math.max(0, contactLines(it).length - LPP), n)); sim.touch(); };
/** HAIL: tune to the contact and call; the answer is shown on its page */
export function hailContact(it) {
  const c = it.c || allContacts().find((x) => x.id === it.id); if (isShip(c)) setTarget(c.id); else tune(it.band, it.mhz);   // a ship is hailed by name on a common channel; a station on its own frequency
  const r = hail(); ui.fail = r.ok ? null : { id: it.id, msg: r.msg || '' }; ui.top = 0; ui.msg = '';
  if (r.ok) { sfx('radioSquelch', 0.7); toast(r.msg); } else if (!r.closed) { sfx('radioSquelch', 0.5); const st = sfxLoop('radioStatic', 0.8); setTimeout(() => st.stop(), 1800); }
  sim.touch();
}

// ---- the radio head (owner, 2026-12-14, B-056, mockup option B): pick a radio, pick a frequency, hail ----
// ACTIVE is what a call goes out on (the model's cm.band and cm.mhz); STANDBY is the next one, tuned with the step buttons and swapped in with FLIP.
// A tap on a frequency in the list recalls it as ACTIVE (the old one goes to STANDBY). Each radio remembers its own pair.
export const RADIOS = [['VHF', 'VHF'], ['HF', 'HF'], ['UHF', 'SAT'], ['LPI', 'LPI']];   // [model band, tab label]
const DEF_ACT = { VHF: 156.8, HF: 8.145, UHF: 250, LPI: 12.4 }, DEF_SBY = { VHF: 121.5, HF: 6.215, UHF: 260, LPI: 15 };
export const FREQ_ROWS = 5;
export const radioNow = () => (RADIOS.some(([b]) => b === cm.band) ? cm.band : 'HF');
export const freqStr = (b, m) => (b === 'LPI' ? (+m).toFixed(1) : (+m).toFixed(3));
export const sbyOf = (b = radioNow()) => (ui.sby && ui.sby[b] != null ? ui.sby[b] : DEF_SBY[b]);
export function setRadio(b) {
  if (b === cm.band) return;
  ui.mem = { ...(ui.mem || {}), [cm.band]: cm.mhz }; tune(b, (ui.mem && ui.mem[b]) ?? DEF_ACT[b]); ui.freqTop = 0; ui.msg = ''; sim.touch();
}
/** the frequencies on the radio's list: the stations it knows (named), the calling channels, what the last SCAN heard, and the calls overheard; by frequency */
export function freqList(b = radioNow()) {
  // the contacts first (owner, B-076): only those known, nearest first where the distance is known, the rest A to Z; then the channels and what was heard, by frequency
  const rows = new Map(), add = (mhz, name, extra = {}) => { const k = (+mhz).toFixed(3); if (!rows.has(k) || (!rows.get(k).name && name)) rows.set(k, { mhz: +mhz, name: name || null, ...extra }); };
  const all = allContacts(), contacts = [];
  for (const c of all) if (c.band === b && isActive(c) && met(c)) {
    const f = rangeFacts(c), nm = f ? f.nm : null;
    if (isShip(c)) { if (b === 'VHF') contacts.push({ mhz: null, ship: true, name: c.name.toUpperCase(), c, near: distNm(sim.s, c) <= rangeOf(c), nm }); }   // a ship, by NAME: she has no frequency of her own
    else contacts.push({ mhz: c.mhz, name: c.name.toUpperCase(), c, near: distNm(sim.s, c) <= rangeOf(c), nm });   // a station, on its own frequency
  }
  if (b === 'VHF') for (const c of all) if (isShip(c) && c.band !== 'VHF' && met(c)) { /* a ship is only called on VHF */ }
  contacts.sort((x, y) => (x.nm != null && y.nm != null ? x.nm - y.nm : x.nm != null ? -1 : y.nm != null ? 1 : x.name.localeCompare(y.name)));
  const taken = new Set(contacts.filter((r) => !r.ship).map((r) => (+r.mhz).toFixed(3)));
  for (const [gb, m, l] of GUARDS) if (gb === b && !taken.has(m.toFixed(3))) add(m, l);
  if (b === 'VHF') for (const [l, m] of COMMON_VHF) if (!taken.has(m.toFixed(3))) add(m, l);   // the common channels ships talk on
  for (const f of cm.found || []) if (cm.band === b && !taken.has((+f.mhz).toFixed(3))) add(f.mhz, f.name ? f.name.toUpperCase() : `HEARD BRG ${deg3(f.brg)} ${f.dB} DB`);
  for (const h of cm.heard || []) if (h.band === b && !taken.has((+h.mhz).toFixed(3))) add(h.mhz, h.name ? h.name.toUpperCase() : 'HEARD');
  return [...contacts, ...[...rows.values()].sort((x, y) => x.mhz - y.mhz)];
}
export const freqTo = (n) => { ui.freqTop = Math.max(0, Math.min(Math.max(0, freqList().length - FREQ_ROWS), n)); sim.touch(); };
/** a tap on a listed frequency: it becomes ACTIVE, the old ACTIVE becomes STANDBY */
/** a tap on a ship in the list: she is called by name, on a common channel */
export function pickShip(c) { setTarget(c.id); ui.msg = ''; sim.touch(); }
export function recall(mhz) { const b = radioNow(); if (Math.abs(mhz - cm.mhz) < 1e-6) return; ui.sby = { ...(ui.sby || {}), [b]: cm.mhz }; tune(b, mhz); ui.msg = ''; sim.touch(); }
export function flip() { const b = radioNow(), a = cm.mhz; tune(b, sbyOf(b)); ui.sby = { ...(ui.sby || {}), [b]: a }; ui.msg = ''; sim.touch(); }
const clampF = (b, m) => +Math.max(DIAL[b].min, Math.min(DIAL[b].max, m)).toFixed(3);
export const tuneSby = (d) => { const b = radioNow(); ui.sby = { ...(ui.sby || {}), [b]: clampF(b, sbyOf(b) + d) }; sim.touch(); };
const stepLabel = (n) => String(+n).replace(/^0\./, '.');
/** the four step buttons of the radio: [label, change in MHz (kHz on LPI)] */
export function tuneSteps(b = radioNow()) { const { coarse, fine } = DIAL[b]; return [[`-${stepLabel(coarse)}`, -coarse], [`-${stepLabel(fine)}`, -fine], [`+${stepLabel(fine)}`, fine], [`+${stepLabel(coarse)}`, coarse]]; }
export const toggleSecure = () => { cm.secure = !cm.secure; sim.touch(); };
export function scanBand() { const r = scan(); ui.msg = r.msg; ui.freqTop = 0; sfx('radioSquelch', 0.4); sim.touch(); }
/** HAIL: call on the ACTIVE frequency; the answer (or the static) goes into the transcript */
export function hailNow() {
  const r = hail(); ui.msg = r.ok ? '' : r.msg || '';
  if (r.ok) { sfx('radioSquelch', 0.7); toast(r.msg); } else if (!r.closed) { sfx('radioSquelch', 0.5); const st = sfxLoop('radioStatic', 0.8); setTimeout(() => st.stop(), 1800); }
  ui.talkTop = null; sim.touch();   // follow the newest line
}
export const talkTo = (n, max) => { ui.talkTop = Math.max(0, Math.min(max, n)); sim.touch(); };
/** the contact panel: the station on the ACTIVE frequency (or none), and what was said on it */
export function headPanel() { const st = stationAt(cm.band, cm.mhz), key = talkKey(cm.band, cm.mhz); return { st, key, log: talkLog(key), name: st ? st.name.toUpperCase() : null }; }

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
  if (tab === 'con') return { top: [], bottom: [] };   // the radio head has its own buttons on the page (B-056)
  // MAIL
  if (ui.reading != null) {
    return { top: [], bottom: [] };   // scroll bar only (B-052)
  }
  if (ui.rep) { const ask = reportAsked(), pk = (l, k) => key(l, ask === k ? 'ASKED' : null, () => transmit(k), ask === k); return { top: [storyDebriefDue() ? key('DEBRIEF', 'ASKED', () => transmit('science'), true) : pk('SCIENCE', 'science'), pk('POSITION', 'position'), pk('ACTION', 'action'), key('CANCEL', null, () => { ui.rep = false; sim.touch(); })], bottom: [] }; }   // which report (owner, 2026-12-09); the one the mission asks for is marked ASKED (B-005)
  return { top: [key('TRANSMIT', 'REPORT', () => { ui.rep = true; sim.touch(); }, false, !canTransmit().ok || transferring()), ordersKey(), ...(debriefsDue().length ? [debriefKey()] : [])], bottom: [] };   // scroll bar only (B-052)
}
export { clockText };
