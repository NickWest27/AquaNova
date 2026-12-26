// The SYS page on the 320 x 240 grid (owner, 2026-12-08: "a hull schematic like the engineering but with basic health info call outs").
//   y 18-27   the status banner (green, amber or red; a fire or flood names its compartment)
//   y 30-51   three call-outs: PROPULSION, REACTOR, LIFE SUPPORT
//   y 54-149  the ship's top view (the engineering computer's hull, engShip.js), rooms dim; a fire fills its compartment red, a flood blue
//   y 158-179 four call-outs: BALLAST, LAUNCH BAY, POWER, EMERGENCY. Each call-out has a leader to where the system sits in the hull.
//   y 184-215 six gauges: BATT, POWER, O2, CO2, HULL, PRESS
// No keys (owner, 2026-12-08): lights are on VW, the sonar on SNR, the bay override is an order to Marcus. The page only shows; the
// engineering computer in the hub is where systems are switched and repaired.
import { sim } from './sim.js';
import { isCritical, isLow } from './levels.js';
import { loadHull, loadHullHD, drawHull, roomPath, TOP, C } from './engShip.js';
import { eng, status, fusionOk, damaged, offNormal } from './engineering.js';
import { bay, bayDoorsOpen, BAY_SAFE_KT } from './bayops.js';

const DY = 42;   // the top view sits 42 px lower than on the engineering screen (TOP.y 12 -> 54)
const ST = { ok: ['OK', C.ok], degraded: ['DEGRADED', C.warn], offline: ['OFFLINE', C.bad], fire: ['FIRE', C.bad] };
const RANK = { ok: 0, degraded: 1, offline: 2, fire: 3 };
const worst = (ids) => ids.map(status).sort((a, b) => RANK[b] - RANK[a])[0];
const minHp = (ids) => Math.round(Math.min(...ids.map((id) => eng().health[id])));
const SEA = '#174575', FIRE_FILL = '#5C1622', FLOOD_FILL = '#1E5B91';

let hull = null, hd = false, loading = null;
function load(scr) {
  if (hull && (hd || !scr.hd)) return;
  if (!loading) loading = (scr.hd ? loadHullHD().then(() => { hd = true; return loadHull(); }) : loadHull()).then((h) => { hull = h; loading = null; });
}

// a call-out: a box with the system's name and its state, and a leader to a point on the hull (top-view coordinates)
function callout(scr, x, y, w, name, word, col, at) {
  const tz = scr.tz || 1, h = Math.round(6 + 16 * tz), px = TOP.x + at[0], py = TOP.y + DY + at[1], below = py > y;   // h: the box grows with the text size (up for the lower row)
  if (below) y -= h - 22; else y += Math.round(4 * (tz - 1));   // the banner above the top row needs room for larger text
  const ax = Math.max(x + 4, Math.min(x + w - 5, px)), ay = below ? y + h - 1 : y;
  scr.line(ax, ay, px, py, col);
  scr.rect(px - 1, py - 1, 3, 3, col);
  scr.rect(x, y, w, h, C.bg); scr.box(x, y, w, h, col);
  scr.text(scr.fit(name, w - 6), x + 3, y + 3, C.dim);
  scr.text(scr.fit(word, w - 6), x + 3, y + 3 + Math.round(9 * tz), col);
}

function gauge(scr, x, w, label, val, frac, bad) {
  const y = 184, col = bad ? C.bad : C.cyan;
  const tz = scr.tz || 1, v = Math.round(1 + 10 * tz), bar = v + 11;   // the value line and the bar follow the text size
  scr.text(label, x + 3, y + 1, C.dim);
  scr.text(val, x + w - 3, y + v, bad ? C.bad : C.text, 'right');
  scr.box(x + 3, y + bar, w - 6, 7, C.frame);
  const f = Math.round((w - 10) * Math.max(0, Math.min(1, frac)));
  if (f > 0) scr.rect(x + 5, y + bar + 2, f, 3, col);
}

export function drawSys(scr, { extra = 0 } = {}) {   // extra: width added on a wider screen (the bridge's): the banner reaches both edges
  load(scr);
  const s = sim.s, e = eng(), g = scr.g, b = bay(), doors = bayDoorsOpen();
  const flood = { fwd: e.flood.fwd > 0 || e.leak.fwd, aft: e.flood.aft > 0 || e.leak.aft };
  const NAME = { fwd: 'FORWARD', mid: 'MIDSHIPS', aft: 'AFT' };

  // ---- the banner ----
  const sysBad = ['propulsion', 'relays', 'scrubbers', 'o2', 'ballast'].some((id) => status(id) === 'offline');
  const sysWarn = ['relays', 'propulsion', 'scrubbers', 'o2', 'water', 'hvac', 'fire', 'bulkheads', 'ballast', 'air'].some((id) => status(id) !== 'ok');
  let msg, lvl;
  const cas = [e.fire ? 'FIRE ' + NAME[e.fire.comp] : '', flood.fwd ? 'FLOODING FORWARD' : '', flood.aft ? 'FLOODING AFT' : ''].filter(Boolean);
  if (cas.length) { msg = cas.join(' · '); lvl = 'bad'; }
  else if (isCritical('battery', s.battery) || isCritical('oxygen', s.oxygen) || isCritical('hull', s.hull) || sysBad) { msg = 'CRITICAL: RETURN TO DOCK'; lvl = 'bad'; }
  else if (isLow('battery', s.battery) || isLow('oxygen', s.oxygen) || isLow('hull', s.hull) || sysWarn) { msg = 'CAUTION: CHECK SYSTEMS'; lvl = 'warn'; }
  else { msg = 'ALL SYSTEMS NOMINAL'; lvl = 'ok'; }
  // name what is wrong (owner, B-123, B-129): any damage, and anything off its normal position
  const odd = [...damaged().map((d) => `${d.name} ${d.pct}%`), ...offNormal().map((o) => `${o.name} ${o.word}`)];
  if (odd.length && !cas.length) { if (lvl === 'ok') lvl = 'warn'; const head = lvl === 'bad' ? 'CRITICAL: ' : 'CHECK: ', shown = odd.slice(0, 2).join(', ').toUpperCase(); msg = head + shown + (odd.length > 2 ? ` +${odd.length - 2}` : ''); }
  const bc = lvl === 'bad' ? C.bad : lvl === 'warn' ? C.warn : C.ok;
  scr.rect(-(extra >> 1), 18, 320 + extra, 10, lvl === 'ok' ? '#0E3B4A' : lvl === 'warn' ? '#5E2A19' : FIRE_FILL);
  scr.text(msg, 160, 19, bc, 'center');

  // ---- the ship: hull, rooms, casualties ----
  g.save(); g.translate(0, DY);
  g.beginPath(); g.rect(0, TOP.y - 3, 320, TOP.h + 5); g.clip();   // the top view only: the side view stays on the engineering screen
  drawHull(scr, hull);
  if (hull) for (const q of hull.rooms) {
    const fill = e.fire && e.fire.comp === q.comp ? FIRE_FILL : flood[q.comp] ? FLOOD_FILL : null;
    if (scr.hd) {
      if (fill) { g.fillStyle = fill; roomPath(g, q.cols, TOP.x, TOP.y); g.fill(); }
      g.strokeStyle = fill ? (fill === FIRE_FILL ? C.bad : C.cyan) : C.frame; g.lineWidth = 0.6; g.setLineDash(q.r.unused ? [1, 1] : []); roomPath(g, q.cols, TOP.x, TOP.y); g.stroke(); g.setLineDash([]);
    } else {
      if (fill) for (const [x, a, bb] of q.cols) scr.rect(TOP.x + x, TOP.y + a, 1, bb - a + 1, fill);
      for (const [x, y] of q.edge) if (!q.r.unused || (x + y) % 2 === 0) scr.px(TOP.x + x, TOP.y + y, C.frame);
    }
  }
  g.restore();

  // ---- call-outs: above ----
  const one = (id) => { const st = status(id), [w, c] = ST[st], h = Math.floor(e.health[id]); return st === 'ok' && e.health[id] < 99.5 ? [`DAMAGED ${h}%`, C.warn] : [st === 'ok' || st === 'degraded' ? `${w} ${h}%` : w, c]; };
  { const [w, c] = one('propulsion'); callout(scr, 2, 30, 100, 'PROPULSION', w, c, [166, 30]); }
  { const fu = fusionOk() ? ['ONLINE', C.ok] : e.on.fusion ? ['FAULT', C.bad] : ['STANDBY', C.amber]; callout(scr, 110, 30, 100, 'REACTOR', fu[0], fu[1], [201, 44]); }
  { const ids = ['scrubbers', 'o2', 'water', 'hvac'], st = worst(ids), [w, c] = ST[st], off = offNormal().find((o) => /^(scrub|o2|water|hvac)\./.test(o.id)), hurt = minHp(ids) < 100;
    const word = off && st !== 'offline' && st !== 'fire' ? `${off.name.replace('scrubber ', '').toUpperCase()} ${off.word.toUpperCase()}` : st === 'ok' && hurt ? `DAMAGED ${minHp(ids)}%` : st === 'ok' || st === 'degraded' ? `${w} ${minHp(ids)}%` : w;
    callout(scr, 218, 30, 100, 'LIFE SUPPORT', word, st === 'ok' && (off || hurt) ? C.warn : c, [240, 34]); }
  // ---- call-outs: below ----
  { const ids = ['ballast', 'air'], st = worst(ids), [w, c] = ST[st]; callout(scr, 2, 158, 76, 'BALLAST', st === 'ok' ? `AIR ${Math.round(e.air)}%` : w, c, [80, 48]); }
  { const fast = doors && s.speed > BAY_SAFE_KT, w = doors ? (fast ? 'OPEN: FAST' : 'DOORS OPEN') : (b.doorDmg >= 100 || b.broken) ? 'JAMMED' : 'DOORS SHUT';
    callout(scr, 82, 158, 76, 'LAUNCH BAY', w, fast || b.doorDmg >= 100 || b.broken ? C.bad : doors ? C.amber : C.ok, [152, 48]); }
  { const off = Object.values(e.relays).filter((v) => !v).length, st = status('relays'), [w, c] = ST[st];
    callout(scr, 162, 158, 76, 'POWER', off && st !== 'offline' ? `${off} RELAY OFF` : st === 'ok' ? 'RELAYS OK' : w, off ? C.amber : c, [193, 60]); }
  { let w, c;
    if (e.fire) { w = 'FIRE ' + e.fire.comp.toUpperCase(); c = C.bad; }
    else if (flood.fwd || flood.aft) { w = 'FLOOD ' + (flood.fwd ? 'FWD' : 'AFT'); c = C.bad; }
    else { const st = worst(['fire', 'bulkheads']); [w, c] = ST[st]; if (st === 'ok') w = !e.bulk.fwd || !e.bulk.aft ? 'DOORS SHUT' : 'READY'; }
    callout(scr, 242, 158, 76, 'EMERGENCY', w, c, [280, 48]); }

  // ---- gauges ----
  const GW = 53;
  [['BATT', Math.round(s.battery) + '%', s.battery / 100, isCritical('battery', s.battery)],
    ['POWER', Math.round(s.power) + 'KW', s.power / 60, false],
    ['O2', Math.round(s.oxygen) + '%', s.oxygen / 100, isCritical('oxygen', s.oxygen)],
    ['CO2', s.co2.toFixed(2) + '%', s.co2 / 5, s.co2 > 1],
    ['HULL', Math.round(s.hull) + '%', s.hull / 100, isCritical('hull', s.hull)],
    ['PRESS', Math.round(s.depth / 10 + 1) + 'BAR', s.depth / 6000, s.depth > 4000]].forEach(([l, v, f, bad], i) => gauge(scr, i * GW + (i > 2 ? 1 : 0), GW, l, v, f, bad));
}
