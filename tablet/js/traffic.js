// Marine traffic. Cheap by design: no vessel is simulated until the Captain is near it.
//  - The sea is cut into cells of about 20 nm. A cell's vessels come from a seeded random generator (seed + cell), so the same sea
//    appears every time, nothing is stored but the seed, and a ship that sinks is remembered in `world.sunk`.
//  - A vessel sails back and forth along a leg, and its position is a pure function of the game clock (sleeping and time compression cost nothing).
//  - Only vessels inside the active bubble (10 nm, at most 12) are looked at each frame. Collision is tested inside 0.05 nm.
//  - Outside the Area of Operations (no chart) there is no traffic: a vessel is hidden wherever the chart has no data.
//  - Hostile vessels carry a boldness from 0 (runs) to 1 (fights). Inside 6 nm the bold ones close in and the timid ones run.
import { sim, toward, ACTIVE_GAIN, auraDepthFor, seaState, timeBase } from './sim.js';
import { loadOcean } from './ocean.js';
import { daylight } from './daylight.js';
import { recordOf } from './contactRecord.js';
import { loadSound } from './sound.js';
import { seafloor } from './seafloor.js';
import { gameState } from './persist.js';
import { say } from './notify.js';
/** Ships have no frequency of their own (owner, 2026-12-19, B-070): they talk on the common VHF channels (16, 13, 6, 67) and are hailed by name. */
const COMMON_MHZ = [156.8, 156.65, 156.3, 156.375];
/** Land between a listener and a contact (owner, 2026-12-09): the coast blocks sound, sight and AIS. A ship at a pier sits on the coastline, so a crossing within 0.3 nm of either end does not count. */
const landBetween = (a, b) => seafloor.ready && seafloor.crossesCoast(a, b, 0.3) && seafloor.crossesCoast(b, a, 0.3);

const NM = 60, LON_K = 0.82;   // nm per degree of latitude; a fixed squash so cells are roughly square in the mid-latitudes
/** Gates other modules set: is the VHF mast up high enough to hear AIS? */
export const gates = { ais: () => true };
export const traffic = { level: null, ocean: null, shipBearingAt: null, phrases: null, ghosts: [], storedOf: null, tmaOf: null, trackOf: null, anchorOf: null, lure: null, mask: null, npcMask: null, disabled: new Map(), health: new Map(), cfg: null, cells: new Map(), cand: [], scripted: [], lesson: [], escorts: [], ordnance: [], candKey: '', active: [], sunk: new Set(), known: new Map(), recent: new Map(), rand: null, ready: false, stats: { active: 0, cells: 0, ms: 0 }, lastClock: null };
const mulberry = (a) => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const mix = (seed, x, y) => (Math.imul(seed ^ 0x9E3779B1, 0x85EBCA6B) ^ Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) | 0;
const pick = (rng, a) => a[Math.floor(rng() * a.length)];
const between = (rng, [lo, hi]) => lo + rng() * (hi - lo);
const flat = (a, b) => { const dy = (b.lat - a.lat) * NM, dx = (b.lon - a.lon) * NM * LON_K; return Math.hypot(dx, dy); };
const toLat = (nm) => nm / NM, toLon = (nm) => nm / (NM * LON_K);
// Sensing and movement near the ship use the same flat-earth scale as the chart and the log (cos of the ship's latitude), so bearings and fixes line up on the map. Cell building keeps the fixed scale so the sea does not depend on where you are.
let SK = LON_K;
const dist = (a, b) => { const dy = (b.lat - a.lat) * NM, dx = (b.lon - a.lon) * NM * SK; return Math.hypot(dx, dy); };
const toLonS = (nm) => nm / (NM * SK);
const seedOf = () => { let s = gameState.getProperty('world.seed'); if (s == null) { s = Math.floor(Math.random() * 2147483647); gameState.updateProperty('world.seed', s); } return s | 0; };

export async function load() {
  traffic.cfg = await (await fetch(new URL('../../data/world/traffic.json', import.meta.url))).json();
  { const saved = gameState.getProperty('settings.detection'), k = resolveDetection(gameState.getProperty('world.seed') != null, saved); detKey = k; if (saved !== k) gameState.updateProperty('settings.detection', k); }   // before the world seed is made
  await loadSound();
  try { traffic.ocean = await loadOcean(seedOf()); } catch (e) { traffic.ocean = null; }   // the sea's layer, weather and noise (mapping's ocean.js); without it the old stand-ins
  try { traffic.phrases = await (await fetch(new URL('../../data/gen/phrases.json', import.meta.url))).json(); } catch (e) { traffic.phrases = null; }   // story's pools (natureNotes)
  traffic.sunk = new Set(gameState.getProperty('world.sunk') || []);
  traffic.disabled = new Map(Object.entries(gameState.getProperty('world.disabled') || {}));   // ships put out of action (defense.js): they stay where they are, silent
  traffic.health = new Map(Object.entries(gameState.getProperty('world.health') || {}));
  // ships on file (identified at least once): id -> { t: last heard, lat, lon, i: 1 identified track, 0..1 probable, 0 none }. Old saves held a plain list of ids.
  const kn = gameState.getProperty('world.known');
  traffic.known = new Map(Array.isArray(kn) ? kn.map((id) => [id, { t: -1e12, lat: 0, lon: 0, i: 0 }]) : Object.entries(kn || {}));
  for (const w of gameState.getProperty('world.wrecks') || []) if (!sim.s.pois.some((p) => p.name === w.name)) sim.s.pois.push({ id: sim.s.pois.length, type: 'wreck', text: w.text, name: w.name, lat: w.lat, lon: w.lon, sunkId: w.id });
  traffic.cells.clear(); nameUse.clear(); traffic.ferries = null; traffic.candKey = ''; traffic.ready = true;
}

// ---- one cell's vessels ----
function zoneOf(c, lat, lon) {
  const d = seafloor.depthAt(lat, lon), here = { lat, lon };
  let lane = 0;
  for (const L of c.lanes) for (let i = 0; i + 1 < L.pts.length; i++) {
    const a = { lat: L.pts[i][0], lon: L.pts[i][1] }, b = { lat: L.pts[i + 1][0], lon: L.pts[i + 1][1] };
    const ab = { x: (b.lon - a.lon) * LON_K, y: b.lat - a.lat }, ap = { x: (lon - a.lon) * LON_K, y: lat - a.lat };
    const t = Math.max(0, Math.min(1, (ap.x * ab.x + ap.y * ab.y) / (ab.x * ab.x + ab.y * ab.y || 1)));
    const dn = Math.hypot(ap.x - ab.x * t, ap.y - ab.y * t) * NM; lane = Math.max(lane, 1 - dn / c.density.lane_width_nm);
  }
  let port = 0; for (const p of sim.s.pois) if (p.type === 'dock' && (p.kind === 'port' || p.kind === 'base')) port = Math.max(port, 1 - flat(here, p) / c.density.port_radius_nm);
  return { shelf: d != null && d < 200, lane: Math.max(0, lane), port: Math.max(0, port) };
}
const dockDepth = (p) => (p.kind === 'port' || p.kind === 'base' ? 0 : Math.max(0, Math.min(200, (seafloor.depthAt(p.lat, p.lon) || 0) - 25)));   // a port: at the surface; an undersea dock: a little above the floor
/** The colony ferries (owner, 2026-12-03): one submarine on each route from a colony or mine to one of its nearest docks (a port, a base or another colony). Fixed by the seed and the places, so they are made once and not per cell. */
function buildFerries() {
  const c = traffic.cfg, k = c.kinds.ferry, out = []; if (!k || !seafloor.ready) return out;
  const rng = mulberry(mix(seedOf(), 77, 7)), docks = sim.s.pois.filter((p) => p.type === 'dock');
  for (const site of docks.filter((p) => p.kind === 'colony' || p.kind === 'mine')) {
    const near = docks.filter((q) => q !== site).map((q) => ({ q, d: flat(site, q) })).filter((o) => o.d >= 4 && o.d <= c.ferry_max_nm).sort((a, b) => a.d - b.d).slice(0, c.ferry_routes_per_site || 2);
    for (const { q, d } of near) {
      const id = `ferry:${site.name}>${q.name}`; if (out.some((f) => f.id === `ferry:${q.name}>${site.name}`)) continue;
      const A = { lat: site.lat, lon: site.lon }, B = { lat: q.lat, lon: q.lon }, lo = k.depth[0], cap = Math.min(k.depth[1], k.max_depth);
      let ok = true, floorMin = 1e9;
      for (let n = 0; n <= 24 && ok; n++) { const dd = seafloor.depthAt(A.lat + ((B.lat - A.lat) * n) / 24, A.lon + ((B.lon - A.lon) * n) / 24); if (dd == null || dd < 6) ok = false; else if (n >= 2 && n <= 22) { floorMin = Math.min(floorMin, dd); if (dd < lo + 25) ok = false; } }   // water all the way, deep enough along the middle
      if (!ok) continue;
      const fac = (sim.world.factions || {})[site.faction] || (sim.world.factions || {})[k.faction] || {}, hi = Math.max(lo, Math.min(cap, floorMin - 25)), kt = between(rng, k.kt);
      const v = { id, kind: 'ferry', depth: 0, quiet: k.quiet, sub: true, lo, hi, cap, dive: k.dive_mps, turn: k.turn, route: true, cruise: Math.round(lo + (hi - lo) * (0.6 + 0.4 * rng())), dA: dockDepth(site), dB: dockDepth(q), faction: site.faction || k.faction, factionName: fac.name || k.faction, stance: fac.stance || 'neutral', label: k.label, mass: !!k.mass, size: k.size, kt, A, B, L: Math.max(0.5, d), phase: rng() * 2, boldness: 0,
        ais: false, bias: (rng() - 0.5) * c.sensing.bearing_noise_deg * 2, name: uniqueName(pick(rng, k.names), id), mhz: COMMON_MHZ[Math.floor(rng() * COMMON_MHZ.length)], reply: Math.floor(rng() * 1000), ident: false, alerted: false, dyn: null, hitAt: -1e9 };
      v.depth = Math.round(subDepth(v, 0)); out.push(v);
    }
  }
  return out;
}
/** The DSV Meridian (owner, 2026-12-04): the colony's own deep submergence vessel, a named contact on a fixed survey line near her comms station
 *  (commsContacts.json, follow: 'dsv:meridian'). She runs the line back and forth at survey speed, deep, so the LPI contact moves with her. */
export const MERIDIAN_ID = 'dsv:meridian';   // her line is centred near Meridian Habitat (the colony on the chart; the old comms position was off the chart)
function buildMeridian() {
  const c = traffic.cfg, k = c.kinds.dsv; if (!k || !seafloor.ready) return [];
  const fac = (sim.world.factions || {})[k.faction] || {}, lo = k.depth[0], minD = lo + 25, home = sim.s.pois.find((q) => q.name === 'Meridian Habitat') || sim.s.pois.find((q) => q.faction === 'meridian'); if (!home) return [];
  for (let r = 0; r <= 16; r += 1.5) for (let a = 0; a < (r ? 360 : 1); a += 45) {   // the line's centre: home first, then rings out until it is over deep water all along
    const org = { lat: home.lat + toLat(Math.cos((a * Math.PI) / 180) * r), lon: home.lon + toLon(Math.sin((a * Math.PI) / 180) * r) }, half = 4;
    const A = { lat: org.lat, lon: org.lon - toLon(half) }, B = { lat: org.lat, lon: org.lon + toLon(half) };
    let ok = true, floorMin = 1e9; for (let q = 0; q <= 64 && ok; q++) { const dd = seafloor.depthAt(A.lat, A.lon + ((B.lon - A.lon) * q) / 64); ok = dd != null && dd >= minD; if (dd != null) floorMin = Math.min(floorMin, dd); }
    if (!ok) continue;
    const hi = Math.max(lo, Math.min(k.depth[1], k.max_depth || 1e9, floorMin - 25)), v = { id: MERIDIAN_ID, kind: 'dsv', depth: 0, quiet: k.quiet || 1, sub: true, lo, hi, cap: hi, dive: k.dive_mps || 1, turn: k.turn || 0, route: false, cruise: 0, dA: 0, dB: 0, faction: k.faction, factionName: fac.name || k.faction, stance: fac.stance || 'friendly', label: k.label, mass: !!k.mass, size: k.size,
      kt: 3.5, A, B, L: 2 * half, phase: 0, boldness: 0, ais: false, bias: 0.4, name: 'DSV Meridian', mhz: 12.5, reply: 0, ident: false, alerted: false, dyn: null, hitAt: -1e9 };
    v.depth = Math.round(subDepth(v, 0)); return [v];
  }
  return [];
}
/** Every vessel that can be a contact: the cells' vessels, the ferries, mission vessels and escorts. */
export const allVessels = () => traffic.cand.concat(traffic.ferries || [], traffic.scripted || [], traffic.lesson || [], traffic.escorts || [], traffic.ordnance || []);
// Names are unique (owner B-013, 2026-12-12): the name pools are short and two kinds share a prefix, so the same name came up twice. Every vessel (and every AIS spoof) claims its name here; a taken name gets a numeral
// (II, III, ...) chosen from the vessel's own hash first, then the next free one. The same vessel gets the same name again when its cell is rebuilt. A duplicate is now only ever a flagged spoof's declared name, never the generator's.
export const nameUse = new Map();
const roman = (n) => { const t = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]; let o = ''; for (const [v, r] of t) while (n >= v) { o += r; n -= v; } return o; };
/** A designation that is never shared (owner B-075): the class name and a number from the vessel's own hash ("Unmarked trawler 417", "Whale 212"). */
export const designation = (base, id) => uniqueName(`${base} ${100 + Math.floor(seededU(id, 'des', 0) * 900)}`, id, ':des');
export function uniqueName(base, id, tag = '') {
  const key = (n) => n.toLowerCase(), owner = (n) => nameUse.get(key(n));
  if (!owner(base) || owner(base) === id + tag) { nameUse.set(key(base), id + tag); return base; }
  const start = 2 + Math.floor(seededU(id, 'nm' + tag, 0) * 30);
  for (let i = 0; i < 400; i++) { const n = `${base} ${roman(2 + ((start - 2 + i) % 398))}`; if (!owner(n) || owner(n) === id + tag) { nameUse.set(key(n), id + tag); return n; } }
  return base;
}
function buildCell(cx, cy) {
  const c = traffic.cfg, rng = mulberry(mix(seedOf(), cx, cy)), cellDegLat = c.cell_nm / NM, cellDegLon = toLon(c.cell_nm);
  const lat0 = cy * cellDegLat, lon0 = cx * cellDegLon, out = [], mid = { lat: lat0 + cellDegLat / 2, lon: lon0 + cellDegLon / 2 };
  if (!seafloor.ready || !seafloor.inside(mid.lat, mid.lon)) return out;   // off the chart: no traffic
  const z = zoneOf(c, mid.lat, mid.lon), dn = c.density;
  const dens = dn.open + (z.shelf ? dn.shelf : 0) + z.lane * dn.lane + z.port * dn.port;
  const n = Math.min(dn.per_cell_max, Math.floor(dens + rng()));
  const sites = sim.s.pois.filter((p) => p.kind && c.site_weights[p.kind] && flat(mid, p) < 35);
  const haven = sim.s.pois.find((p) => p.type === 'hideout'), dh = haven ? flat(mid, haven) : 1e9;
  const make = (i, kind, o = {}) => {
    const k = c.kinds[kind], fac = (sim.world.factions || {})[k.faction] || {}, group = (k.faction === 'miners' || k.site) && o.site && o.site.faction ? o.site.faction : k.faction, f2 = (sim.world.factions || {})[group] || fac;
    const fish = kind === 'trawler' && z.shelf && rng() < 0.5;
    const kt = fish ? between(rng, [2, 3.5]) : between(rng, k.kt), leg0 = fish ? between(rng, [2, 6]) : between(rng, k.leg);
    // the whole leg must be over water deep enough for the ship: try other spots and headings (same seed, same answer), then shorter legs
    const sub = !!k.depth, lo = sub ? k.depth[0] : 0, cap = sub ? Math.min(k.depth[1], k.max_depth || 1e9) : 0, minD = sub ? lo + 25 : Math.max(6, c.draft_m[k.size] * 1.5 + 3);   // a submarine: its depth, and 25 m of water under it   // harbours are shallow on the chart: small craft need 6 m, big ships more
    let org, hdg, leg = leg0, A, B, ok = false, floorMin = 1e9;
    for (let tries = 0; tries < 40 && !ok; tries++) {
      org = o.at && tries < 8 ? o.at : { lat: lat0 + rng() * cellDegLat, lon: lon0 + rng() * cellDegLon }; hdg = rng() * Math.PI * 2; leg = tries < 8 ? leg0 : Math.max(0.6, leg0 * (tries < 24 ? 0.5 : 0.25));
      const half = leg / 2; A = { lat: org.lat - toLat(Math.cos(hdg) * half), lon: org.lon - toLon(Math.sin(hdg) * half) }; B = { lat: org.lat + toLat(Math.cos(hdg) * half), lon: org.lon + toLon(Math.sin(hdg) * half) };
      ok = true; floorMin = 1e9; for (let q = 0; q <= 60 && ok; q++) { const dd = seafloor.depthAt(A.lat + ((B.lat - A.lat) * q) / 60, A.lon + ((B.lon - A.lon) * q) / 60); ok = dd != null && dd >= minD; if (dd != null) floorMin = Math.min(floorMin, dd); }
    }
    if (!ok) return null;   // no water for this ship here
    const hi = sub ? Math.max(lo, Math.min(cap, floorMin - 25)) : 0;
    const hostile = f2.stance === 'hostile', unreg = kind === 'raider' || kind === 'poacher' || !!k.unreg;
    const vs = { id: `${cx}:${cy}:${i}`, kind, depth: 0, quiet: k.quiet || 1, sub, lo, hi, cap, dive: k.dive_mps || 1, turn: k.turn || 0, route: false, cruise: 0, dA: 0, dB: 0, faction: group, factionName: f2.name || group, stance: f2.stance || 'neutral', label: k.label, mass: !!k.mass, size: k.size, kt, A, B, L: Math.max(0.5, leg), phase: rng() * 2, boldness: hostile && f2.boldness ? between(rng, f2.boldness) : 0,
      ais: k.ais !== false, bias: (rng() - 0.5) * c.sensing.bearing_noise_deg * 2, name: kind === 'poacher' ? designation('Unmarked trawler', `${cx}:${cy}:${i}`) : uniqueName(unreg ? pick(rng, k.names) : (k.pre + ' ' + pick(rng, k.names)).trim(), `${cx}:${cy}:${i}`), mhz: COMMON_MHZ[Math.floor(rng() * COMMON_MHZ.length)], reply: Math.floor(rng() * 1000), ident: false, alerted: false, dyn: null, hitAt: -1e9 };
    { const sp = c.ais_spoof;   // owner backlog T-10: some dark vessels broadcast the AIS of an honest merchant or trawler (decided by a hash, so the generator's draws and the world do not change)
      if (sp && sp.kinds.includes(kind) && seededU(vs.id, 'spoof', 0) < sp.share) { const as = sp.as[Math.floor(seededU(vs.id, 'spoofas', 0) * sp.as.length)], ak = c.kinds[as.kind], nm = ak.names[Math.floor(seededU(vs.id, 'spoofname', 0) * ak.names.length)];
        vs.ais = true; vs.aisFake = { kind: as.kind, name: uniqueName((ak.pre + ' ' + nm).trim(), vs.id, ':spoof'), label: ak.label, size: ak.size, stance: 'neutral', factionName: as.factionName, sub: false, depth: 0 }; } }
    vs.depth = Math.round(subDepth(vs, 0)); return vs;
  };
  for (let i = 0; i < n; i++) {
    const w = {};
    for (const [k, v] of Object.entries(c.zone_weights.open)) w[k] = (w[k] || 0) + v;
    if (z.shelf) for (const [k, v] of Object.entries(c.zone_weights.shelf)) w[k] = (w[k] || 0) + v;
    for (const [k, v] of Object.entries(c.zone_weights.lane)) w[k] = (w[k] || 0) + v * z.lane * 2;
    for (const [k, v] of Object.entries(c.zone_weights.port)) w[k] = (w[k] || 0) + v * z.port;
    let site = null; if (sites.length && rng() < 0.7) { site = pick(rng, sites); for (const [k, v] of Object.entries(c.site_weights[site.kind])) w[k] = (w[k] || 0) + v * 4; }
    let kind;
    if (dh < c.pirate_haven_radius_nm && rng() < c.pirate_share * (1 - dh / c.pirate_haven_radius_nm)) kind = 'raider';
    else { let tot = 0; for (const v of Object.values(w)) tot += v; let r = rng() * tot; for (const [k, v] of Object.entries(w)) { r -= v; if (r <= 0) { kind = k; break; } } kind = kind || 'cargo'; }
    if (kind === 'raider' && rng() < (c.sub_share || {}).raider) kind = 'smuggler';
    if ((c.kinds[kind].site || kind === 'tender' || kind === 'rig') && !site) kind = 'trawler';
    const sp = site ? { lat: site.lat + toLat((rng() - 0.5) * 12), lon: site.lon + toLon((rng() - 0.5) * 12) } : null;
    const vsl = make(i, kind, c.kinds[kind].site || kind === 'tender' || kind === 'rig' ? { at: sp, site } : {});
    if (vsl) out.push(vsl);
  }
  // poachers work inside the protected zones: made in the cell that holds the zone's centre
  for (const p of sim.s.pois) if (p.type === 'sanctuary' && p.lat >= lat0 && p.lat < lat0 + cellDegLat && p.lon >= lon0 && p.lon < lon0 + cellDegLon) {
    const m = 1 + Math.floor(rng() * 3);
    for (let j = 0; j < m; j++) { const a = rng() * 6.283, r = Math.sqrt(rng()) * (p.radius || 10) * 0.8; const pv = make(10 + j, rng() < (c.sub_share || {}).poacher ? 'dredger' : 'poacher', { at: { lat: p.lat + toLat(Math.cos(a) * r), lon: p.lon + toLon(Math.sin(a) * r) } }); if (pv) out.push(pv); }
  }
  return out;
}
const cellOf = (lat, lon) => [Math.floor(lon / toLon(traffic.cfg.cell_nm)), Math.floor(lat / (traffic.cfg.cell_nm / NM))];
/** Things that sound like a ship and are not (owner backlog T-09): a whale, a rain squall, ice, noise from the seabed. At most one a cell, by a hash of the world seed (the generator's draws and the world are unchanged). */
function falseContacts(cx, cy) {
  const fc = traffic.cfg.false_contacts, id = `f:${cx}:${cy}`; if (!fc || seededU(id, 'n', 0) >= fc.per_cell || !seafloor.ready) return [];
  const names = Object.keys(fc.kinds), kind = names[Math.floor(seededU(id, 'kind', 0) * names.length)], k = fc.kinds[kind], c = traffic.cfg;
  const cdLat = c.cell_nm / NM, cdLon = toLon(c.cell_nm), lat = cy * cdLat + seededU(id, 'lat', 0) * cdLat, lon = cx * cdLon + seededU(id, 'lon', 0) * cdLon, wd = seafloor.depthAt(lat, lon);
  if (wd == null || wd < 20 || !seafloor.inside(lat, lon)) return [];
  const kt = k.kt[0] + seededU(id, 'kt', 0) * (k.kt[1] - k.kt[0]), A = { lat, lon }, B = { lat: lat + toLat(0.4 * Math.cos(seededU(id, 'h', 0) * 6.28)), lon: lon + toLon(0.4 * Math.sin(seededU(id, 'h', 0) * 6.28)) };
  return [{ id, kind, nature: kind, falseContact: true, depth: Math.min(k.depth, Math.max(0, wd - 10)), quiet: k.quiet, sub: false, lo: 0, hi: 0, cap: 0, dive: 1, turn: 0, route: false, cruise: 0, dA: 0, dB: 0, faction: 'nature', factionName: 'Natural sound', stance: 'neutral', label: k.label, mass: !!k.mass, size: k.size, kt, A, B, L: 0.4, phase: seededU(id, 'ph', 0) * 2, boldness: 0, ais: false, bias: (seededU(id, 'bias', 0) - 0.5) * c.sensing.bearing_noise_deg * 2, name: designation(k.label, id), mhz: 0, reply: 0, ident: false, alerted: true, dyn: null, hitAt: -1e9 }];
}
function cellVessels(cx, cy) {
  if (!seafloor.ready) { traffic.candKey = ''; return []; }   // the chart is still loading: build nothing and remember nothing
  const key = cx + ',' + cy; let v = traffic.cells.get(key);
  if (!v) { v = buildCell(cx, cy).concat(falseContacts(cx, cy)); traffic.cells.set(key, v); }
  return v;
}

/** A submarine's depth at game time t (m): a ferry dives from its dock down to its cruise depth and comes up to the next one; any other submarine slowly rises and sinks within its band. Limited by its dive rate. */
export function subDepth(v, t) {
  if (!v.sub) return v.depth || 0;
  let d;
  if (v.route) { const u = (((t / 3600) * v.kt) / v.L + v.phase) % 2, s = u <= 1 ? u : 2 - u, r = (v.dive * 3600) / v.kt; d = Math.min(v.cruise, v.dA + r * s * v.L, v.dB + r * (1 - s) * v.L); }
  else { const a = (v.hi - v.lo) / 2, per = Math.max(180, (a * 6.2832) / v.dive); d = v.lo + a + a * Math.sin((6.2832 * t) / per + v.phase * 3); }
  return Math.max(0, d);
}
/** How well a vessel turns (0 to 1): its turn rate falls as it goes faster. Used for a reacting submarine's turns and its hit chance. */
export const turnRate = (v) => (v.turn || 2) * Math.max(0.25, 1 - v.kt / 20);
export const maneuver = (v) => Math.min(1, turnRate(v) / 8);
/** Her speed over the ground: a ship put out of action lies dead in the water (B-035). */
export const sogKt = (v) => (traffic.disabled.has(v.id) ? 0 : v.dyn && v.vNow != null ? v.vNow : v.kt);
/** Where a vessel is at game time t. */
export function posAt(v, t) {
  const dd = traffic.disabled.get(v.id); if (dd) return { lat: dd.lat, lon: dd.lon, hdg: dd.hdg };
  if (v.dyn) return v.dyn;
  const u = (((t / 3600) * v.kt) / v.L + v.phase) % 2, s = u <= 1 ? u : 2 - u;
  return { lat: v.A.lat + (v.B.lat - v.A.lat) * s, lon: v.A.lon + (v.B.lon - v.A.lon) * s, hdg: ((Math.atan2((v.B.lon - v.A.lon) * SK, v.B.lat - v.A.lat) * 180 / Math.PI + (u <= 1 ? 0 : 180)) + 360) % 360 };
}

/** A fix from bearings: two ears (each { from, brg }) at different places whose lines cross at a good angle. The best pair wins. Null when there is none. */
export function triangulate(ears) {
  const sn = traffic.cfg.sensing; let fix = null;
  for (let i = 0; i < ears.length; i++) for (let j = i + 1; j < ears.length; j++) {
    const A = ears[i], B = ears[j], a1 = (A.brg * Math.PI) / 180, a2 = (B.brg * Math.PI) / 180, sinD = Math.sin(a1 - a2);
    if (Math.abs(sinD) < Math.sin((sn.min_cross_deg * Math.PI) / 180)) continue;
    const bx = (B.from.lon - A.from.lon) * NM * SK, by = (B.from.lat - A.from.lat) * NM;   // from A to B
    const t1 = (bx * Math.cos(a2) - by * Math.sin(a2)) / sinD, t2 = (bx * Math.cos(a1) - by * Math.sin(a1)) / sinD;
    if (t1 <= 0 || t2 <= 0) continue;
    const err = Math.max(0.05, (Math.max(t1, t2) * 0.035 * (((A.nf || 1) + (B.nf || 1)) / 2)) / Math.abs(sinD));   // weaker lines are less certain (T-04)
    if (!fix || err < fix.err) fix = { lat: A.from.lat + (t1 * Math.cos(a1)) / NM, lon: A.from.lon + (t1 * Math.sin(a1)) / (NM * SK), err };
  }
  return fix;
}
/** Sensitivity multiplier of one listener (the ship, or an AURA by number) for a contact on true bearing brg: 2 once its full sweep's beam has passed
 *  that bearing (the sweep turns from 000 at 10 degrees a second), and 2 more while a scan is on the contact. */
export function snrGain(src, scanUntil = 0, brg = null) {
  // (the full sweep is a mapping sweep now, owner 2026-11-27: it no longer helps hearing; active sonar does, in step())
  return scanUntil > sim.s.clock ? 2 : 1;
}
/** How far the ship's passive sonar hears a vessel of loudness 1: sonar powered 12 nm, off 1 nm. (Active sonar doubles it once its first ripple has passed: step().) */
export const sonarNm = (s) => (s.sonar ? traffic.cfg.sensing.sonar_nm : 1) * sim.commFactor();   // relay C: half when degraded, none when failed (owner, 2026-12-13)

// ---- eyes, cameras and the radio horizon (owner, 2026-12-10) ----
/** How well light lets us see, 0.25 (night: nav lights only) to 1 (midday). */
export const lightFactor = (now) => { const f = traffic.cfg.sensing.night_floor; return f + (1 - f) * daylight(now); };
const optHorizonNm = (h) => 2.07 * Math.sqrt(Math.max(0, h));   // eye height in metres to the horizon in nm
const radioHorizonNm = (h) => 2.2 * Math.sqrt(Math.max(0, h));
/** Height of the Aqua Nova's eyes above the water, m: the raised mast, or the hull at the surface; nothing once both are under. */
export function eyeHeightM(s = sim.s) { const sn = traffic.cfg.sensing, mast = s.ants && s.ants.mast ? s.ants.mast.ext : 0; return Math.max(sn.hull_eye_m - s.depth, mast - s.depth, 0); }
/** How far the ship's eyes see a vessel of this size: clear-day range by size, times the light, and never beyond the horizon of her eyes plus the target's height. */
export function eyeNm(size, now = sim.s.clock) { const sn = traffic.cfg.sensing, h = eyeHeightM(); return h <= 0 ? 0 : Math.min(sn.visual_nm[size] * lightFactor(now), optHorizonNm(h) + optHorizonNm(sn.target_h_m[size])); }
/** How far the VHF mast hears AIS (and VHF emitters): line of sight from the mast to a ship's antenna. */
export function vhfNm(s = sim.s) { const sn = traffic.cfg.sensing, h = s.ants && s.ants.mast ? s.ants.mast.ext - s.depth : 0; return radioHorizonNm(Math.max(0.5, h)) + radioHorizonNm(sn.ais_antenna_m); }
/** An AURA at the surface (surfaced to call in): its depth is 2 m or less. Only then do its AIS and ESM work (owner, 2026-12-10: no mast). */
export const auraAtSurface = (w) => auraDepthFor(w) <= 2;
/** How far an AURA hears AIS and VHF carriers at the surface (nm): small. Its whip is `aura_antenna_m` high, lowered by the sea (the waves hide it), and it hears a ship's antenna (`ais_antenna_m`) only a fraction (`aura_radio_k`) as far as a mast would. */
export function auraRadioNm(w) {
  const sn = traffic.cfg.sensing, e = envInfo('ship'), sea = e && e.douglas != null ? Math.min(1, e.douglas / 6) : seaState(sim.s.clock), h = sn.aura_antenna_m * Math.max(0.2, 1 - 0.8 * sea);
  return auraAtSurface(w) ? Math.min(traffic.cfg.ais_nm, sn.aura_radio_k * (radioHorizonNm(h) + radioHorizonNm(sn.ais_antenna_m))) : 0;
}
/** How far an AURA's camera sees a vessel (nm). Surfaced it sits low in the water and is not made for it: the clear-day range by size less aura_surface_cut_nm (not below aura_cam_min_nm), times the light.
 *  Underwater it is the water's visibility (lamps, plus the light that reaches its depth), measured in 3D: its depth against the vessel's. */
export function camNm(w, v, now = sim.s.clock) {
  const sn = traffic.cfg.sensing, sz = v.size, depth = auraDepthFor(w);
  if (w.surfaced) return Math.max(sn.aura_cam_min_nm, sn.aura_cam_air_nm[sz] - sn.aura_surface_cut_nm) * lightFactor(now);
  const amb = daylight(now) * Math.exp(-depth / 60), visM = (sn.aura_cam_water_m + sn.aura_cam_water_day_m * amb) * sn.aura_cam_size[sz];
  const tz = (v.depth || 0) > 1 ? v.depth : traffic.cfg.draft_m[sz] / 2, dz = Math.abs(depth - tz);
  return dz >= visM ? 0 : Math.sqrt(visM * visM - dz * dz) / 1852;
}
/** Does this AURA's camera see this vessel at p now? Range, light, depth, and no land in between. */
export const camSees = (w, v, p, now = sim.s.clock) => dist(w, p) <= camNm(w, v, now) && !landBetween(w, p);
sim.trailDepth = (id) => { const v = allVessels().find((x) => String(x.id) === String(id)); return v ? ((v.depth || 0) > 1 ? v.depth : Math.max(2, traffic.cfg.draft_m[v.size] / 2)) : null; };   // the depth an AURA trailing this vessel takes
/** The bottom of the mixed layer at a place now (m), or null without the ocean data (sim.js puts one AURA on the other side of it from the ship). */
sim.layerAt = (lat, lon) => { const o = traffic.ocean; if (!o) return null; const fl = seafloor.ready ? seafloor.depthAt(lat, lon) : null; return o.layer(lat, lon, timeBase.epoch + sim.s.clock * 1000, fl).depth; };
sim.camStandoff = (w, id) => { const v = allVessels().find((x) => String(x.id) === String(id)); return v ? Math.max(0.005, Math.min(1, 0.7 * camNm(w, v))) : 1; };   // how close an AURA must close to identify (sim.js trail)

// ---- the detection level (owner, 2026-12-10): the game is set 50 years on, so sonar is better by default ----
// Standard: elevated detection (`range` x the ship's and the AURAs' ranges, half the layer loss, half the noise effect, hostiles hear us at 70 percent of the range). Expert: the harsh sea as built (all 1).
// The multipliers are in `detection_levels` in traffic.json. Saved as settings.detection; a save that already has a world and no setting keeps what it had (Expert); a new game is Standard.
let detKey = 'standard';
export const detectionLevels = () => traffic.cfg.detection_levels;
export const getDetection = () => traffic.level || detKey;   // traffic.level: a test's override (not saved)
export function setDetection(k) { if (!traffic.cfg.detection_levels[k]) return false; detKey = k; gameState.updateProperty('settings.detection', k); envCache.clear(); sim.touch(); return true; }
const dk = () => traffic.cfg.detection_levels[getDetection()];
export function resolveDetection(hasWorld, saved) { return saved === 'standard' || saved === 'expert' ? saved : hasWorld ? 'expert' : 'standard'; }

// ---- the sea's effect on hearing (owner backlog T-06; mapping's ocean.js) ----
// The layer: a source and a listener on opposite sides of the bottom of the mixed layer hear less (the crossing loss, 6 to 20 dB: x 10^(-loss/30) on the range, the same scale as the signal-to-noise).
// The ambient noise (wind, rain, shipping, at env_freq_hz): louder than env_ref_noise_db shortens the range, quieter lengthens it (within env_noise_min and env_noise_max).
// Computed once a time slot for each listener. Without the ocean data the factor is 1.
const envCache = new Map();
function envOf(L, now) {
  const o = traffic.ocean, sn = traffic.cfg.sensing, slot = Math.floor(now / (sn.check_s > 0 ? sn.check_s : 5)), key = String(L.id); let e = envCache.get(key);   // (a time slot of 5 s even when a test sets check_s to 0)
  if (e && e.slot === slot) return e;
  e = { slot, noiseF: 1, layerDepth: null, lossDb: 0, noiseDb: null, rain: 0, douglas: null, ship: 0 };
  if (o) {
    const t = timeBase.epoch + now * 1000, fl = seafloor.ready ? seafloor.depthAt(L.lat, L.lon) : null, ly = o.layer(L.lat, L.lon, t, fl), se = o.seaState(L.lat, L.lon, t), nd = o.noiseDb(L.lat, L.lon, t, sn.env_freq_hz, fl);
    Object.assign(e, { layerDepth: ly.depth, lossDb: ly.lossDb, noiseDb: nd, rain: se.rainMmH, douglas: se.douglas, ship: o.shipping(L.lat, L.lon, fl) });
    e.noiseF = clamp01x(10 ** (-(nd - sn.env_ref_noise_db) / 30), sn.env_noise_min, sn.env_noise_max);
  }
  envCache.set(key, e); return e;
}
const clamp01x = (x, a, b) => Math.max(a, Math.min(b, x));
const srcDepthOf = (v) => ((v.depth || 0) > 1 ? v.depth : 5);   // a surface ship's screw is a few metres down
/** The environment of a listener now (the last one worked out): { layerDepth, lossDb, noiseDb, rain, douglas, ship, noiseF } or null. */
export const envInfo = (id) => envCache.get(String(id)) || null;
/** The factor on a listener's range for a source at depth srcM, listener at lisM. */
const envFactor = (e, srcM, lisM) => {
  const k = dk(), sn = traffic.cfg.sensing; let f = k.range;
  if (e.noiseDb != null) f *= clamp01x(10 ** (-k.noise_k * (e.noiseDb - sn.env_ref_noise_db) / 30), sn.env_noise_min, sn.env_noise_max);
  if (e.layerDepth != null && (srcM < e.layerDepth) !== (lisM < e.layerDepth)) f *= 10 ** (-(e.lossDb * k.layer_k) / 30);
  return f;
};
/** The loss across the layer at this level, dB. */
export const layerLossDb = (e) => (e ? e.lossDb * dk().layer_k : 0);
/** True when the source and the listener are on opposite sides of the layer. */
export const acrossLayer = (e, srcM, lisM) => !!e && e.layerDepth != null && (srcM < e.layerDepth) !== (lisM < e.layerDepth);

// ---- detection chance and tracks (docs/CONTACT_TRACKING.md) ----
/** Own flow noise: 1 up to flow_quiet_kt, falling in a straight line to flow_min at flow_top_kt (super cruise). */
export function flowFactor(kt) { const sn = traffic.cfg.sensing; return 1 - (1 - sn.flow_min) * Math.max(0, Math.min(1, (kt - sn.flow_quiet_kt) / (sn.flow_top_kt - sn.flow_quiet_kt))); }
/** Chance that a listener hears a ship at distance d when its 50% range is r50. */
export function detectP(d, r50) { const sn = traffic.cfg.sensing; return r50 <= 0 || d >= sn.cutoff_ratio * r50 ? 0 : 1 / (1 + (d / r50) ** sn.detect_exp); }
/** One listener on one ship: a check every check_s; heard until drop_misses checks in a row miss (beyond the cut-off: dropped at once). */
/** Story's pool of lines for a natural sound (`natureNotes` in data/gen/phrases.json, keyed by kind: whale, rain squall, ice, seabed): a string or a list (one is picked by a hash of the contact); nothing if the pool is empty. */
const NATURE_KEY = { whale: 'whale', squall: 'rain squall', ice: 'ice', seabed: 'seabed' };
function natureNote(v) {
  const n = traffic.phrases && traffic.phrases.natureNotes && traffic.phrases.natureNotes[NATURE_KEY[v.nature] || v.nature];
  const line = Array.isArray(n) ? n[Math.floor(seededU(v.id, 'note', 0) * n.length)] : typeof n === 'string' ? n : '';
  return line ? ' ' + line : '';
}
/** The chance of a check, from the world seed, the vessel, the listener and the time slot (owner backlog T-17): a reload gives the same sea and the same chance, so a detection cannot be re-rolled. */
export function seededU(id, src, slot) {
  let h = (seedOf() ^ 0x9e3779b9) >>> 0; for (const ch of `${id}|${src}|${slot}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 2246822507) >>> 0; h ^= h >>> 13; h = Math.imul(h, 3266489909) >>> 0; h ^= h >>> 16; return (h >>> 0) / 4294967296;
}
function hears(v, src, d, r50, now) {
  const sn = traffic.cfg.sensing, P = detectP(d, r50), det = v.det || (v.det = {}), st = det[src] || (det[src] = { at: -1e12, ok: false, miss: 0 });
  st.P = P; st.d = d; st.R = r50; st.snr = r50 > 0 && d > 0 ? 30 * Math.log10(r50 / d) : -99;   // the chance of hearing it (the signal strength the displays use, B-011); the distance, the 50% range and the signal-to-noise in dB (0 dB at the 50% range) for the waterfall
  if (P === 0) { st.ok = false; st.miss = 0; st.at = now; return false; }
  const jump = r50 > (st.r50 || 0) * 1.4; st.r50 = r50;   // the sweep beam just passed (sensitivity doubled): check now, not at the next 5 s mark
  if (jump || now - st.at >= sn.check_s || now < st.at) {
    st.at = now;
    if ((traffic.rand ? traffic.rand() : seededU(v.id, src, Math.floor(now / sn.check_s))) < P) { st.ok = true; st.miss = 0; } else if (st.ok && ++st.miss < sn.drop_misses) { /* one miss: still held */ } else { st.ok = false; st.miss = 0; }
  }
  return st.ok;
}
/** Chance that a ship heard again after its track was lost is the one on file: the circle it could be in grows with time; same-size ships inside it confuse the match. */
/** How long a lost track is kept (owner B-033, 2026-12-12): an identified one 15 minutes, any other 5. */
export const staleHoldS = (v) => (v && v.ident ? traffic.cfg.sensing.stale_hold_ident_s || traffic.cfg.sensing.stale_hold_s : traffic.cfg.sensing.stale_hold_s);
export function matchP(v, now) {
  const sn = traffic.cfg.sensing, hrs = Math.max(0, now - v.heardAt) / 3600, A = v.heardPos ? lostArea(v, now) : null, R = A && A.dr ? sn.match_r0_nm + A.err : sn.match_r0_nm + sogKt(v) * 1.2 * hrs;   // course known: the carried-forward area
  const others = traffic.active.filter((a) => a.shown && a.v !== v && a.v.size === v.size && A && dist(a, A) <= R).length;
  return (v.ident ? 1 : v.prob || 0) / (1 + (R / sn.match_ok_nm) ** 2) / (1 + others);
}
/** An AURA's stored report arrives (the link is back: owner, 2026-12-10, B-010). The identity carries over. The position is a fix from THEN: it becomes the track's last known place at its own
 *  time (carried forward to now by dead reckoning, the error growing), unless the track already has newer data, or it is older than the stale memory. Never a fresh sighting at the time of delivery.
 *  Returns { ident, applied: 'carried' | 'older' | 'expired', delayS, a } (a: the track entry for the lists and the chart). */
export function deliverReport(w, rec) {
  if (rec.kind === 'brg' || rec.kind === 'esm') return deliverBearing(w, rec);
  const v = allVessels().find((x) => String(x.id) === String(rec.id)), now = sim.s.clock, sn = traffic.cfg.sensing; if (!v) return null;
  v.ident = true; v.prob = null; v.kr = 1; if (rec.kind !== 'ais') v.identReal = true;   // AIS is only what she says she is
  const delayS = Math.max(0, now - rec.at), fresh = v.heardAt != null && v.heardAt >= rec.at, expired = delayS > sn.stale_hold_s;
  const out = { ident: true, delayS, applied: fresh ? 'older' : expired ? 'expired' : 'carried', a: null };
  if (fresh || expired) { if (!v.heardAt || v.heardAt < rec.at) { /* nothing newer: keep only the identity */ } return out; }
  v.heardAt = rec.at; v.heardPos = { lat: rec.lat, lon: rec.lon, hdg: rec.hdg, err: rec.err, man: !!rec.man };
  SK = Math.cos((sim.s.lat * Math.PI) / 180);
  const pos = { lat: rec.lat, lon: rec.lon, err: rec.err, hdg: rec.hdg }, b = toward(sim.s, pos);
  out.a = { v, man: !!rec.man, lat: rec.lat, lon: rec.lon, hdg: rec.hdg, nm: b.nm, brg: b.brg, shown: true, ais: rec.kind === 'ais', aisBy: rec.kind === 'ais' ? w.n : null, pos, opt: rec.kind === 'ais' ? null : w.n, lines: [], ear: null, sig: 1, report: { by: w.n, at: rec.at, delayS } };
  traffic.recent.set(v.id, { a: out.a, at: rec.at });
  traffic.known.set(v.id, { t: rec.at, lat: +rec.lat.toFixed(4), lon: +rec.lon.toFixed(4), i: 1 }); gameState.updateProperty('world.known', Object.fromEntries(traffic.known));
  return out;
}
/** A stored bearing arrives (owner, 2026-12-10): a line from where the AURA was, at its own time, with the strength it had. No position, so nothing to carry forward and nothing for the identity.
 *  It is a bearing-only stale contact, and only if nothing newer is held for that ship. Returns { applied: 'carried' | 'older' | 'expired', delayS, a }. */
function deliverBearing(w, rec) {
  const v = allVessels().find((x) => String(x.id) === String(rec.id)), now = sim.s.clock, sn = traffic.cfg.sensing; if (!v) return null;
  const delayS = Math.max(0, now - rec.at), have = traffic.recent.get(v.id), out = { ident: false, delayS, applied: delayS > sn.stale_hold_s ? 'expired' : have && have.at - rec.at > 2 ? 'older' : 'carried', a: null, kind: 'brg' };
  if (out.applied !== 'carried') return out;
  const b = toward(sim.s, rec.from);
  out.a = { v, man: false, lat: rec.from.lat, lon: rec.from.lon, hdg: null, nm: b.nm, brg: rec.brg, shown: true, ais: false, pos: null, opt: null, lines: [{ src: w.n, sig: rec.sig, esm: rec.kind === 'esm', from: rec.from, brg: rec.brg }], ear: rec.brg, sig: rec.sig, report: { by: w.n, at: rec.at, delayS } };
  // T-19: the ship held a bearing on the same vessel at about that time: the two lines make a fix from THEN (a place, no course), at the time of the older bearing
  const sb = traffic.shipBearingAt && traffic.shipBearingAt(v.id, rec.at), fx = sb && triangulate([{ from: sb.from, brg: sb.brg, nf: 1 }, { from: rec.from, brg: rec.brg, nf: rec.nf || 1 }]);
  if (fx && dist(sim.s, fx) <= sn.ghost_max_nm) { const pos = { lat: fx.lat, lon: fx.lon, err: fx.err + 0.05, hdg: null }; out.a.pos = pos; out.a.lat = fx.lat; out.a.lon = fx.lon; out.fixed = true; v.heardAt = rec.at; v.heardPos = { lat: fx.lat, lon: fx.lon, hdg: null, err: pos.err, man: false }; }
  traffic.recent.set(v.id, { a: out.a, at: rec.at });
  return out;
}
export const onFile = (v) => traffic.known.has(v.id);
const sweepNm = (v) => (onFile(v) ? traffic.cfg.sensing.sweep_nm_known : traffic.cfg.sensing.sweep_nm);
let knownWrite = -1e12;
function fileTrack(v, now, p) {   // keep the ship's entry up to date; write the save at most every 10 game seconds unless the identity changed
  const k = { t: now, lat: +p.lat.toFixed(4), lon: +p.lon.toFixed(4), i: v.ident ? 1 : +(v.prob || 0).toFixed(3) };
  const old = traffic.known.get(v.id); traffic.known.set(v.id, k);
  if (!old || old.i !== k.i || now - knownWrite >= 10 || now < knownWrite) { knownWrite = now; gameState.updateProperty('world.known', Object.fromEntries(traffic.known)); }
}

// ---- ghost fixes (owner, 2026-12-10) ----
// Bearing lines from different listeners (the Aqua Nova and each AURA) do not know which contact they belong to. With two or more contacts and two listeners, every pair of lines from different
// listeners crosses somewhere, and only some crossings are real: the others are ghosts. A contact whose place is only a crossing, and which has a line that could also cross another contact's line,
// is UNCONFIRMED: it has no place (a bearing only) until it is resolved by a third bearing through the crossing, an ID source (AIS, sight, a camera, a scan: those give a place already),
// the TMA estimate agreeing with it (movement over time), or a steady track of fixes. Each crossing of unconfirmed lines is listed in `traffic.ghosts` as an unconfirmed fix (the game never says
// which is real). A ghost is dropped when a line of it is explained by a confirmed fix, a third listener that should hear something there hears nothing, the eyes see nothing there, or it moves too fast.
const ghostHist = new Map();   // crossing key -> { t, lat, lon }
function bearingDiff(a, b) { return Math.abs(((a - b + 540) % 360) - 180); }
/** The sound type of a contact as a listener's crew would class it (screw ID): its kind and size. Two lines from different listeners with different sound types are not one contact. */
export const soundType = (v) => (v.kind === 'round' || v.kind === 'decoy' ? v.kind : `${v.kind}:${v.size}`);
/** Does the signal strength each line has fit one contact at the crossing f? Predicted from the distance to f and the listener's range for this size of contact; a line that is much stronger or weaker than that does not belong. */
export function strengthFits(lines, f, size) {
  const sn = traffic.cfg.sensing;
  return lines.every((l) => { const base = String(l.src) === 'ship' ? sn.sonar_nm : sn.aura_sonar_nm, pred = detectP(dist(l.from, f), base * sn.sonar_size_factor[size]); return l.sig == null || Math.abs(pred - l.sig) <= sn.ghost_strength_tol; });
}
function resolveFixes(out, now) {
  const sn = traffic.cfg.sensing, s = sim.s, L = [];
  traffic.ghosts = [];
  for (const a of out) { a.cand = null; for (const l of a.lines) L.push({ a, l }); }
  if (L.length < 3) return;
  const X = [];
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    const p = L[i], q = L[j]; if (p.l.src === q.l.src) continue;
    const f = triangulate([p.l, q.l]); if (!f || dist(s, f) > sn.ghost_max_nm) continue;
    const real = p.a === q.a;
    if (!real && (soundType(p.a.v) !== soundType(q.a.v) || !strengthFits([p.l, q.l], f, p.a.v.size))) continue;   // a different screw sound, or a signal too strong or too weak for that range: the two lines are not one contact
    X.push({ p, q, f, real });
  }
  const intrinsic = (a) => {   // does something other than the crossing settle where it is?
    if (!a.fixOnly) return true;   // AIS, sight, a camera or a scan gives its place
    const v = a.v, P = a.fixPos; if ((v.fixOkUntil || 0) > now) return true;
    const third = a.lines.filter((l) => bearingDiff(brgFromTo(l.from, P), l.brg) <= Math.max(sn.ghost_confirm_deg, (Math.atan(P.err / Math.max(0.5, dist(l.from, P))) * 180) / Math.PI)).length >= 3;   // a third bearing through the crossing
    const tma = traffic.tmaOf && traffic.tmaOf('ship:' + v.id), track = traffic.trackOf && traffic.trackOf('ship:' + v.id);   // movement over time: its TMA agrees, or a steady track of fixes
    if (third || (tma && dist(tma, P) <= Math.max(tma.err, P.err) * 1.5) || (track && track.kt <= sn.ghost_max_kt)) { v.fixOkUntil = now + sn.ghost_hold_s; return true; }
    return false;
  };
  const conf = new Set(out.filter(intrinsic));
  // a ghost between two unconfirmed contacts makes both ambiguous; a line explained by a confirmed fix makes none, which can settle the other contact in turn
  for (let again = true; again;) { again = false; for (const a of out) if (!conf.has(a) && !X.some((x) => !x.real && (x.p.a === a || x.q.a === a) && !conf.has(x.p.a) && !conf.has(x.q.a))) { conf.add(a); again = true; } }
  const ok = new Map(out.map((a) => [a, conf.has(a)])), amb = new Set(out.filter((a) => !conf.has(a)));
  for (const a of out) if (a.fixOnly && amb.has(a) && !ok.get(a)) { a.cand = a.fixPos; a.pos = null; }   // an unconfirmed crossing is not a place: the contact is a bearing until it is resolved
  const listeners = [{ id: 'ship', lat: s.lat, lon: s.lon, nm: sn.sonar_nm * sim.commFactor() }, ...s.auras.filter((w) => !w.dead && !w.arrived && w.lat != null && sim.auraLink(w).raw).map((w) => ({ id: w.n, lat: w.lat, lon: w.lon, nm: sn.aura_sonar_nm }))];
  const seen = new Set();
  for (const x of X) {
    const { p, q, f } = x, key = [p.l.src, q.l.src, out.indexOf(p.a), out.indexOf(q.a)].join('|'); if (seen.has(key)) continue; seen.add(key);
    if (x.real ? ok.get(p.a) : ok.get(p.a) || ok.get(q.a)) { ghostHist.delete(key); continue; }   // a line explained by a confirmed fix makes no ghost
    // a third listener that should hear something here and has no line through it
    let dropped = false;
    for (const c of listeners) { if (String(c.id) === String(p.l.src) || String(c.id) === String(q.l.src)) continue; if (dist(c, f) > 0.5 * c.nm) continue; if (!L.some((y) => String(y.l.src) === String(c.id) && bearingDiff(brgFromTo(c, f), y.l.brg) <= sn.ghost_confirm_deg * 2)) { dropped = true; break; } }
    if (!dropped && s.depth <= 3 && dist(s, f) <= eyeNm(1, now) && !out.some((a) => a.opt === 'ship' && dist(a, f) <= 0.5)) dropped = true;   // the eyes see nothing there
    const h = ghostHist.get(key); if (h && now - h.t >= 5 && now - h.t < 120 && dist(h, f) / ((now - h.t) / 3600) > sn.ghost_max_kt) dropped = true;   // it moves too fast to be a ship
    if (!h || now - h.t >= 5) ghostHist.set(key, { t: now, lat: f.lat, lon: f.lon });
    if (dropped || traffic.ghosts.length >= 8) continue;
    traffic.ghosts.push({ id: 'fix?:' + key, lat: f.lat, lon: f.lon, err: f.err, by: [p.l.src, q.l.src], sig: Math.min(p.l.sig == null ? 1 : p.l.sig, q.l.sig == null ? 1 : q.l.sig), at: now, real: x.real, ships: [p.a.v.id, q.a.v.id] });
  }
  for (const [k, h] of ghostHist) if (now - h.t > 300 || now < h.t) ghostHist.delete(k);
}
const brgFromTo = (o, t) => ((Math.atan2((t.lon - o.lon) * SK, t.lat - o.lat) * 180) / Math.PI + 360) % 360;

// ---- you are audible too (owner backlog T-07) ----
/** The noise the Aqua Nova makes, 0..2: quiet below a few knots (the hotel load), rising with her speed, and loud in super cruise (halved with the quiet-cruise research). { level, ear: the range a hostile with a typical ear hears her } */
export function ownNoise(s = sim.s) {
  const sn = traffic.cfg.sensing, kt = Math.max(0, s.speed || 0);
  let level = sn.own_noise_base + sn.own_noise_speed * Math.min(1, kt / 14) ** 2;
  if (kt > 15) level = sn.own_noise_cruise_from + (sn.own_noise_cruise_to - sn.own_noise_cruise_from) * Math.min(1, (kt - 15) / 85) * (sim.researched && sim.researched('ship-quiet-cruise') ? 0.5 : 1);
  return { level, ear: sn.ear_nm.default * level };
}
const earNm = (v) => { const e = traffic.cfg.sensing.ear_nm; return e[v.kind] != null ? e[v.kind] : e.default; };
/** A hostile that can hear us reacts as it does to a ping: a poacher runs, another comes to look. */
function reactToNoise(v, p, now) {
  const sn = traffic.cfg.sensing, poacher = v.kind === 'poacher';
  if (v.heardYouAt != null && now - v.heardYouAt < sn.noise_react_s) { v.heardYouAt = now; return; }
  v.heardYouAt = now; if (!v.dyn) v.dyn = { lat: p.lat, lon: p.lon, hdg: p.hdg };
  const was = poacher ? v.spooked : v.drawn; if (poacher) v.spooked = true; else v.drawn = true;
  const a = traffic.active.find((x) => x.v === v);
  if (!was && a && a.shown && v.ident) say('sensors', poacher ? `The ${v.label.toLowerCase()} bearing ${String(Math.round(a.brg)).padStart(3, '0')} has heard us under way, Captain. She is running.` : `Captain, the ${v.label.toLowerCase()} bearing ${String(Math.round(a.brg)).padStart(3, '0')} has heard us under way. She has turned toward us.`, poacher ? '' : 'mission', { notice: 'WE ARE HEARD' });
}

/** Called every frame from the sim. Finds the vessels in the bubble, moves the reacting ones, tests collisions, raises alerts. */
export function step() {
  if (!traffic.ready || !sim.s.pois.length) return;
  const t0 = performance.now(), s = sim.s, c = traffic.cfg, now = s.clock;
  SK = Math.cos((s.lat * Math.PI) / 180);
  const dt = traffic.lastClock == null ? 0 : now - traffic.lastClock; traffic.lastClock = now;
  const [cx, cy] = cellOf(s.lat, s.lon), key = cx + ',' + cy;
  if (key !== traffic.candKey) {   // the ship changed cell: rebuild the candidate list (a few cells round it)
    const reach = Math.ceil((c.bubble_nm + c.leg_max_nm / 2) / c.cell_nm); traffic.cand = [];
    for (let x = cx - reach; x <= cx + reach; x++) for (let y = cy - reach; y <= cy + reach; y++) traffic.cand.push(...cellVessels(x, y));
    traffic.candKey = key; traffic.stats.cells = (2 * reach + 1) ** 2;
  }
  const near = [];
  if (!traffic.ferries && seafloor.ready && sim.s.pois.length) traffic.ferries = buildFerries().concat(buildMeridian());
  for (const v of allVessels()) {   // scripted: vessels a generated mission placed; escorts: the trials escort (trials.js)
    if (traffic.sunk.has(v.id)) continue;
    let p = posAt(v, now), d = dist(s, p);
    const dead = traffic.disabled.has(v.id);
    if (v.dyn && !dead && !v.ordnance && !v.assist && !v.station) {   // (rounds and decoys move themselves: arms.js) a reacting vessel is moved a step at a time; far away it goes back to its leg
      if (d > (v.drawn ? 45 : v.spooked || v.fleeFrom ? 30 : 14)) { v.dyn = null; v.vNow = null; v.fleeFrom = null; v.drawn = v.spooked = false; p = posAt(v, now); d = dist(s, p); }
      else if (dt > 0 && dt < 120) {   // a poacher that heard our ping runs; a hostile that heard it comes for us; otherwise boldness decides
        const tg = v.fleeFrom || (traffic.lure && traffic.lure(p)) || s, toS = Math.atan2((tg.lon - p.lon) * SK, tg.lat - p.lat), a0 = v.fleeFrom || v.spooked ? toS + Math.PI : v.drawn ? toS : v.boldness >= 0.5 ? toS : toS + Math.PI, want = v.kt * (v.spooked || v.drawn || v.fleeFrom ? 1.5 : 1.2), acc = (traffic.cfg.sub_motion || {}).acc_kts_s || 0.25;
        v.vNow = v.vNow == null ? v.kt : v.vNow + Math.max(-acc * dt, Math.min(acc * dt, want - v.vNow));   // owner B-039: a reacting vessel speeds up gradually, it does not jump to flank
        const nm = (v.vNow * dt) / 3600;
        let a = a0; if (v.turn) { const want = (((a0 * 180) / Math.PI) % 360 + 360) % 360, cur = p.hdg == null ? want : p.hdg, dl = ((want - cur + 540) % 360) - 180, mx = turnRate(v) * dt, h2 = cur + Math.max(-mx, Math.min(mx, dl)); a = (h2 * Math.PI) / 180; }   // a submarine turns at its own rate
        const np = { lat: p.lat + toLat(Math.cos(a) * nm), lon: p.lon + toLonS(Math.sin(a) * nm) }, wd = seafloor.depthAt(np.lat, np.lon);
        if (wd != null && wd >= 6) v.dyn = { ...np, hdg: ((a * 180) / Math.PI + 360) % 360 }; else v.dyn = { lat: p.lat, lon: p.lon, hdg: ((a * 180) / Math.PI + 360) % 360 };   // a ship does not sail onto land
        p = v.dyn; d = dist(s, p);
      }
    }
    if (v.sub) {   // never nearer the floor than 20 m; and the depth changes at her own dive rate (owner B-039: it was a straight jump when the floor rose, or when she went back to her leg), not at once
      let dp = v.dyn ? (v.depthF != null ? v.depthF : v.depth) : subDepth(v, now); const fl = seafloor.depthAt(p.lat, p.lon); if (fl != null) dp = Math.min(dp, Math.max(0, fl - 20));
      const lim = (v.dive || 1) * ((traffic.cfg.sub_motion || {}).dive_k || 1) * (dt > 0 ? dt : 0), jump = v.depthF == null || !(dt > 0) || dt >= 120;
      v.depthF = jump ? dp : v.depthF + Math.max(-lim, Math.min(lim, dp - v.depthF)); v.depth = Math.round(v.depthF);
    }
    if (d > c.bubble_nm) continue;
    if (!seafloor.inside(p.lat, p.lon)) continue;   // beyond the chart edge nothing is there
    near.push({ v, p, d });
  }
  // the cap keeps the ships nearest to ANY listener, not only to the ship: an AURA far out must keep what it is looking at (B-010)
  const listeners = [s, ...s.auras.filter((w) => !w.dead && !w.arrived && w.lat != null)];
  for (const n of near) n.dl = Math.min(n.d, ...listeners.map((l) => dist(l, n.p)));
  near.sort((a, b) => a.dl - b.dl); near.length = Math.min(near.length, c.cap);
  const sn = c.sensing, aisUp = gates.ais(), out = [], aisR = Math.min(c.ais_nm, vhfNm(s));   // the VHF mast sees as far as its height above the water gives line of sight
  const obs = s.auras.filter((w) => !w.dead && !w.arrived && w.lat != null && sim.auraLink(w).raw);   // AURAs the control link reaches add their own ears
  const unlinked = s.auras.filter((w) => !w.dead && !w.arrived && w.lat != null && !sim.auraLink(w).raw);   // no control link: what its camera sees is kept in its store, with the time, and sent when the link is back (owner, 2026-12-10)
  const darkObs = s.auras.filter((w) => w.dark && w.loss && !w.dead && w.lat != null);   // a lost AURA still sees with its camera, but can only tell us when its telemetry is back (owner, 2026-11-30)
  for (const { v, p, d } of near) {
    if (v.kr == null) { v.kr = 1; const k = traffic.known.get(v.id); if (k) { v.heardAt = k.t; v.heardPos = { lat: k.lat, lon: k.lon }; if (k.i === 1) v.ident = true; else if (k.i > 0) v.prob = k.i; } }   // a ship rebuilt after a reload picks up its saved track
    const hostile = v.stance === 'hostile' && !traffic.disabled.has(v.id);
    if (hostile) { const slot = Math.floor(now / sn.check_s); if (v.youSlot !== slot) { v.youSlot = slot; const R = earNm(v) * ownNoise(s).level * dk().ear_k; if (R > 0 && d < 2 * R && (traffic.rand ? traffic.rand() : seededU(v.id, 'you', slot)) < detectP(d, R)) reactToNoise(v, p, now); } }   // she hears us (T-07)
    if (hostile && !v.dyn && d < 6) v.dyn = { lat: p.lat, lon: p.lon, hdg: p.hdg };
    // 1. AIS: friendly and commercial traffic tells us who and where it is, if the VHF mast is up
    if (v.ais && aisUp && d <= aisR) v.aisUntil = s.clock + sn.ais_hold_s;   // a short grace so a wave over the mast does not blink it (owner, 2026-12-05); a lost AIS fix then fades like any lost source: a stale track, carried forward (owner, 2026-12-10)
    const aisShip = v.ais && d <= aisR && (aisUp || (v.aisUntil || 0) > s.clock) && !landBetween(s, p), aisA = !aisShip && v.ais ? obs.find((w) => { const r = auraRadioNm(w); return r > 0 && dist(w, p) <= r && !landBetween(w, p); }) : null, ais = aisShip || !!aisA;   // an AURA at the surface hears AIS too, a short way (T-20)   // AIS is line of sight too: land hides it
    // 2. sonar: a bearing only, from the ship and from each AURA in range; bigger and faster vessels are heard from further
    const loud = sn.sonar_size_factor[v.size] * (0.8 + Math.min(v.kt, 20) / 50) * (v.quiet || 1) * (traffic.disabled.has(v.id) ? 0.05 : 1);   // a ship put out of action is silent
    const ears = [];
    const sigOf = (src) => { const q = v.det && v.det[src]; return q && q.P != null ? +q.P.toFixed(3) : 1; };   // 0..1: 0.5 at the 50% range, near 1 close in
    const nfOf = (k, src) => (sn.bearing_floor + sn.bearing_span * (1 - sigOf(src))) * (k ? sn.bearing_aura_k : 1);   // owner backlog T-04: the bearing error grows as the signal weakens, and an AURA's small array is worse than the ship's
    const noise = (k, src) => nfOf(k, src) * (v.bias * (k ? -0.7 : 1) + 0.8 * Math.sin(now / (37 + 16 * k) + v.phase * 3)) * Math.PI / 180;
    const bearingFrom = (o, k, src) => { const dy = (p.lat - o.lat) * NM, dx = (p.lon - o.lon) * NM * SK; return { src, sig: sigOf(src), from: { lat: o.lat, lon: o.lon }, brg: ((Math.atan2(dx, dy) + noise(k, src)) * 180 / Math.PI + 360) % 360, nf: nfOf(k, src), nm: Math.hypot(dx, dy) }; };
    const brgOf = (o) => ((Math.atan2((p.lon - o.lon) * SK, p.lat - o.lat) * 180) / Math.PI + 360) % 360;
    const gain = (src, o) => snrGain(src, v.scanUntil, brgOf(o));   // the SNR page: a full sweep (once its beam has passed the bearing) or a scan doubles the sensitivity
    const bShip = brgOf(s), inB = sim.inBeam(bShip, s);
    const act = s.sonar && s.sonarActive && d <= sim.activeReach(s) ? (s.beam == null ? ACTIVE_GAIN : inB ? DIRECTED_GAIN : 1) : 1;   // active: once the first ripple has passed it; a directed ping reaches much further down its beam
    const focus = !s.sonar || s.beam == null || s.sonarActive ? 1 : inB ? FOCUS_IN : FOCUS_OUT;   // passive focused on a bearing
    const hide = traffic.npcMask ? traffic.npcMask(v, p) : 1;   /* its own decoy out: we hear the decoy, the ship is lost beside it (arms.js) */
    const mask = (o) => (traffic.mask ? traffic.mask(o) : 1);   // a decoy out: a listener near it hears much less (defense.js)
    const lsw = s.sonar && sim.listenPassed(bShip, s) ? 2 : 1;   // the passive listen sweep, once its beam has passed that bearing
    const envS = envFactor(envOf({ id: 'ship', lat: s.lat, lon: s.lon }, now), srcDepthOf(v), s.depth);
    { const heardS = hears(v, 'ship', d, sonarNm(s) * envS * loud * hide * gain('ship', s) * mask(s) * act * focus * lsw * Math.max(flowFactor(s.speed), sim.researched && sim.researched('ship-fast-ears') ? 0.7 : 0), now); const x = bearingFrom(s, 0, 'ship'); v.det.ship.brg = x.brg; if (heardS) { x.ping = act > 1; ears.push(x); } }
    // an AURA close by always hears it (owner, 2026-12-02: AURAs found a contact, then lost it while right next to it)
    const auraEar = (w, i) => { const dw = dist(w, p), e = w.son, bw = brgOf(w), inW = !e || sim.inBeam(bw, e);   // its own sonar (owner, 2026-12-03): active, focused, listen sweep, like the ship's
      const ka = !e ? 1 : !e.sonar ? 0 : e.sonarActive ? (dw <= sim.activeReach(e) ? (e.beam == null ? ACTIVE_GAIN : inW ? DIRECTED_GAIN : 1) : 1) : (e.beam == null ? 1 : inW ? FOCUS_IN : FOCUS_OUT) * (sim.listenPassed(bw, e) ? 2 : 1);
      const heardA = dw <= AURA_CLOSE_NM || hears(v, w.n, dw, sn.aura_sonar_nm * envFactor(envOf(w, now), srcDepthOf(v), auraDepthFor(w)) * loud * hide * gain(w.n, w) * mask(w) * ka * (w.super ? (sim.researched && sim.researched('aura-fast-ears') ? 0.7 : sn.flow_min) : 1), now);
      const x = bearingFrom(w, i + 1, w.n); if (v.det && v.det[w.n]) v.det[w.n].brg = x.brg; if (dw <= AURA_CLOSE_NM) x.sig = 1; x.ping = !!(e && e.sonar && e.sonarActive && dw <= sim.activeReach(e) && ka > 1);
      return heardA ? x : null; };
    obs.forEach((w, i) => { const x = auraEar(w, i); if (x) ears.push(x); });
    // T-20: an AURA at the surface hears a ship's VHF carrier (ESM): a bearing, a short way
    obs.forEach((w, i) => { const r = auraRadioNm(w), dw = dist(w, p); if (r > 0 && v.mhz > 0 && !v.falseContact && dw <= r && !landBetween(w, p)) { const x = bearingFrom(w, 40 + i, 'esm:' + w.n); x.src = w.n; x.esm = true; x.sig = +(1 - dw / r).toFixed(3); ears.push(x); } });
    // an AURA with no link hears it too, but nobody here knows: the bearing is stored on the AURA with its time and sent when the link is back (owner, 2026-12-10)
    unlinked.forEach((w, i) => { const x = auraEar(w, 20 + i); if (x && !landBetween(x.from, p)) (w.store || (w.store = {}))['brg:' + v.id] = { kind: 'brg', id: v.id, at: now, from: x.from, brg: x.brg, sig: x.sig }; });
    const seenBy = obs.find((w) => camSees(w, v, p, now));   // and its camera sees it: a contact and an optical position, even a silent ship
    // land blocks sound and sight (owner, 2026-12-09): a listener whose line to the contact crosses the coast hears nothing from it. A ship at a pier sits on the coastline, so a crossing within 0.3 nm of either end does not count
    for (let i = ears.length - 1; i >= 0; i--) if (landBetween(ears[i].from, p)) ears.splice(i, 1);
    // B-100: the waterfall shows only what the sonar could: each listener's record says whether it holds her (`heard`: the same ears the contact lists use) and whether land is in the way (`land`)
    for (const k in v.det) { const q = v.det[k]; if (!q) continue; q.heard = ears.some((e) => !e.esm && String(e.src) === k); const o = q.snr == null || q.snr < -25 ? null : k === 'ship' ? s : s.auras.find((w) => String(w.n) === k); q.land = !!o && !q.heard && landBetween(o, p); }
    // 3. a fix: two bearings from different places that cross at a good angle
    // T-02 (owner, 2026-12-10): an active ping gives a RANGE as well as a bearing from one listener: a single-listener fix, at the price of giving yourself away (the ping reactions below)
    const pe = ears.find((e) => e.ping), pa = pe ? pe.brg * Math.PI / 180 : 0, pr = pe ? pe.nm * (1 + 0.004 * v.bias + 0.003 * Math.sin(now / 53)) : 0;
    const activeFix = pe ? { lat: pe.from.lat + (pr * Math.cos(pa)) / NM, lon: pe.from.lon + (pr * Math.sin(pa)) / (NM * SK), err: Math.max(0.04, pe.nm * 0.02 * (pe.nf || 1) + 0.01 * pe.nm), active: true } : null;
    const tri = ais ? null : triangulate(ears), fix = ais ? null : tri && (!activeFix || tri.err < activeFix.err) ? tri : activeFix;   // the better of the crossing and the echo
    // 4. identity: AIS, inside 4 nm, an AURA within 2 nm, a hail answered on VHF, or a sensor sweep (started from Sensors, ship inside 8 nm)
    const vis = (v.depth || 0) <= sn.sub_visual_max_depth_m && d <= eyeNm(v.size, now) && !landBetween(s, p);   // her eyes: the mast (or the hull at the surface) above the water, by the light; a submarine below 15 m is not seen   // a submarine below 15 m is not seen
    const b = toward(s, p), heard = ears.length > 0 || vis || !!seenBy, shown = ais || heard || (v.esmUntil || 0) > s.clock;   // ESM: a carrier found by a comms scan (owner, 2026-12-03)
    // the name belongs to the track: picked up again after track_hold_s without contact, it is only a probable match
    if (shown && v.heardAt != null && now - v.heardAt > sn.track_hold_s && (v.ident || v.prob)) { const A = v.heardPos ? lostArea(v, now) : null, rival = A && traffic.active.concat(out).some((a) => a.shown && a.v !== v && a.v.size === v.size && dist(a, A) < dist(p, A) && dist(a, A) <= A.err + sn.match_r0_nm), m = A && (rival || dist(p, A) > A.err + sn.match_r0_nm) ? 0 : matchP(v, now); if (v.ident && !rival && m >= sn.match_keep) { /* the only ship of her class that could be her: she keeps her name (owner B-033) */ } else { v.ident = false; v.prob = m >= sn.match_min ? m : null; } }   // a hit outside the area the old track could be in is a stranger  // association (owner, 2026-12-10): of several ships of the class inside the area, the one nearest the carried-forward place keeps the track; the others are strangers
    if (v.sweepAt && now >= v.sweepAt) { if (d <= sweepNm(v)) { v.ident = true; v.identReal = true; } v.sweepAt = 0; }
    // identification (owner backlog T-01): not by being near. By AIS; by a camera; by sight (inside ident_nm); or by ear: a listener within ident_nm that hears its screw clearly (sig >= ident_min_sig) classes its sound type
    const strongId = !v.noIdent && (obs.some((w) => camSees(w, v, p, now)) || (vis && d <= sn.ident_nm) || v.scanFixUntil > now), earId = !v.noIdent && ears.some((e) => !e.esm && e.sig >= sn.ident_min_sig && dist(e.from, p) <= sn.ident_nm), fc = c.false_contacts;   // strongId: a source that sees what she really is
    let realId = strongId || earId;
    if (v.falseContact) {   // owner backlog T-09: not a ship. The crew grow surer the longer they listen; a better source settles it at once
      if (ears.length) v.natureHeard = (v.natureHeard || 0) + Math.max(0, Math.min(dt, 30));
      v.natureP = Math.min(0.9, (v.natureHeard || 0) / fc.listen_s); if (!v.ident && v.natureP >= 0.25) v.probText = `Probable: ${v.label.toLowerCase()} (${Math.round(v.natureP * 100)}%)`;
      if ((v.natureHeard || 0) >= fc.listen_s) realId = true;
    } else if (!v.ident && !ais && earId && !strongId && !v.misCleared && fc.misclass[v.kind] && seededU(v.id, 'mis', 0) < fc.misclass_share) {   // rarely, a screw is taken for another sort of ship until a better source or a longer listen says otherwise
      v.misHeard = (v.misHeard || 0) + Math.max(0, Math.min(dt, 30)); const wrong = c.kinds[fc.misclass[v.kind]].label;
      if (v.misHeard >= fc.listen_s / 2) { v.misCleared = true; v.misFixed = true; } else { realId = false; v.misAs = fc.misclass[v.kind]; v.prob = 0.6; v.probText = `Probable: ${wrong.toLowerCase()} (60%)`; }
    }
    if (strongId && v.misAs) v.misFixed = true;
    if (ais || realId) v.ident = true;
    if (realId) v.identReal = true;
    if (v.ident && v.probText) { v.probText = null; if (v.prob === 0.6) v.prob = null; }
    if (v.ident && v.falseContact && !v.natureSaid) { v.natureSaid = true; say('sensors', `Captain, the contact bearing ${String(Math.round(b.brg)).padStart(3, '0')} is not a ship. It is ${v.mass ? '' : (/^[aeiou]/i.test(v.label) ? 'an ' : 'a ')}${v.label.toLowerCase()}.`, '', { notice: 'NOT A SHIP' }); }
    if (v.ident && v.misFixed && v.misAs && !v.misSaid) { v.misSaid = true; say('sensors', `Captain, a correction on the contact bearing ${String(Math.round(b.brg)).padStart(3, '0')}: she is not a ${c.kinds[v.misAs].label.toLowerCase()}. She is ${v.name}, ${v.label.toLowerCase()}.`, '', { notice: 'CLASS CORRECTED' }); }
    if (v.aisFake && ais && !v.identReal && !v.aisMismatch && ears.some((e) => e.sig >= 0.4 && dist(e.from, p) <= 10)) {   // her AIS says one thing and her screw says another
      v.aisMismatch = true; sim.emit('ais-mismatch', { id: v.id, name: v.aisFake.name, declared: v.aisFake.label });
      say('sensors', `Captain, the contact bearing ${String(Math.round(ears[0].brg)).padStart(3, '0')} says on AIS that she is ${v.aisFake.name}, a ${v.aisFake.label.toLowerCase()}, but she does not sound like one. Her screw is wrong for that ship. I would not trust her AIS.`, 'mission', { notice: 'AIS DOES NOT MATCH' }); }
    for (const w of unlinked) { const r = auraRadioNm(w), dw = dist(w, p); if (r > 0 && dw <= r && !landBetween(w, p)) {   // at the surface with no link: AIS and ESM are kept with their time (T-20)
      if (v.ais) (w.store || (w.store = {}))['ais:' + v.id] = { kind: 'ais', id: v.id, at: now, lat: p.lat, lon: p.lon, hdg: p.hdg == null ? null : p.hdg, kt: sogKt(v), err: 0.02, man: !!v.dyn, name: v.name, label: v.label, faction: v.factionName };
      if (v.mhz > 0 && !v.falseContact) { const x = bearingFrom(w, 40, 'esm:' + w.n); (w.store || (w.store = {}))['esm:' + v.id] = { kind: 'esm', id: v.id, at: now, from: x.from, brg: x.brg, sig: +(1 - dw / r).toFixed(3), nf: x.nf }; } } }
    for (const w of unlinked) if (camSees(w, v, p, now)) (w.store || (w.store = {}))['cam:' + v.id] = { kind: 'cam', id: v.id, at: now, lat: p.lat, lon: p.lon, hdg: p.hdg == null ? null : p.hdg, kt: v.kt, err: 0.03, man: !!v.dyn, name: v.name, label: v.label, faction: v.factionName, hostile: v.stance === 'hostile', ident: true };
    for (const w of darkObs) if (!v.ident && camSees(w, v, p, now)) (w.loss.saw || (w.loss.saw = {}))[v.id] = { name: v.name, label: v.label, faction: v.factionName, hostile: v.stance === 'hostile' };
    if (v.ident) v.prob = null;   // a certain identification (also a scan in sonar.js or a hail in commsModel.js) clears "probable"
    if (shown) { v.heardAt = now; v.heardPos = { lat: p.lat, lon: p.lon }; }
    { const k = traffic.known.get(v.id), i = v.ident ? 1 : v.prob || 0;   // keep the file: a live track while it is heard; the identity state whenever it changes
      if ((i > 0 && (shown || !k)) || (k && k.i !== +i.toFixed(3))) fileTrack(v, v.heardAt != null ? v.heardAt : now, v.heardPos || p); }
    const pos = ais ? { lat: p.lat, lon: p.lon, err: 0, hdg: p.hdg } : v.scanFixUntil > now ? { lat: p.lat, lon: p.lon, err: 0.1, hdg: p.hdg } : seenBy ? { lat: p.lat, lon: p.lon, err: 0.03, hdg: p.hdg } : fix ? { lat: fix.lat, lon: fix.lon, err: fix.err } : vis ? { lat: p.lat, lon: p.lon, err: 0.05, hdg: p.hdg } : null;
    if (shown) v.heardPos = { lat: p.lat, lon: p.lon, hdg: pos && pos.hdg != null ? pos.hdg : null, err: pos ? pos.err : 0.5, man: !!v.dyn };   // man: it was manoeuvring (reacting to us) when we last had it: it is not carried forward   // what we knew of it: its course (if a sensor gave one) and how well its place
    const fixOnly = !!fix && !fix.active && !ais && !(v.scanFixUntil > now) && !seenBy;   // its place is only a crossing of bearings (ghost fixes: it may be a false crossing)
    out.push({ v, man: !!v.dyn, lat: p.lat, lon: p.lon, hdg: p.hdg, nm: d, brg: b.brg, shown, ais, pos, opt: seenBy ? seenBy.n : vis ? 'ship' : null, sig: ears.length ? Math.max(...ears.map((e) => e.sig)) : ais || seenBy || vis ? 1 : 0, fixOnly, aisBy: aisA ? aisA.n : null, active: !!(fix && fix.active), fixPos: fixOnly ? { lat: fix.lat, lon: fix.lon, err: fix.err } : null, lines: ears.map((e) => ({ src: e.src, sig: e.sig, nf: e.nf, esm: !!e.esm, ping: !!e.ping, from: e.from, brg: e.brg })), ear: ears.length ? ears[0].brg : null });
    if ((ais || heard) && (hostile || v.size >= 2 && d < 1) && !v.alerted && (hostile || v.ident)) {
      v.alerted = true; if (hostile && v.ident) v.identSaid = true; const bb = String(Math.round(ears.length ? ears[0].brg : b.brg)).padStart(3, '0');
      say('sensors', hostile ? `Captain, sonar contact bearing ${bb}. ${v.ident ? `${v.label}, ${v.factionName}. Hostile.` : 'Unidentified, no range yet, moving fast. I do not like it.'}` : `Captain, ${v.label.toLowerCase()} bearing ${bb}. Watch the traffic.`, hostile ? 'mission' : '', { notice: hostile ? 'HOSTILE CONTACT' : 'SURFACE TRAFFIC' });
    }
    if (hostile && v.alerted && v.ident && !v.identSaid && shown) {   // first heard unidentified, now we know who it is (owner, 2026-11-27: Alex reports hostiles)
      v.identSaid = true; const bb = String(Math.round(ears.length ? ears[0].brg : b.brg)).padStart(3, '0');
      say('sensors', `Captain, the contact bearing ${bb} is identified: ${v.label}, ${v.factionName}. Hostile.`, 'mission', { notice: 'HOSTILE IDENTIFIED' });
    }
    if (!(v.depth > 15) && !v.falseContact && d < 0.05 && s.depth < c.draft_m[v.size] + c.collide_margin_m && now - v.hitAt > 60) collide(v, p, d);   // only on or just below the surface
    if (!(v.depth > 15)) watch(v, p, d, c.draft_m[v.size] + c.collide_margin_m);
  }
  if (s.xoAvoid && !out.some((a) => a.v.id === s.xoAvoid.id && a.nm < 1)) { s.targetDepth = s.xoAvoid.prev; sim.emit('xo-avoid-clear', s.xoAvoid); s.xoAvoid = null; }   // she has passed: back to the depth we had
  resolveFixes(out, now);   // ghost fixes (owner, 2026-12-10): crossings of lines from different listeners may be false
  traffic.active = out; traffic.stats.active = out.length; traffic.stats.ms = performance.now() - t0;
  // the chart's memory: a contact heard in the last CHART_HOLD_S stays on the chart (faded) where it was last placed, so it does not blink at the edge of range
  for (const a of out) if (a.shown) traffic.recent.set(a.v.id, { a, at: now });
  for (const [id, x] of traffic.recent) if (now - x.at > staleHoldS(x.a && x.a.v) || now < x.at || traffic.sunk.has(id)) traffic.recent.delete(id);
}

// The watch (owner, 2026-12-02: the XO had the con and we struck a surface ship). A ship closing on us inside half a mile while we are
// shallow enough to hit her: asleep, the XO takes her down under the keel (or turns away if the floor is too close); awake, Marcus warns.
export function watch(v, p, d, keel) {
  const s = sim.s, closing = v._d != null && d < v._d; v._d = d;
  if (s.docked || d > 0.5 || !closing || s.depth >= keel + 2) return;
  const safe = keel + 12, room = s.floor == null || s.floor > safe + 8;
  if (sim.away) {
    if (s.xoAvoid) return;
    s.xoAvoid = { id: v.id, name: v.name, prev: s.targetDepth, at: s.clock };
    if (room) s.targetDepth = Math.max(s.targetDepth, safe);
    else { const away = Math.atan2((s.lon - p.lon) * SK, s.lat - p.lat) * 180 / Math.PI; sim.setHeading && sim.setHeading(((away % 360) + 360) % 360); }
    sim.emit('xo-avoid', { name: v.name, deep: room, depth: safe });
  } else if (!v.closeSaid) { v.closeSaid = true; say('helm', `Captain, ${v.name} is closing, under half a mile, and we are shallow enough to hit her. Recommend we go deeper${room ? `: ${safe} metres clears her keel` : ', or turn away: the floor is too close to dive'}.`, 'error', { notice: 'COLLISION RISK' }); }
}
function collide(v, p) {
  const s = sim.s, kt = Math.max(s.speed, 1); v.hitAt = s.clock;
  sim.hurt(kt, 'ship');
  const sinks = v.size <= 1 && s.speed >= 3;
  say('helm', sinks ? `Collision! We have struck ${v.name}, Captain. She is going down.` : `Collision, Captain! We have hit ${v.name}. Checking the hull.`, 'error', { notice: 'COLLISION' });
  const rec = { id: v.id, name: v.name, label: v.label, lat: +p.lat.toFixed(4), lon: +p.lon.toFixed(4), at: s.clock, sunk: sinks, crew: Math.max(2, (v.size + 1) * 4), searched: false };
  gameState.updateProperty('world.collisions', [...(gameState.getProperty('world.collisions') || []), rec]);   // the crew know what happened (crew dialogue, search and rescue)
  sim.emit('collision', rec);
  if (sinks) sink(v, p);
}
/** The latest collision whose site has not been searched yet (for search and rescue). */
export const unsearchedCollision = () => (gameState.getProperty('world.collisions') || []).filter((r) => r.sunk && !r.searched).pop() || null;
export const collisionById = (id) => (gameState.getProperty('world.collisions') || []).find((r) => r.id === id) || null;
export function markSearched(id, found) { gameState.updateProperty('world.collisions', (gameState.getProperty('world.collisions') || []).map((r) => (r.id === id ? { ...r, searched: true, found } : r))); }
function sink(v, p) {
  traffic.sunk.add(v.id); gameState.updateProperty('world.sunk', [...traffic.sunk]); sim.emit('ship-sunk', { id: v.id, name: v.name });
  const w = { id: v.id, name: `Wreck of ${v.name}`, lat: +p.lat.toFixed(4), lon: +p.lon.toFixed(4), text: `The ${v.label.toLowerCase()} ${v.name}, sunk in a collision with the Aqua Nova.` };
  gameState.updateProperty('world.wrecks', [...(gameState.getProperty('world.wrecks') || []), w]);
  sim.s.pois.push({ id: sim.s.pois.length, type: 'wreck', name: w.name, text: w.text, lat: w.lat, lon: w.lon, sunkId: v.id });
  sim.touch();
  setTimeout(() => say('security', `Captain, ${v.name} is going down and there will be people in the water. The Tern is ready for search and rescue: give me the order and I will take her out. Dr. Patel is getting the sick bay ready.`, 'mission', { notice: 'SURVIVORS?' }), 3000);
}

// ---- what the rest of the game sees ----
/** Start a sensor sweep on a ship inside the sweep range. It identifies the ship a few seconds later. */
export function sweep(v) { const sn = traffic.cfg.sensing, a = traffic.active.find((x) => x.v === v); if (!a || a.nm > sweepNm(v)) return false; v.sweepAt = sim.s.clock + sn.sweep_s; return true; }
export const canSweep = (a) => a.nm <= sweepNm(a.v);
export const seen = () => traffic.active.filter((a) => a.shown);
/** For the charts: what is heard now, and what was heard in the last CHART_HOLD_S (stale: drawn faded at its last bearing or fix). */
export const CHART_HOLD_S = 300;   // (the real value is sensing.stale_hold_s; owner, 2026-12-10: 5 minutes, the same on the lists and the chart)
/** How far a ship we lost could have gone: the error of its last known position grows at its top speed (1.2 x its speed, as in the match chance), nm. With its course and speed
 *  known (DR_GROW) the error grows much slower, because the track is carried forward. */
export const staleGrowNm = (v, ageS, dr = false) => (sogKt(v) * (dr ? DR_GROW : 1.2) * Math.max(0, ageS)) / 3600;
export const DR_GROW = 0.3;   // dead reckoning: the uncertainty of a carried-forward track grows at 0.3 x its speed (a turn or a change of speed is the risk)
/** A lost contact's last fix carried forward (owner, 2026-12-10, B-007: dead reckoning, "done realistically"). If its course was known (a fix with a heading: AIS, a scan, a camera,
 *  sight) it is carried on that course at its speed, and the error grows slowly. A ship that was reacting to us (v.dyn) or whose course was never known keeps its last place and the
 *  error grows at top speed. Any sensor hit inside the area is the same track (step(): lostArea). */
/** Her top speed: the fastest of her kind's cruising range, 1.5 times for flank. */
export const maxKtOf = (v) => { const k = traffic.cfg && traffic.cfg.kinds && traffic.cfg.kinds[v.kind], hi = k && k.kt ? k.kt[1] : v.kt; return Math.max(v.kt || 0, hi || 0) * 1.5; };
export const stalePos = (pos, v, ageS, man = false) => {
  if (!pos) return pos;
  const age = Math.max(0, ageS), dr = pos.hdg != null && !man && sogKt(v) > 0.2, nm = dr ? (sogKt(v) * age) / 3600 : 0, h = ((pos.hdg || 0) * Math.PI) / 180, k = Math.max(0.2, Math.cos((pos.lat * Math.PI) / 180));
  return { ...pos, lat: pos.lat + (Math.cos(h) * nm) / NM, lon: pos.lon + (Math.sin(h) * nm) / (NM * k), err: (pos.err || 0) + staleGrowNm(v, age, dr), worst: (pos.err || 0) + (maxKtOf(v) * age) / 3600, stale: true, dr };   // worst: the outer limit of the area, if she went to flank speed at once (B-044)
};
/** Where a ship heard before could be now: its last fix carried forward and the error circle. Needs v.heardAt and v.heardPos. */
export const lostArea = (v, now) => { const h = v.heardPos; return stalePos({ lat: h.lat, lon: h.lon, err: h.err || 0, hdg: h.hdg != null ? h.hdg : null }, v, now - v.heardAt, !!h.man); };
export const chartShips = () => { const now = sim.s.clock; return [...traffic.recent.values()].map((x) => { let e = x.at >= now - 1e-6 ? x.a : { ...x.a, stale: true, ageS: now - x.at, pos: stalePos(x.a.pos, x.a.v, now - x.at, x.a.man) }; if (!e.pos && traffic.tmaOf) { const t = traffic.tmaOf('ship:' + e.v.id); if (t) e = { ...e, pos: t }; }
    if (traffic.anchorOf) { const q = traffic.anchorOf(e.v, e.pos, !!e.stale); if (q && q !== e.pos) e = { ...e, pos: q }; }   // a track that had a fix is carried forward, not thrown to a rough estimate (B-044)
    //   the TMA estimate is this contact's place on the chart as on the SNR page
    e.rec = recordOf(e, traffic.trackOf ? traffic.trackOf('ship:' + e.v.id) : null); { const hi = sim.helperInfo ? sim.helperInfo() : null; e.rec.assist = hi && String(hi.id) === String(e.v.id) ? { phase: hi.phase, etaS: hi.etaS, until: hi.until } : null; } e.rec.stored = (traffic.storedOf && traffic.storedOf('ship:' + e.v.id)) || null; e.rec.delivered = e.report ? { by: e.report.by, at: e.report.at, delayS: e.report.delayS } : null; e.rec.late = e.rec.delivered ? e.rec.delivered.delayS : 0; return e; }); };   // each entry carries the shared record `rec` (contactRecord.js): the same icon, class, place and vector as the SNR contact
/** Contacts with a position the player may use (AIS, a fix, or seen by eye). */
export const plotted = () => traffic.active.filter((a) => a.shown && a.pos);
/** While only AIS has told us who she is (owner backlog T-10), what she broadcasts: the honest identity of a spoofer. Null once a real source (sight, a camera, her screw, a scan or a sweep) has identified her. */
export const declaredAs = (v) => (v.aisFake && !v.identReal ? v.aisFake : null);
/** The name shown for an identified vessel. */
export const idName = (v) => (declaredAs(v) || v).name;
export const probName = (v) => `Probable: ${v.name} (${Math.round(v.prob * 100)}%)`;
export const shownName = (a) => (a.v.ident ? idName(a.v) : a.v.prob ? probName(a.v) : 'Unidentified contact');
/** Vessels in the bubble that can be hailed on VHF (for the Comms scan and hail). */
export const hailContacts = () => traffic.active.filter((a) => !(a.v.depth > 15) && !a.v.falseContact).map((a) => ({ id: 'ship-' + a.v.id, kind: 'ship', name: a.v.name, band: 'VHF', mhz: a.v.mhz, lat: a.lat, lon: a.lon, range: 30, reply: replyOf(a.v), vessel: a.v }));
export function replyOf(v) {
  const h = traffic.cfg.hail, name = v.name;
  const list = v.kind === 'raider' ? h[v.boldness >= 0.5 ? 'raider_bold' : 'raider_timid'] : v.kind === 'poacher' ? h[v.boldness >= 0.25 ? 'poacher_bold' : 'poacher_timid'] : h[v.kind] || ['{name}. Copy, Aqua Nova.'];
  return list[v.reply % list.length].replace('{name}', name);
}
sim.afterStep = sim.afterStep || []; sim.afterStep.unshift(step);   // first: everything after it (sonar.js, defense.js) sees this frame's contacts, not the last frame's (T-05)

// Everyone hears an active ping (owner, 2026-11-27). Poachers inside PING_SPOOK_NM run from us; other hostiles inside PING_HEARD_NM come to look.
// Alex says so when he can see it happen (the vessel is on our sonar and identified).
export const AURA_CLOSE_NM = 0.5;   // an AURA this close hears any vessel, however quiet
export const PING_SPOOK_NM = 24, PING_HEARD_NM = 36, DIRECTED_GAIN = 3, FOCUS_IN = 1.6, FOCUS_OUT = 0.6;
// A directed ping is heard only by ships inside its beam (a little further than an all-round ping). A full map sweep is loud too (owner, 2026-11-29).
sim.on((type, data) => {
  if ((type !== 'sonar-ping' && type !== 'map-sweep' && type !== 'aura-ping' && type !== 'cruise-noise') || !traffic.ready) return;
  const cruise = type === 'cruise-noise';   // a noisy super cruise (sim.js): the ship at half ping range, an AURA at a quarter
  const aura = type === 'aura-ping' || (cruise && data.aura != null);   // from an AURA: where the AURA is, and no report of it
  const beam = type === 'sonar-ping' && data && data.beam != null ? data.beam : null, far = cruise ? data.far : aura ? 0.5 : beam != null ? 1.25 : 1;
  const s = cruise || aura || (data && data.lat != null) ? { lat: data.lat, lon: data.lon } : sim.s, now = sim.s.clock;   // an AURA's active ping comes from the AURA
  for (const v of allVessels()) {
    if (v.stance !== 'hostile' || traffic.sunk.has(v.id) || traffic.disabled.has(v.id)) continue;
    const p = v.dyn || posAt(v, now), d = dist(s, p), poacher = v.kind === 'poacher';
    if (beam != null && Math.abs(((((Math.atan2((p.lon - s.lon) * SK, p.lat - s.lat) * 180) / Math.PI + 360) % 360) - beam + 540) % 360 - 180) > 20) continue;   // outside the directed beam: did not hear it
    if (poacher ? d > PING_SPOOK_NM * far : d > PING_HEARD_NM * far) continue;
    if (!v.dyn) v.dyn = { lat: p.lat, lon: p.lon, hdg: p.hdg };
    const was = poacher ? v.spooked : v.drawn; if (poacher) v.spooked = true; else v.drawn = true;
    const a = traffic.active.find((x) => x.v === v);
    if (!was && a && a.shown && v.ident && !aura) { const bb = String(Math.round(a.brg)).padStart(3, '0');
      say('sensors', poacher ? `The ${v.label.toLowerCase()} bearing ${bb} heard ${cruise ? 'us go by in super cruise' : 'our ping'}, Captain. She is running.` : `Captain, the ${v.label.toLowerCase()} bearing ${bb} heard ${cruise ? 'us go by in super cruise' : 'our ping'}. She has turned toward us.`, poacher ? '' : 'mission', { notice: poacher ? 'POACHER RUNNING' : 'HOSTILE CLOSING' }); }
  }
});
sim.traffic = traffic;
