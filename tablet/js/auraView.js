// The AURA page's controller (the Sensors console's AURA tab; owner, 2026-12-08: one 320 x 240 layout, drawn by pxAura.js). It holds what the page
// says and does: which AURA is picked, the chart range, the picked AURA's view, the words on each tile, and the two banks of keys.
// With nothing picked the keys act on every AURA; with one picked they act on it. (Ported from the old HTML panel, stations/aura.js.)
import { tell } from './notify.js';
import { sim, auraName, auraCraft, auraMinutes, AURA_SHAPES, SHAPE_RESEARCH, auraShapeNow, AURA_PERKS, AURA_DEPTHS, AURA_LOST_MIN, AURA_LOW_PCT, AURA_CHARGE_H, toward } from './sim.js';
import { selectedContact, contactList, targetOf } from './contacts.js';
import { launchAura, launchAllAuras, launchText, bayToldOk, tooFastToLaunch, rackBat, tubeBusy, tubeStatus, MIN_LAUNCH_PCT, BAY_SAFE_KT } from './bayops.js';
import { asTarget, targetMenuFor, toggleMenu } from './craftTarget.js';
import { GATES_ON } from './unlocks.js';
import { research } from './science.js';
import { desigOf } from './sonar.js';
import { SIZES, SIZE_IDS, KIND_IDS, startSearch, planText, contactDatum } from './searchPlan.js';

export const ordersOk = () => !GATES_ON || research.has('aura-orders');
export const RANGES = [1, 2, 4, 8, 16, 32, 64];                      // the chart with every AURA
export const MAP_RANGES = [0.25, 0.5, 1, 2, 4, 8, 16, 32, 64];        // the picked AURA's nav map
export const ui = { tmenu: false, tTop: 0, sel: null, range: null, mrange: 2, mode: 'synth', tgt: null, orders: false, held: '', fitKey: null, search: null };   // kept while the page is closed and opened again
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const say = (t) => tell('sensors', t);
const out = (n) => sim.s.auras.find((q) => q.n === n);
export const outAura = out;
export const cur = () => (ui.sel ? out(ui.sel) : null);
const noBay = () => [1, 2, 3, 4].every((n) => sim.s.auras.some((w) => w.n === n) || tubeBusy(n));   // every AURA is out or its own docking port is cycling
const hhmm = (t) => `${String(Math.floor(t / 3600) % 24).padStart(2, '0')}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}`;
const hmShort = (m) => { const t = Math.max(0, Math.round(m)); return t >= 60 ? `${Math.floor(t / 60)}H${String(t % 60).padStart(2, '0')}M` : `${t}M`; };   // rounded once, so never 1H60M
const hm = (m) => { const t = Math.max(0, Math.round(m)); return t >= 60 ? `${Math.floor(t / 60)} h ${t % 60} min` : `${t} min`; };
export const latc = (v) => `${Math.abs(v).toFixed(3)}${v >= 0 ? 'N' : 'S'}`, lonc = (v) => `${Math.abs(v).toFixed(3)}${v >= 0 ? 'E' : 'W'}`;
const pad3 = (n) => String(Math.round(((n % 360) + 360) % 360)).padStart(3, '0');

// the smallest range that shows every AURA out (owner, 2026-12-03: the chart opens with all of them in view)
const fitRange = () => { const far = Math.max(0, ...sim.s.auras.filter((w) => !w.dead).map((w) => toward(sim.s, w).nm)) * 1.15; return RANGES.find((r) => r >= far) || RANGES[RANGES.length - 1]; };
/** called as the page draws: the first range, and a new fit when an AURA goes out or comes home */
export function tick() {
  const fk = sim.s.auras.map((w) => w.n).join();
  if (ui.range == null || fk !== ui.fitKey) { ui.fitKey = fk; ui.range = fitRange(); }
}
export const zoom = (d) => {
  if (ui.sel && ui.mode === 'map') ui.mrange = MAP_RANGES[clamp(MAP_RANGES.indexOf(ui.mrange) + d, 0, MAP_RANGES.length - 1)];
  else ui.range = RANGES[clamp(RANGES.indexOf(ui.range) + d, 0, RANGES.length - 1)];
  sim.touch();
};
export const toggle = (n) => { ui.sel = ui.sel === n ? null : n; ui.tmenu = false; ui.orders = false; ui.search = null; sim.touch(); };
export const toggleView = () => { ui.mode = ui.mode === 'map' ? 'synth' : 'map'; sim.touch(); };
export const VIEW_LBL = { synth: 'VIEW: SYNTHETIC VISION', map: 'VIEW: NAV MAP' };

// ---- words ----
const SAY = { escort: 'IN FORMATION', manual: 'MANUAL', search: 'SEARCH', relay: 'RELAY', recall: 'RETURNING', task: 'INVESTIGATING', trail: 'INVESTIGATING' };
// what an AURA is chasing, by name once it is identified, else by its track number (owner, 2026-11-30)
const trailName = (w) => { const t = w.trail; if (!t) return 'a contact'; const id = `${t.kind}:${t.id}`, v = t.kind === 'ship' && sim.traffic ? sim.traffic.cand.concat(sim.traffic.scripted || [], sim.traffic.escorts || []).find((x) => String(x.id) === t.id) : null;
  if (v && v.ident) return v.name; if (t.kind === 'inst') { const p = sim.s.pois.find((q) => String(q.id) === t.id); if (p) return p.name; } const d = desigOf(id); return d ? `${d}, unidentified` : 'an unidentified contact'; };
export const orderText = (w) => {
  const poi = w.target != null ? sim.s.pois.find((p) => p.id === w.target) : null;
  return w.dead ? 'ADRIFT: NO POWER' : w.arrived ? 'ALONGSIDE' : w.mode === 'task' ? `INVESTIGATING ${poi ? poi.name : 'SITE'}` : w.mode === 'trail' ? `INVESTIGATING ${trailName(w)}` : w.mode === 'reach' ? 'RELAY: REACHING'
    : w.mode === 'escort' && w.rejoin ? 'REJOINING' : SAY[w.mode] || String(w.mode).toUpperCase();
};
const darkMin = (w) => Math.max(0, Math.floor((sim.s.clock - (w.loss ? w.loss.at : w.lostAt || sim.s.clock)) / 60));
// No link: the ship does not know where the AURA is or which step of the protocol it is on, only how long it has been and what the protocol says it should be doing by now
const expect = (w) => { const m = w.deadAt != null ? (sim.s.clock - w.deadAt) / 60 : 0; return m >= 2 * AURA_LOST_MIN ? 'SHOULD PING EVERY ' + AURA_LOST_MIN + ' MIN' : m >= AURA_LOST_MIN ? 'SHOULD SURFACE TO CALL' : 'SHOULD RETURN TO INTERCEPT'; };
export const linkShort = (w) => { const l = sim.auraLink(w); return l.raw ? `LINK ${l.nm.toFixed(1)}/${l.max} NM` : l.via === 'lpi' ? `LPI ${l.nm.toFixed(1)} NM` : l.via === 'surface' ? 'SURFACE LINK' : 'NO TELEMETRY'; };
const tubeLine = (n) => { const t = tubeStatus(n); return t ? `${t.kind === 'launch' ? 'LAUNCHING' : 'RECOVERING'} ${t.step} ${t.left}S`.toUpperCase() : null; };
const bayText = (n) => { const b = rackBat(n); return b >= 99.5 ? 'IN BAY, FULLY CHARGED' : `IN BAY, CHARGING ${Math.round(b)}%`; };
const PERK = { 1: 'CHARTS +0.6 NM FARTHER', 2: 'HOLDS THE LEAD AHEAD', 3: 'DRIFTS IN AND OUT', 4: '24 KT, SITE IN 70 S' };   // the perks in one line each
const perk = (n) => PERK[n] || String(AURA_PERKS[n].text).toUpperCase();
/** a tile: the name, four short lines (each { t, bad, warn }), and the speed, depth and heading stack on the right */
export function tile(n) {
  const q = out(n), name = auraName(q || { n }).toUpperCase(), tl = tubeLine(n);
  if (!q) return { n, name, dead: false, dark: false, rows: [{ t: tl || bayText(n), warn: !!tl }, { t: perk(n) }], stack: null };
  const c = auraCraft(q), m = auraMinutes(q), bat = Math.round(q.bat == null ? 100 : q.bat), lk = sim.auraLink(q);
  if (q.dark) { const k = sim.auraSeen(q); return { n, name, dead: !!q.dead, dark: true, rows: [{ t: `NO TELEMETRY ${darkMin(q)} MIN`, warn: true }, { t: expect(q), warn: true }], stack: [`LAST ${hhmm(k.at)}`] }; }
  return { n, name, dead: !!q.dead, dark: false,
    rows: [{ t: tl || orderText(q), warn: !!tl },
      { t: `BAT ${bat}% ${hmShort(m.empty)}`, bad: bat <= AURA_LOW_PCT }, { t: linkShort(q), warn: !lk.raw }],
    stack: [`SPD ${(c.kt || 0).toFixed(1)}`, `DEP ${Math.round(c.depth || 0)}`, `HDG ${pad3(c.heading)}`] };
}
/** the picked AURA's cut-out: name, order, link, battery */
export function bigInfo(n) {
  const q = out(n), name = auraName(q || { n }).toUpperCase(), tl = tubeLine(n);
  if (!q) return { name, lost: false, lines: [{ t: tl || bayText(n), warn: !!tl }, { t: '' }, { t: '' }] };
  const m = auraMinutes(q), bat = Math.round(q.bat == null ? 100 : q.bat), l = sim.auraLink(q);
  if (q.dark) { const k = sim.auraSeen(q); return { name, lost: true, lines: [{ t: `LAST ${hhmm(k.at)} ${latc(k.lat)}` }, { t: `NO TELEMETRY ${darkMin(q)} MIN`, warn: true }, { t: expect(q), warn: true }] }; }
  return { name, lost: false, lines: [{ t: tl || orderText(q), warn: !!tl }, { t: !l.raw && q.store && Object.keys(q.store).length ? `STORED ${Object.keys(q.store).length}: NO LINK` : linkShort(q), warn: !l.raw }, { t: `BAT ${bat}% ${hmShort(m.empty)}`, bad: bat <= AURA_LOW_PCT }] };
}
export const bayLine = (n) => tubeLine(n) || bayText(n);
export const gps = () => ({ out: sim.s.auras.length, fix: sim.hasGps() });

// ---- what a view looks from: the picked AURA's craft, and its target ----
export const taskContact = (w) => {   // what an AURA is working on, as a contact: the contact it trails, or the site it investigates; else the page's selection
  if (!w) return null;
  const id = w.mode === 'trail' && w.trail ? (w.trail.kind === 'ship' ? 'ship:' : 'poi:') + w.trail.id : w.mode === 'task' && w.target != null ? 'poi:' + w.target : null;
  const c = id ? contactList().find((x) => x.id === id) : null; if (c) return c;
  return w.mode === 'trail' && w.trail && w.trail.last ? { label: 'CONTACT ON TRAIL', lat: w.trail.last.lat, lon: w.trail.last.lon } : null;
};
export function targetNow() {
  if (ui.tgt) return asTarget(ui.tgt);
  const t = targetOf(taskContact(cur()) || selectedContact());
  return t ? { ...t, name: String(t.name || 'TARGET').toUpperCase() } : null;
}
/** a tap on the target box: the next known contact, Aqua Nova first, then none */
export const TARGET_NM = 50;   // targets listed within 50 nm of the AURA (owner, 2026-12-09)
export const targetMenu = () => { const w = cur(); return targetMenuFor(ui, w && !w.dark ? auraCraft(w) : null, TARGET_NM); };
export const toggleTargetMenu = () => toggleMenu(ui);

// ---- the keys: two banks of five. Top, the actions (orders). Bottom, the view (the chart's range, the picked AURA's view) and the way back. ----
const key = (l, v, fn, on, off, extra = {}) => ({ l, v, fn, on, off, ...extra });

// ---- the search: three short choices on the keys (owner, 2026-12-08: no dialog). Top: the four patterns and START. Bottom: SIZE, DATUM, CANCEL. ----
const openSearch = (craft) => { ui.search = { craft, kind: 'square', size: 'medium', at: 'here' }; say(planText('square', 'medium')); sim.touch(); };
function searchKeys() {
  const q = ui.search, c = contactDatum(), upd = () => { say(planText(q.kind, q.size, q.at)); sim.touch(); };
  const short = { square: 'SQUARE', sector: 'SECTOR', parallel: 'PARALLEL', creeping: 'CREEPING' };
  return {
    top: [...KIND_IDS.map((k) => key(short[k], null, () => { q.kind = k; upd(); }, q.kind === k)),
      key('START', null, () => { const r = startSearch(q.craft, q.kind, q.size, q.at); say(r.text); if (r.ok) ui.search = null; sim.touch(); }, false, false, { warn: true })],
    bottom: [key('SIZE', SIZES[q.size].name, () => { q.size = SIZE_IDS[(SIZE_IDS.indexOf(q.size) + 1) % SIZE_IDS.length]; upd(); }),
      key('DATUM', q.at === 'contact' ? 'CONTACT' : 'HERE', () => { q.at = q.at === 'here' && c ? 'contact' : 'here'; upd(); }, q.at === 'contact', !c && q.at === 'here'),
      null, null,
      key('CANCEL', null, () => { ui.search = null; say('Search cancelled'); sim.touch(); })],
  };
}
export function commands() {
  if (ui.search) return searchKeys();
  const s = sim.s, ok = ordersOk(), w = cur(), c = selectedContact(), sel = ui.sel;
  const rng = [key('RNG -', null, () => zoom(1), false, !!sel && ui.mode !== 'map'), key('RNG +', null, () => zoom(-1), false, !!sel && ui.mode !== 'map')];
  if (!sel) {
    const live = s.auras.filter((q) => !q.dead), allEsc = live.length > 0 && live.every((q) => q.mode === 'escort');
    const deployAll = () => { const r = launchAllAuras(); say(r.ok ? `Launching ${r.count === 1 ? 'the last AURA' : `${r.count} AURAs`}, one a minute` : { docked: 'Docked: undock first', fast: `Slow to ${BAY_SAFE_KT} kt to launch`, full: 'Every AURA is out', charge: 'No AURA in the rack has 20% charge' }[r.why] || 'The bay cannot launch now'); };
    return {
      top: [key('DEPLOY', 'ALL', deployAll, false, s.docked || s.auras.length >= 4 || noBay()),
        key('RECALL', 'ALL', () => { sim.recallAuras(); say('AURAs recalled'); }, false, !s.auras.length),
        key('FORMATION', allEsc ? 'IN' : 'REJOIN', () => { live.forEach((q) => sim.orderAura(q.n, 'escort')); say('All AURAs rejoining formation'); }, allEsc, !ok || !live.length || allEsc),
        key('SEARCH', null, () => openSearch('wall'), false, !ok || !live.length),
        key('RELAY', sim.s.auras.some((q) => q.mode === 'relay') ? 'STAND DOWN' : 'SET UP', () => { const up = sim.s.auras.find((q) => q.mode === 'relay'); if (up) { sim.standDownRelay(); say(`${auraName(up)} stands down and rejoins`); return; } const r = sim.setupRelay(); say(r.ok ? `${auraName(r.aura)} going up as a relay` : r.why === 'already' ? 'A relay is already up' : r.why === 'none' ? 'No AURAs are out' : 'Every AURA is busy'); }, false, !ok || !s.auras.length)],
      bottom: [key('AUTO', s.auraAuto === false ? 'OFF' : 'ON', () => { sim.setAuraAuto(s.auraAuto === false); say(sim.s.auraAuto ? 'Screen will intercept unidentified contacts' : 'Auto-intercept off'); }, s.auraAuto !== false),
        key('SCREEN', s.auraForm === 'tight' ? 'NARROW' : 'WIDE', () => { const tight = s.auraForm !== 'tight'; sim.setAuraForm(tight ? 'tight' : 'loose'); say(tight ? 'Formation tight' : 'Formation loose'); }, false, !ok),
        key('DEPTH', String(AURA_DEPTHS[s.auraDepth] || 'Auto').toUpperCase(), () => { const ks = Object.keys(AURA_DEPTHS), k = ks[(ks.indexOf(s.auraDepth) + 1) % ks.length]; sim.setAuraDepth(k); say(`AURA depth: ${AURA_DEPTHS[k].toLowerCase()}`); }, false, !ok), ...rng],
    };
  }
  const back = key('BACK', null, () => toggle(sel));
  if (!w) {   // in the bay: Launch sends only this one (owner, 2026-11-30)
    const b = rackBat(sel), fast = tooFastToLaunch();
    return { top: [key('LAUNCH', fast ? 'TOO FAST' : null, () => { const r = fast ? { ok: false, why: 'fast' } : launchAura(sel); if (bayToldOk('aura', r)) say(launchText(r)); }, false, s.docked || s.auras.length >= 4 || tubeBusy(sel) || b < MIN_LAUNCH_PCT)], bottom: [key('VIEW', null, () => {}, false, true), ...rng.map((k) => ({ ...k, off: true })), back] };
  }
  const view = key('VIEW', ui.mode === 'map' ? 'NAV MAP' : 'SYNTH', () => toggleView());
  if (w.dark) {   // a lost AURA hears nothing; the one thing we can do is send another out as a relay (Alex offers it too)
    const helping = s.auras.find((q) => q.mode === 'reach' && q.reachFor === w.n);
    return { top: [key('RELAY', helping ? 'REACHING' : 'TOWARD IT', () => { s.reachOffer = { lost: w.n, at: s.clock }; const o = sim.acceptReach(); say(o ? `${auraName(o.helper)} going out as a relay toward ${auraName(w)}` : 'No AURA is free to send (it needs its own link and 40% charge), or a hostile is near'); }, !!helping, !!helping || !sim.acceptReach)], bottom: [key('VIEW', null, () => {}, false, true), ...rng.map((k) => ({ ...k, off: true })), back] };
  }
  const off = !ok || w.dead || w.arrived;
  if (w.mode === 'manual' && !ui.orders) {   // the helm: turn while pressed, faster, slower, stop; super cruise
    const hold = (l, fn) => ({ l, hold: { down: () => { fn(true); ui.held = l; sim.touch(); }, up: () => { fn(false); ui.held = ''; sim.touch(); } }, on: () => ui.held === l });
    return {
      top: [hold('PORT', (d) => sim.auraHelm(w.n, { turn: d ? -1 : 0 })), hold('STBD', (d) => sim.auraHelm(w.n, { turn: d ? 1 : 0 })),
        key('SLOWER', null, () => sim.auraHelm(w.n, { thr: (w.thr || 0) - 0.25 })), key('FASTER', null, () => sim.auraHelm(w.n, { thr: (w.thr || 0) + 0.25 })), key('STOP', null, () => sim.auraHelm(w.n, { thr: 0 }), false, false, { stop: true })],
      bottom: [key('ORDERS', null, () => { ui.orders = true; sim.touch(); }), key('CRUISE', w.cruise ? 'ON' : 'OFF', () => { if (!sim.auraLink(w).raw) { say(`${auraName(w)}: no control link`); return; } w.cruise = !w.cruise; say(`${auraName(w)} super cruise ${w.cruise ? 'on' : 'off'}`); }, !!w.cruise), view, ...rng],
    };
  }
  const poi = c && c.poi && c.poi.type !== 'dock' ? c.poi : null, lowHome = w.low && w.mode === 'recall';
  return {
    top: [key('FORMATION', w.mode === 'escort' ? 'IN' : 'REJOIN', () => { sim.orderAura(w.n, 'escort'); say(`${auraName(w)} rejoining formation`); }, w.mode === 'escort', off || w.dark || w.mode === 'escort'),
      key('MANUAL', null, () => { if (w.mode === 'manual') { ui.orders = false; sim.touch(); return; } sim.orderAura(w.n, 'manual'); ui.orders = false; say(`${auraName(w)} is yours, Captain`); }, w.mode === 'manual', off),
      key('SEARCH', null, () => openSearch('w' + w.n), w.mode === 'search', off),
      key('RELAY', null, () => { if (w.mode === 'relay') { sim.orderAura(w.n, 'escort'); say(`${auraName(w)} stands down and rejoins`); return; } sim.orderAura(w.n, 'relay'); say(`${auraName(w)} going up as a relay`); }, w.mode === 'relay', off),
      key('INVEST', lowHome ? 'LOW CHARGE' : poi ? String(c.label).toUpperCase() : 'TAP A SITE', () => { const r = sim.taskAura(poi, w.n); say(r ? `${auraName(w)} sent to ${poi.name}` : `${auraName(w)} cannot take that now`); }, w.mode === 'task' && !!poi && w.target === poi.id, off || !poi || lowHome)],   // a low-charge AURA is on its way home to charge: no new task (owner, 2026-12-01)
    bottom: [view, ...rng, key('RECALL', null, () => { sim.recallAura(w.n); say(`${auraName(w)} recalled`); }, w.mode === 'recall', w.dead || w.arrived), back],
  };
}

// ---- formation shape (owner, 2026-12-19, B-068): screen, line abreast, trail, arrow; unlocked by the research "Advanced AURA control" ----
export const shapeInfo = () => ({ now: auraShapeNow(), unlocked: !!(sim.researched && sim.researched(SHAPE_RESEARCH)), name: AURA_SHAPES[auraShapeNow()] });
export function cycleShape() {
  const st = shapeInfo();
  if (!st.unlocked) { say('Formation shapes need the research Advanced AURA control. The AURAs hold the screen.'); return false; }
  const ks = Object.keys(AURA_SHAPES), k = ks[(ks.indexOf(st.now) + 1) % ks.length], r = sim.setAuraShape(k);
  if (r.ok) say(`Formation: ${AURA_SHAPES[k].toLowerCase()}`);
  return r.ok;
}
