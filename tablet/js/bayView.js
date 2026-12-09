// The Launch Bay page's controller (owner, 2026-12-09: one 320 x 240 layout, drawn by pxBay.js). It holds what the page says and does: which docking
// port is picked, each port's words (craft, status, level lines, the step box), and the two banks of keys. (Ported from the old HTML page, stations/bay.js.)
// Six docking ports (the room is the launch bay), each with an inner door and outer doors, each cycling on its own (owner, 2026-12-03).
// Rules and numbers: bayops.js. AURAs are flown from Sensors, Remora from the ROV station; the Tern is sent from here.
import { tell } from './notify.js';
import { supplies, money, SUPPLY_PRICE } from './economy.js';
import { launchTern } from './tern.js';
import { sim, toward, auraName, AURA_CHARGE_H } from './sim.js';
import { ROV_NAME, tetherLen, tetherOut, REMORA_STORE } from './rov.js';
import { portState, PORTS, portOfAura } from './bayDiagram.js';
import { pctLvl, mins } from './instruments.js';
import { TERN_SAFE_M, launchRemora, recoverRemora, remoraRearm, rearmStep, o2HoursLeft, O2_CHARGE_H, setManning, SHUTTLE_SEATS, SHUTTLE_COCKPIT, bay, busy, tubeBusy, rackBat, shuttle, launchAura, launchText, bayToldOk, tooFastToLaunch, receiveAuraNow, fetchAura, launchShuttle, recoverShuttle, sendShuttle, recallShuttle, fetchRemora, dockList, shuttleRangeNm, SHUTTLE_NAME, BAY_SAFE_KT, SHUTTLE_CHARGE_H, MIN_LAUNCH_PCT } from './bayops.js';

const toFull = (bat, hours) => ((100 - bat) / 100) * hours * 60;
const TERN_STATE = { fetch: 'FETCHING', recovering: 'RECOVERING A CRAFT', goto: 'UNDER WAY', station: 'HOLDING', steer: 'ON A HEADING', relay: 'RELAY', follow: 'ALONGSIDE', going: 'TO DOCK', exchange: 'AIRLOCK', returning: 'RETURNING', moored: 'MOORED', search: 'SEARCHING' };
const CRAFT = { rov: ROV_NAME.toUpperCase(), shuttle: SHUTTLE_NAME.toUpperCase(), aura: 'AURA' };
export const ui = { pick: null, sub: null, drop: false };   // sub: 'fetch' | 'send' (a list of choices on the keys, no dialog)
export const pickPort = (p) => { ui.pick = p; ui.sub = null; sim.touch(); };
const BUSY = 'Her docking port is still cycling';

/** the port shown when none is picked: the one with something going on */
export function autoPort() {
  const b = bay(), s = sim.s;
  if (b.ops.shuttle) return 2; if (b.ops.rov) return 5;
  const t = Object.values(b.tubes)[0]; if (t) return portOfAura(t.n);
  if (s.rov && !s.rov.lost) return 5; return 2;
}
export const port = () => ui.pick || autoPort();

/** what a docking port says: { P, ps, name, craft, status, cyc, lvl, why, rows, ready, empty, box }; a row is { k, f, lvl, t } (a bar) or { k, t } (a line) */
export function info(p) {
  const s = sim.s, w = s.auras, r = s.rov, b = bay(), sh = shuttle(), rr = remoraRearm(), o2 = sh.o2 == null ? 100 : sh.o2;
  const lost = !!(r && r.lost), fix = b.tetherFix, fast = s.speed > BAY_SAFE_KT && !s.docked, jam = b.doorDmg >= 100 || !!b.broken, dented = b.doorDmg > 0;
  const P = PORTS[p]; let name, craft, status, cyc = null, ready = true, why = '', lvl = 'ok', hold = ''; const rows = [];
  const flag = (l, w2) => { if ((l === 'bad' && lvl !== 'bad') || (l === 'warn' && lvl === 'ok')) { lvl = l; why = w2; } };
  const bar = (k, f, l, t) => rows.push({ k, f: Math.max(0, Math.min(1, f)), lvl: l || '', t }), line = (k, t) => rows.push({ k, t });
  if (fast) flag('bad', 'TOO FAST');
  if (P.aura) {
    const n = P.aura, q = w.find((x) => x.n === n), bat = q ? (q.bat == null ? 100 : q.bat) : rackBat(n); cyc = b.tubes[n] || null;
    name = auraName({ n }).toUpperCase(); craft = `AURA ${n} · ${name}`;
    status = cyc ? (cyc.kind === 'launch' ? 'LAUNCHING' : 'RECOVERING') : q ? `EMPTY · ${q.dead ? 'ADRIFT' : q.arrived ? 'ALONGSIDE' : 'OUT'}` : bat < 99.5 ? 'CHARGING' : 'READY';
    if (q && q.dead) flag('bad', 'NO POWER');
    if (bat < MIN_LAUNCH_PCT) { flag('warn', 'LOW BATT'); if (!q) hold = `CHARGING · ${MIN_LAUNCH_PCT}% NEEDED`; }
    bar('BATT', bat / 100, pctLvl(bat), `${Math.round(bat)}%`); line('FULL', q ? '—' : bat < 99.5 ? mins(toFull(bat, AURA_CHARGE_H)) : 'NOW');
  } else if (P.craft === 'shuttle') {
    const inBay = sh.state === 'bay'; cyc = b.ops.shuttle || null;
    name = craft = CRAFT.shuttle;
    status = cyc ? (cyc.kind === 'launch' ? 'LAUNCHING' : 'RECOVERING') : inBay ? (sh.bat < 99.5 || o2 < 99.5 ? 'CHARGING' : 'READY') : `EMPTY · ${sh.dead ? 'ADRIFT' : TERN_STATE[sh.mode] || 'OUT'}`;
    if (jam) flag('bad', 'DOORS JAMMED'); if (sh.dead) flag('bad', 'NO POWER');
    if (dented) flag('warn', `DOORS ${Math.round(b.doorDmg)}% DMG`); if (sh.bat < MIN_LAUNCH_PCT) flag('warn', 'LOW BATT'); if (o2 < MIN_LAUNCH_PCT) flag('warn', 'LOW O2');
    if (inBay && (sh.bat < MIN_LAUNCH_PCT || o2 < MIN_LAUNCH_PCT)) hold = `CHARGING · ${MIN_LAUNCH_PCT}% NEEDED`;
    const sp = Math.round(supplies());
    bar('BATT', sh.bat / 100, pctLvl(sh.bat), `${Math.round(sh.bat)}%`); bar('O2', o2 / 100, pctLvl(o2), `${Math.round(o2)}%`);
    line('FULL', inBay ? (sh.bat < 99.5 || o2 < 99.5 ? mins(Math.max(toFull(sh.bat, SHUTTLE_CHARGE_H), toFull(o2, O2_CHARGE_H))) : 'NOW') : mins(o2HoursLeft(sh) * 60) + ' AIR');
    line('STORES', `${sp}%${sp < 100 ? ' · ' + money((100 - sp) * SUPPLY_PRICE) : ''}`);
  } else {
    const tnm = r && !lost ? tetherOut(r) : 0; cyc = b.ops.rov || null;
    name = craft = CRAFT.rov;
    status = cyc ? (cyc.kind === 'launch' ? 'LAUNCHING' : 'RECOVERING') : r ? `EMPTY · ${lost ? 'LOST' : 'OUT'}` : rr ? (rearmStep(rr) === 'Unloading samples' ? 'UNLOADING' : 'RE-EQUIPPING') : fix ? 'NEW TETHER' : 'READY';
    if (jam) flag('bad', 'DOORS JAMMED'); if (lost) flag('bad', 'LOST');
    if (dented) flag('warn', `DOORS ${Math.round(b.doorDmg)}% DMG`); if (r && !lost && tnm / tetherLen() > 0.9) flag('warn', 'TETHER LIMIT');
    if (r && !lost && !cyc) hold = 'TETHER OUT'; else if (rr) hold = `${rearmStep(rr).toUpperCase()} · ${mins((rr.dur - rr.t) / 60)}`; else if (fix) hold = `NEW TETHER · ${mins((fix.dur - fix.t) / 60)}`;
    if (r && !lost) bar('TETHER', tnm / tetherLen(), tnm / tetherLen() > 0.9 ? 'warn' : '', `${Math.round(tnm)}/${tetherLen()}`);
    else if (rr) bar('READY', rr.t / rr.dur, 'warn', mins((rr.dur - rr.t) / 60));
    else if (fix) bar('TETHER', fix.t / fix.dur, 'warn', mins((fix.dur - fix.t) / 60));
    else line('CHARGE', 'NONE NEEDED');
    line('SAMPLES', `${(r ? r.cargo || [] : rr ? rr.cargo || [] : []).length} / ${REMORA_STORE}`);
  }
  // the status box: red with the step while a cycle runs, red with the reason while something stops it, else green READY
  const ps = portState(p), step = ps.step;
  if (cyc) { ready = false; hold = (step || status).toUpperCase(); } else if (lvl === 'bad') { ready = false; hold = why; } else if (hold) ready = false;
  const empty = !cyc && (P.aura ? !!w.find((x) => x.n === P.aura) : P.craft === 'shuttle' ? sh.state !== 'bay' : !!r);   // the craft is away: only EMPTY
  return { P, ps, name, craft, status, cyc, lvl, why, rows, ready, empty, box: ready ? 'READY' : hold, p };
}
export const all = () => Object.fromEntries([1, 2, 3, 4, 5, 6].map((p) => [p, info(p)]));
/** the cycle's countdown for the picked port: { f, left } or null */
export function cycle(X) {
  if (!X.cyc) return null;
  const tot = X.cyc.dur + (X.cyc.air || 0), left = Math.max(0, Math.ceil(tot - X.cyc.t));
  return { f: Math.min(1, X.cyc.t / (tot || 1)), left, text: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` };
}

// ---- the keys: top, the craft's own actions; bottom, the rest. A choice (a craft to fetch, a dock to send the Tern to) is a row of keys, not a dialog. ----
const key = (l, v, fn, on, off, extra = {}) => ({ l, v, fn, on, off, ...extra });
const launchRov = () => { const x = launchRemora(); if (!bayToldOk('rov', x)) return; tell('science', x.ok ? `${ROV_NAME} is being readied. About ${Math.round(x.secs)} seconds.` : ({ docked: 'Undock first', fast: 'Slow below 8 kt first', out: 'Already out', busy: BUSY, doors: 'The outer doors are too damaged to open', rearm: `The team are still unloading and re-equipping her: about ${x.mins} min`, tetherfix: `Engineering are splicing a new tether: about ${x.mins} min`, lost: 'Remora is lost. Send the Tern to fetch her' })[x.why] || 'Cannot launch now', x.ok ? 'mission' : 'error', { key: 'bay' }); };
const recoverRov = () => { const x = recoverRemora(); tell('science', x.ok ? `Bringing ${ROV_NAME} aboard. About ${Math.round(x.secs)} seconds.` : x.why === 'busy' ? BUSY : 'Bring Remora within 0.2 nm of the ship first', x.ok ? 'mission' : 'error', { key: 'bay' }); };
const ternLaunch = () => { const x = launchShuttle(); if (!bayToldOk('tern', x)) return; tell('security', x.ok ? `${SHUTTLE_NAME} is being readied. About ${Math.round(x.secs)} seconds.` : ({ docked: 'Undock first', fast: 'Slow below 8 kt first', busy: BUSY, doors: 'The outer doors are too damaged to open', charge: `${SHUTTLE_NAME} needs ${MIN_LAUNCH_PCT} percent charge`, o2: `${SHUTTLE_NAME} needs ${MIN_LAUNCH_PCT} percent air`, deep: `Engineering: it is not safe to launch ${SHUTTLE_NAME} below ${TERN_SAFE_M} m. Bring us up first`, standoff: `${SHUTTLE_NAME} is holding at a safe distance until we are above ${TERN_SAFE_M} m`, pilot: 'She needs at least one pilot' })[x.why] || 'Cannot launch now', x.ok ? 'mission' : 'error', { key: 'bay-tern' }); };
const fetchMsg = (n, x) => x.ok ? `${SHUTTLE_NAME} is going for AURA ${n}, ${x.nm.toFixed(1)} nm, about ${mins(x.hours * 60)}. It will hold where it is for her.` : x.why === 'range' ? `AURA ${n} is ${x.trip.toFixed(0)} nm there and back, more than ${SHUTTLE_NAME}'s ${x.range.toFixed(0)} nm range` : x.why === 'full' ? `${SHUTTLE_NAME}'s cradle is full` : 'Not available';
const rangeMsg = (what, x) => `${what} is ${x.trip.toFixed(0)} nm there and back, more than ${SHUTTLE_NAME}'s ${x.range.toFixed(0)} nm range`;
const end = () => { ui.sub = null; sim.touch(); };

function subKeys() {
  const s = sim.s, sh = shuttle(), pax = sh.pax || 0, cancel = key('CANCEL', null, end);
  if (ui.sub === 'fetch') {
    const list = s.auras.slice(0, 5);
    return { top: list.map((w) => key(`AURA ${w.n}`, `${toward(s, w).nm.toFixed(1)}NM ${w.dead ? 'DEAD' : Math.round(w.bat) + '%'}`, () => { const x = fetchAura(w.n); tell('security', fetchMsg(w.n, x), x.ok ? 'mission' : 'error'); end(); })), bottom: [null, null, null, null, cancel] };
  }
  const near = dockList().map((p) => ({ p, nm: toward(s, p).nm })).sort((a, c) => a.nm - c.nm).slice(0, 4);
  const send = (p, drop) => { const x = sendShuttle(p, drop); tell('helm', x.ok ? (drop ? `${SHUTTLE_NAME} is taking the team to ${p.name}.` : `${SHUTTLE_NAME} is off to ${p.name}, ${x.nm.toFixed(1)} nm, about ${mins(x.hours * 60)}.`) : x.why === 'range' ? rangeMsg(p.name, x) : 'Not available', x.ok ? 'mission' : 'error', { key: 'bay-tern' }); end(); };
  return { top: [...near.map(({ p, nm }) => key(p.name.toUpperCase().slice(0, 10), `${nm.toFixed(0)} NM`, () => send(p, ui.drop && !!pax))), ...Array(Math.max(0, 5 - near.length)).fill(null)],
    bottom: [key('DROP TEAM', ui.drop ? 'YES' : 'NO', () => { ui.drop = !ui.drop; sim.touch(); }, ui.drop, !pax), key('RANGE', `${shuttleRangeNm().toFixed(0)} NM`, () => {}, false, true), null, null, cancel] };
}

export function commands() {
  if (ui.sub) return subKeys();
  const s = sim.s, r = s.rov, b = bay(), sh = shuttle(), rr = remoraRearm(), p = port(), P = PORTS[p], w = s.auras;
  const lost = !!(r && r.lost), fix = b.tetherFix, o2 = sh.o2 == null ? 100 : sh.o2, pilots = sh.pilots == null ? 2 : sh.pilots, pax = sh.pax || 0;
  if (P.aura) {
    const n = P.aura, q = w.find((x) => x.n === n), t = b.tubes[n], bat = q ? (q.bat == null ? 100 : q.bat) : rackBat(n);
    if (t) return { top: [], bottom: [] };
    if (q) return { top: [q.arrived ? key('TAKE ABOARD', null, () => { const x = receiveAuraNow(n); tell('sensors', x.ok ? 'Taking it aboard' : 'Its docking port is cycling', x.ok ? '' : 'error'); }, false, tubeBusy(n)) : key('RECALL', null, () => { sim.recallAura(n); tell('sensors', `${auraName(q)} recalled`); })], bottom: [] };
    const tooFast = tooFastToLaunch();
    return { top: [key('LAUNCH', tooFast ? 'TOO FAST' : null, () => { const r = tooFast ? { ok: false, why: 'fast' } : launchAura(n); if (bayToldOk('aura', r)) tell('sensors', launchText(r), tooFast ? 'error' : 'mission'); }, false, s.docked || bat < MIN_LAUNCH_PCT)], bottom: [] };
  }
  if (P.craft === 'rov') return { top: [lost ? null : r ? key('RECOVER', null, recoverRov, false, busy('rov')) : key('LAUNCH', null, launchRov, false, s.docked || busy('rov') || !!rr || !!fix)], bottom: [] };
  // the Tern
  const inBay = sh.state === 'bay', free = !sh.dead && sh.mode !== 'fetch' && sh.mode !== 'recovering' && !sh.carry, need = Math.max(0, 100 - Math.round(supplies()));
  if (inBay) {
    return { top: [key('PILOTS', `${pilots} / ${SHUTTLE_COCKPIT}`, () => setManning((pilots + 1) % (SHUTTLE_COCKPIT + 1), pax)), key('PAX', `${pax} / ${SHUTTLE_SEATS}`, () => setManning(pilots, (pax + 1) % (SHUTTLE_SEATS + 1))),
      key('LAUNCH', null, ternLaunch, false, s.docked || busy('shuttle') || sh.bat < MIN_LAUNCH_PCT || o2 < MIN_LAUNCH_PCT || pilots === 0)],
    bottom: [s.docked ? null : key('SUPPLY RUN', null, () => { const x = launchTern({ kind: 'supply' }); tell('security', x.text || (x.ok ? 'Supply run under way' : 'The Tern cannot go now'), x.ok ? 'mission' : 'error'); }, false, !need || busy('shuttle'))] };
  }
  const top = [], bottom = [];
  if (lost && free) top.push(key('FETCH', 'REMORA', () => { const x = fetchRemora(); tell('security', x.ok ? `${SHUTTLE_NAME} is going for Remora, ${x.nm.toFixed(1)} nm, about ${mins(x.hours * 60)}.` : x.why === 'range' ? rangeMsg('Remora', x) : 'Not available', x.ok ? 'mission' : 'error', { key: 'bay-tern' }); }, false, false, { warn: true }));
  if (s.auras.length && free) top.push(key('FETCH', 'AURA', () => { ui.sub = 'fetch'; sim.touch(); }));
  if (sh.mode === 'moored') top.push(key('PICK UP', 'THE TEAM', () => { recallShuttle(); tell('helm', `${SHUTTLE_NAME} is boarding the team`); }));
  if (sh.mode === 'follow' && !sh.dead) { top.push(key('SEND TO', null, () => { ui.sub = 'send'; sim.touch(); }), key('TAKE ABOARD', null, () => { const x = recoverShuttle(); tell('security', x.ok ? `Bringing ${SHUTTLE_NAME} aboard.` : x.why === 'far' ? `${SHUTTLE_NAME} is too far from the ship` : 'Not available', x.ok ? '' : 'error'); }, false, busy('shuttle'))); }
  else if (sh.mode !== 'moored') top.push(key('RECALL', null, () => { recallShuttle(); tell('helm', `${SHUTTLE_NAME} recalled`); }, false, sh.dead));
  return { top: top.slice(0, 5), bottom };
}
