// The Science ROV. Hand-piloted from the Launch Bay with touch controls. Slow, short range, and it carries
// the instruments AURAs lack. Stays on a tether to the ship. Working name: Remora (final name still to choose).
import { sim, toward, TIMESCALE } from './sim.js';
import { seafloor } from './seafloor.js';
import { TOOLS, addSample, pickKind, research, bumpStat } from './science.js';
import { el } from './util.js';

export const ROV_NAME = 'Remora';
export const ROV_KT = 2, SITE_NM = 0.15, NM_PER_DEG = 60;
// The tether (owner, 2026-12-01): 500 m (750 m with the Longer tether), and it counts in three dimensions: 500 m along the sea floor,
// or 500 m straight up or down from the ship, or anything between (the slant distance from the ship to her).
export const tetherLen = () => (research.has('rov-range') ? 750 : 500) * (sim.s.bay && sim.s.bay.rovWear >= 50 ? 0.5 : 1);   // a worn tether (over 50%) takes half its line (damage step 6)
export const rovRange = () => tetherLen() / 1852;   // the same length in nautical miles, for distances along the floor
/** Metres of tether out: the slant distance from the ship (or a point at the ship's depth) to her. */
export const tetherOut = (r, lat = r.lat, lon = r.lon, depth = r.depth, s = sim.s) => Math.hypot(toward(s, { lat, lon }).nm * 1852, (depth || 0) - (s.depth || 0));
const MAX_ROV_DEPTH = 600;
export const ROV_DIVE_MPS = 2;
export const FLOOR_HOLD_M = 1.5, FLOOR_REACH_M = 3;   // To floor holds her 1.5 m off the bottom; floor tools work within 3 m (arm's reach)   // Remora dives and climbs at 2 m per real second (was 8: too fast)
export const REMORA_STORE = 3;   // she is small: three samples, then she has to come home and be unloaded
export const rovCargo = () => (sim.s.rov && sim.s.rov.cargo) || [];
/** Remora is tethered to the Aqua Nova: the tether carries her control and data. It parts if the ship gets further than its length from her
 *  (2% slack). Her link is then lost: no control and no telemetry. The outer door closes, the Tern can launch and fetch her (bayops fetchRemora),
 *  and once she is back aboard Engineering need TETHER_REPAIR_S (2 h) to fit a new tether before she can be used again. */
export const TETHER_SNAP = 1.02, TETHER_REPAIR_S = 2 * 3600;
export const rovTethered = () => !!(sim.s.rov && !sim.s.rov.lost);
const GO_ARRIVE_NM = 0.03;
const HOME_NM = 0.03;   // about 55 m: alongside

/** s.rov = null (aboard) or { lat, lon, heading, depth, cmd:{thr,turn,dive}, job:null|{tool,end,site} } */
sim.launchRov = () => {
  const s = sim.s;
  if (s.rov) return { ok: false, why: 'out' };
  if (s.docked) return { ok: false, why: 'docked' };
  s.rov = { lat: s.lat, lon: s.lon, heading: s.heading, depth: s.depth, cmd: { thr: 0, turn: 0, dive: 0 }, job: null, cargo: [], auto: false, home: false };
  bumpStat('launched'); sim.touch(); return { ok: true };
};
/** Hand one carried sample to the lab. */
sim.deliverSample = (c) => addSample(c.kind, c.site ? sim.s.pois.find((p) => p.id === c.site) || null : null, c.tool);
/** Bring her aboard. With deliver=false the bay keeps the cargo and unloads it sample by sample. */
sim.recoverRov = (deliver = true) => {
  const s = sim.s; if (!s.rov) return { ok: false, why: 'aboard' };
  if (toward(s, s.rov).nm > 0.2) return { ok: false, why: 'far' };
  const cargo = s.rov.cargo || [];
  if (deliver) for (const c of cargo) sim.deliverSample(c);
  s.rov = null; sim.touch(); sim.emit('rov-recovered', { delivered: deliver ? cargo.length : 0 }); return { ok: true, delivered: deliver ? cargo.length : 0, cargo: deliver ? [] : cargo };
};
/** The site the ROV is working at, or null. */
export const rovSite = () => { const r = sim.s.rov; if (!r) return null; return sim.s.pois.find((p) => p.type !== 'dock' && toward(r, p).nm < SITE_NM) || null; };
export const rovFloor = () => { const r = sim.s.rov; return r && seafloor.ready ? seafloor.depthAt(r.lat, r.lon) : null; };

/** Start a tool. Returns { ok, why }. */
sim.rovUse = (toolId, want = null) => {   // want: a kind of sample asked for by name (Dr. Patel's 'water sample'); water can be taken anywhere
  const r = sim.s.rov, t = TOOLS[toolId];
  if (!r || !t || t.remora === false) return { ok: false, why: 'none' };
  if (r.lost) return { ok: false, why: 'lost' };
  if (r.job) return { ok: false, why: 'busy' };
  const fl = rovFloor(), site = rovSite(), kind = want === 'water' && t.pick.includes('water') ? 'water' : pickKind(toolId, site);
  if (!kind) return { ok: false, why: 'nothing' };
  if (kind !== 'magnetic' && (r.cargo || []).length >= REMORA_STORE) return { ok: false, why: 'full' };   // readings go up the tether, so they need no storage
  if (t.needsFloor && kind !== 'water' && !(fl != null && fl - r.depth <= FLOOR_REACH_M)) return { ok: false, why: 'floor' };   // a water sample can be taken anywhere in the water
  r.cmd = { thr: 0, turn: 0, dive: 0 }; r.auto = false; r.home = false; r.go = null; r.thrSet = 0; r.hdgTo = null; r.depTo = null;
  r.job = { tool: toolId, end: sim.s.clock + t.secs, site: site ? site.id : null };
  sim.touch(); return { ok: true };
};

// the helm will not dive the ship so far below Remora that the tether would part (it counts up and down too): 95% of its length
sim.depthCaps.push((s) => { const r = s.rov; if (!r || r.lost) return null; const h = toward(s, r).nm * 1852, L = tetherLen() * 0.95; return h >= L ? r.depth : r.depth + Math.sqrt(L * L - h * h); });
sim.hooks.push((dt) => {
  const s = sim.s, r = s.rov; if (!r) return;
  if (r.lost) return;   // tether parted: she sits where she was, out of contact, until the Tern fetches her
  if (s.docked) { s.rov = null; return; }
  if (tetherOut(r) > tetherLen() * TETHER_SNAP) {   // the ship has dragged the tether past its length (along, up or down): it parts
    Object.assign(r, { lost: true, lostAt: s.clock, job: null, go: null, auto: false, home: false, thrSet: 0, hdgTo: null, depTo: null, cmd: { thr: 0, turn: 0, dive: 0 } });
    const b = s.bay || (s.bay = {}); b.tetherBroken = true; b.override = false;   // the repair starts when she is back aboard
    sim.emit('rov-snapped', { lat: r.lat, lon: r.lon, nm: toward(s, r).nm, m: Math.round(tetherOut(r)) }); sim.touch(); return;
  }
  if (r.job) {
    if (s.clock >= r.job.end) {
      const site = s.pois.find((p) => p.id === r.job.site) || null, kind = pickKind(r.job.tool, site);
      if (kind === 'magnetic') {   // a live reading: straight up the tether to the lab
        sim.deliverSample({ kind, site: site ? site.id : null, tool: r.job.tool }); r.job = null;
        sim.emit('rov-reading', { kind, site: site ? site.name : 'open water' }); return;
      }
      (r.cargo ||= []).push({ kind, site: site ? site.id : null, tool: r.job.tool }); r.job = null;
      sim.emit('rov-sample', { kind, site: site ? site.name : 'open water', stored: r.cargo.length, store: REMORA_STORE, full: r.cargo.length >= REMORA_STORE });
    }
    return;
  }
  const c = r.cmd, manual = c.thr || c.turn || c.dive;
  if (manual) { r.auto = false; r.home = false; r.go = null; if (c.turn) r.hdgTo = null; if (c.dive) { r.depTo = null; r.floorHold = null; } }
  if (r.floorHold != null) { const f = rovFloor(); if (f != null) r.depTo = Math.max(0, f - r.floorHold); }   // following the bottom
  else if (r.go) { r.auto = false; r.home = false; }
  else if (r.auto) { autoReturn(r, dt); return; }
  // set-and-go: a target site, or a set speed, heading and depth that she holds until told otherwise
  let thr = c.thr || r.thrSet || 0;
  if (!manual && r.go) {
    const g = toward(r, r.go);
    if (g.nm <= GO_ARRIVE_NM) { const name = r.go.name; r.go = null; r.thrSet = 0; r.hdgTo = null; sim.emit('rov-arrived', { name }); thr = 0; }
    else { r.hdgTo = g.brg; thr = 1; }
  }
  const idle = !thr && !c.turn && !c.dive && r.hdgTo == null && r.depTo == null;
  if (idle) { r.home = r.home && toward(s, r).nm <= HOME_NM * 2; return; }
  if (!c.turn && r.hdgTo != null) {   // turn toward the set heading at 40 degrees a second
    const diff = ((r.hdgTo - r.heading + 540) % 360) - 180, step = 40 * dt;
    if (Math.abs(diff) <= step) { r.heading = (r.hdgTo + 360) % 360; if (!r.go) r.hdgTo = null; } else r.heading = (r.heading + Math.sign(diff) * step + 360) % 360;
  } else r.heading = (r.heading + c.turn * 40 * dt + 360) % 360;
  const turning = r.hdgTo != null && Math.abs(((r.hdgTo - r.heading + 540) % 360) - 180) > 20;   // she does not drive far off line while still swinging round
  const nm = (turning ? 0 : thr * ROV_KT * dt * TIMESCALE) / 3600, a = (r.heading * Math.PI) / 180;
  let lat = r.lat + (nm * Math.cos(a)) / NM_PER_DEG, lon = r.lon + (nm * Math.sin(a)) / (NM_PER_DEG * Math.cos((r.lat * Math.PI) / 180));
  let blocked = false;
  if (seafloor.ready) { const f = seafloor.depthAt(lat, lon); if (f == null || f < 2) { lat = r.lat; lon = r.lon; blocked = nm > 0; } }   // no driving onto land
  if (tetherOut(r, lat, lon) > Math.max(tetherLen(), tetherOut(r))) { lat = r.lat; lon = r.lon; blocked = nm > 0; }   // the tether is taut
  if (blocked && (r.go || r.thrSet)) { r.go = null; r.thrSet = 0; r.hdgTo = null; sim.emit('rov-blocked', r); }
  r.lat = lat; r.lon = lon;
  let d = r.depth;
  if (!c.dive && r.depTo != null) { const step = ROV_DIVE_MPS * dt; if (Math.abs(r.depTo - d) <= step) { d = r.depTo; r.depTo = null; } else d += Math.sign(r.depTo - d) * step; }
  else d += c.dive * ROV_DIVE_MPS * dt;   // m per real second
  const fl = rovFloor();
  d = Math.max(0, Math.min(MAX_ROV_DEPTH, d)); if (fl != null) d = Math.min(d, fl - 0.5);
  if (tetherOut(r, r.lat, r.lon, d) > Math.max(tetherLen(), tetherOut(r))) { d = r.depth; r.depTo = null; }   // taut up or down too
  r.depth = d;
  sim.dirty = true;
});

/** Set-and-go controls. Each cancels auto return and a trip, as a hand on the stick would. */
const rv = () => { const r = sim.s.rov; if (!r || r.job || r.lost) return null; r.auto = false; r.home = false; return r; };
sim.rovSpeed = (delta) => { const r = rv(); if (!r) return null; r.go = null; r.thrSet = Math.max(0, Math.min(1, Math.round(((r.thrSet || 0) + delta) * 4) / 4)); sim.touch(); return r.thrSet; };
sim.rovStop = () => { const r = sim.s.rov; if (!r) return; r.thrSet = 0; r.go = null; r.hdgTo = null; r.depTo = null; r.auto = false; sim.touch(); };
sim.rovYaw = (deg) => { const r = rv(); if (!r) return null; r.go = null; const from = r.hdgTo != null ? r.hdgTo : r.heading; r.hdgTo = (from + deg + 360) % 360; sim.touch(); return r.hdgTo; };
sim.rovDepth = (deg) => { const r = rv(); if (!r) return null; r.floorHold = null; const from = r.depTo != null ? r.depTo : r.depth; r.depTo = Math.max(0, Math.min(MAX_ROV_DEPTH, from + deg)); sim.touch(); return r.depTo; };
// To floor (owner, 2026-12-02: arm's reach): she holds FLOOR_HOLD_M off the bottom and follows it as she moves, until a depth order
/** UP or DOWN released (owner, 2026-12-09): she holds the depth she has reached, carried 1 m further in the direction she was going, like inertia. dir -1 up, 1 down. */
sim.rovHoldDepth = (dir) => { const r = rv(); if (!r) return null; r.floorHold = null; r.depTo = Math.max(0, Math.min(MAX_ROV_DEPTH, r.depth + dir)); sim.touch(); return r.depTo; };
sim.rovToFloor = () => { const r = rv(), fl = rovFloor(); if (!r || fl == null) return null; r.floorHold = FLOOR_HOLD_M; r.depTo = Math.max(0, fl - FLOOR_HOLD_M); sim.touch(); return r.depTo; };
/** Drive to a point and stop there. */
sim.rovGo = (poi) => { const r = rv(); if (!r) return { ok: false, why: 'none' }; const nm = toward(r, poi).nm; r.go = { lat: poi.lat, lon: poi.lon, name: poi.name || 'the mark' }; r.goal = { ...r.go }; if (poi.id != null) sim.s.selContact = 'poi:' + poi.id; r.thrSet = 0; sim.touch(); return { ok: true, nm, minutes: nm / ROV_KT * 60 }; };   // goal: stays her target after she arrives or stops (owner, 2026-12-02: the readout went back to the old pick)
/** Automatic return: she drives back to the ship at her own slow speed and rises to the ship's depth. Then she waits alongside to be taken aboard. */
/** Bring her home now (owner, 2026-12-01: an emergency order to Dr. Patel): any tool job is abandoned, then auto return. */
sim.rovHomeNow = () => { const r = sim.s.rov; if (!r) return { ok: false, why: 'none' }; if (r.lost) return { ok: false, why: 'lost' }; const dropped = !!r.job; r.job = null; const x = sim.rovAuto(); if (x.ok) { r.recoverOnHome = true; r.fastSaid = false; } return { ...x, dropped }; };
sim.rovAuto = () => {
  const r = sim.s.rov; if (!r) return { ok: false, why: 'none' }; if (r.lost) return { ok: false, why: 'lost' };
  if (r.job) return { ok: false, why: 'busy' };
  r.cmd = { thr: 0, turn: 0, dive: 0 }; r.auto = true; r.floorHold = null; r.home = false; r.go = null; r.thrSet = 0; r.hdgTo = null; r.depTo = null;
  sim.touch(); return { ok: true, nm: toward(sim.s, r).nm, hours: toward(sim.s, r).nm / ROV_KT };
};
function autoReturn(r, dt) {
  const s = sim.s, t = toward(r, s);
  const fl = rovFloor(), want = Math.min(s.depth, fl != null ? fl - 0.5 : MAX_ROV_DEPTH);
  if (t.nm > HOME_NM) {
    const nm = Math.min(t.nm, (ROV_KT * dt * TIMESCALE) / 3600), a = (t.brg * Math.PI) / 180;
    const lat = r.lat + (nm * Math.cos(a)) / NM_PER_DEG, lon = r.lon + (nm * Math.sin(a)) / (NM_PER_DEG * Math.cos((r.lat * Math.PI) / 180));
    if (seafloor.ready) { const f = seafloor.depthAt(lat, lon); if (f == null || f < 2) { r.auto = false; sim.emit('rov-blocked', r); return; } }   // shoal or land in the way: she stops and waits for a pilot
    r.heading = t.brg; r.lat = lat; r.lon = lon;
  }
  r.depth += Math.max(-ROV_DIVE_MPS * dt, Math.min(ROV_DIVE_MPS * dt, want - r.depth));
  if (t.nm <= HOME_NM && Math.abs(want - r.depth) < 1) { r.home = true; r.auto = false; sim.emit('rov-home', r); }   // alongside, at the ship's depth
  sim.dirty = true;
}

// Remora's tether wears (damage step 6): 2% an hour out, 8% an hour when taut. Over 50% it takes half its line; at 100% it parts. Aboard, the bay
// mends it at 20% an hour. (Stored on the bay: bay().rovWear, so it is kept while she is aboard.)
sim.hooks.push((dt) => {
  const s = sim.s, b = s.bay || (s.bay = {}), r = s.rov, was = b.rovWear || 0;
  if (r && !r.lost && !s.docked) b.rovWear = Math.min(100, was + (tetherOut(r) >= tetherLen() * 0.9 ? 8 : 2) * dt / 3600);
  else if (!r && was > 0) b.rovWear = Math.max(0, was - 20 * dt / 3600);
  const w = b.rovWear || 0;
  if (was < 50 && w >= 50) sim.emit('rov-wear', { kind: 'degraded', wear: Math.round(w) });
  else if (was >= 50 && w < 50) sim.emit('rov-wear', { kind: 'ok', wear: Math.round(w) });
  if (was > 0 && w <= 0) sim.emit('eng-repaired', { id: 'rov', name: "Remora's tether", partial: null });   // mended in the bay: the supplies charge on completion
  if (r && !r.lost && w >= 100) {   // worn through: the tether parts, as it does when dragged too far
    Object.assign(r, { lost: true, lostAt: s.clock, job: null, go: null, auto: false, home: false, thrSet: 0, hdgTo: null, depTo: null, cmd: { thr: 0, turn: 0, dive: 0 } });
    b.tetherBroken = true; b.override = false;
    sim.emit('rov-snapped', { lat: r.lat, lon: r.lon, nm: toward(s, r).nm, m: Math.round(tetherOut(r)), worn: true }); sim.touch();
  }
});

