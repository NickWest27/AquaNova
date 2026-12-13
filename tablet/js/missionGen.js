// Generated missions (phase 1: Unknown contact and Site survey). Design: project doc MISSION_GENERATOR.md.
// A recipe becomes the same JSON the mission manager already runs. This module adds what the manager lacks:
// offers (accept-by time, optional deadline), a 0-12 h timer after a report, "request new orders", decline/expire/quit with
// consequences, a route-time check (super cruise on deep legs), scripted vessels, and reputation outcomes.
// State lives in `mission.gen` (saved): { n, nextAt, offer, active, defs, vessels, mem, done }. Times are game seconds.
import { earn, money, funds, OUTCOME_PAY, QUIT_FINE } from './economy.js';
import { sim, toward, clockText, SUPER_KT, MAX_KT } from './sim.js';
import { seafloor } from './seafloor.js';
import { traffic } from './traffic.js';
import { gameState } from './persist.js';
import { line as crewLine } from './crewLines.js';
import { applyOutcome, rep, enemyDock } from './reputation.js';
import { shuttle, bay, aboard, dockList, SHUTTLE_SEATS, SHUTTLE_KT } from './bayops.js';
import { bestSource, canTransmit, LINKS, SOURCES } from './commsModel.js';
import { say } from './notify.js';
import { launchTern, orderTern } from './tern.js';
import { fill } from './player.js';
import { project } from './plotmath.js';
import missionManager from '../../game/systems/missionManager.js';
const slugSite = (n) => String(n || 'Open water').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');   // the same as science.js slug

const KEY = 'mission.gen', H = 3600, MAX_TIMER_H = 12, SUPER_MIN_FLOOR = 120;
let P = null;
const mulberry = (a) => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (rng, a) => a[Math.floor(rng() * a.length)];
const st = () => { let g = gameState.getProperty(KEY); if (!g) { g = { n: 0, nextAt: null, offer: null, active: null, defs: {}, vessels: [], mem: {}, done: [] }; gameState.updateProperty(KEY, g); } return g; };
const save = (g) => gameState.updateProperty(KEY, g);
const prop = (id, k, v) => gameState.updateProperty(`${KEY}Flags.${id}.${k}`, v);
const flag = (id, k) => (gameState.getProperty(`${KEY}Flags.${id}`) || {})[k];

export async function loadPhrases() { if (!P) P = await fetch(new URL('../../data/gen/phrases.json', import.meta.url)).then((r) => r.json()); return P; }

// ---------- facts ----------
const DIRS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const compass = (b) => DIRS[Math.round(b / 45) % 8];
const nearPlace = (p) => { let best = null, bd = 1e9; for (const q of sim.s.pois) { if (q.type === 'dock') continue; const d = toward(q, p).nm; if (d < bd) { bd = d; best = q; } } return best && bd < 40 ? best : null; };
const placeName = (p, poi) => (poi ? poi.name : `the water ${Math.round(toward(sim.s, p).nm)} nm out`);

/** Hours to sail from the ship to a point: legs planned round land, super cruise (100 kt) where the floor is 120 m or more, 14 kt on the shelf. Null when no safe way exists. */
export function routeHours(to, from = sim.s) {
  const route = seafloor.ready ? sim.routeTo(to) : null; if (!route) return null;
  const pts = [{ lat: from.lat, lon: from.lon }, ...route]; if (!route.length || route[route.length - 1] !== to) pts.push({ lat: to.lat, lon: to.lon });
  let h = 0, engaged = false;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], nm = toward(a, b).nm, n = Math.max(1, Math.ceil(nm));
    for (let k = 0; k < n; k++) {
      const f = (k + 0.5) / n, fl = seafloor.depthAt(a.lat + (b.lat - a.lat) * f, a.lon + (b.lon - a.lon) * f), fast = fl != null && fl >= SUPER_MIN_FLOOR;
      h += (nm / n) / (fast ? SUPER_KT : MAX_KT); engaged = engaged || fast;
    }
  }
  return h * 1.15 + 0.1 + (engaged ? 0.1 : 0);    // a margin, and a few minutes to engage and drop out of super cruise
}

// ---------- where: positions are given the way a real report gives them, and the Captain plots them ----------
const dm = (v, hemi) => { const a = Math.abs(v), d = Math.floor(a), m = Math.round((a - d) * 600) / 10; return `${String(m >= 60 ? d + 1 : d).padStart(hemi === 'N' || hemi === 'S' ? 2 : 3, '0')}°${(m >= 60 ? 0 : m).toFixed(1).padStart(4, '0')}'${hemi}`; };
export const fmtPos = (p) => `${dm(p.lat, p.lat >= 0 ? 'N' : 'S')} ${dm(p.lon, p.lon >= 0 ? 'E' : 'W')}`;
/** A position as lat/long, or as a bearing and distance from a known place. The target is the rounded point, so the report is exact. */
function describeLoc(rng, p, { bearing = true } = {}) {
  const ref = bearing ? sim.s.pois.filter((q) => q.type !== 'dock' && q.type !== 'hideout' && toward(q, p).nm <= 60 && toward(q, p).nm >= 4).sort((a, b) => toward(a, p).nm - toward(b, p).nm)[0] : null;
  if (ref && rng() < 0.5) {
    const t = toward(ref, p), brg = Math.round(t.brg), nm = Math.round(t.nm * 10) / 10, q = project(ref, brg, nm);
    return { p: q, text: `on a bearing of ${String(brg).padStart(3, '0')}° true, ${nm.toFixed(1)} nm from ${ref.name}`, short: `${String(brg).padStart(3, '0')}° true, ${nm.toFixed(1)} nm from ${ref.name}`, how: 'bearing' };
  }
  const q = { lat: Math.round(p.lat * 600) / 600, lon: Math.round(p.lon * 600) / 600 };
  return { p: q, text: `at ${fmtPos(q)}`, short: fmtPos(q), how: 'latlon' };
}

// ---------- briefing ----------
const take = (g, rng, pool, vars) => {
  const list = P.pools[pool]; if (!list) return '';
  const used = g.mem[pool] || [], fresh = list.map((_, i) => i).filter((i) => !used.includes(i)), i = pick(rng, fresh.length ? fresh : list.map((_, j) => j));
  g.mem[pool] = [...used, i].slice(-Math.min(10, list.length - 1 || 1));
  return list[i].replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
};

// ---------- recipes ----------
const REASONS = {
  adrift: { kind: 'trawler', ais: false, minNm: 30, maxNm: 220 },
  lost_survey: { kind: 'research', ais: false, minNm: 30, maxNm: 260 },
  poaching: { kind: 'poacher', ais: false, minNm: 20, maxNm: 260, sanctuary: true },
  // A distress call: inside 300 nm. `n` survivors, `win` hours they can hold once rescue starts, `mode` how the Tern reaches them:
  // 'surface' = surfaced and alongside; 'dock' = at the submarine's depth and mated to her hatch.
  sinking: { kind: 'yacht', ais: false, minNm: 40, maxNm: 300, distress: true, n: [3, 4], win: 1, mode: 'surface' },
  survivors: { kind: 'trawler', ais: false, minNm: 40, maxNm: 300, distress: true, n: [3, 6], win: 2, mode: 'surface' },
  disabled_ship: { kind: 'cargo', ais: false, minNm: 40, maxNm: 300, distress: true, n: [8, 12], win: 4, mode: 'surface' },
  disabled_sub: { kind: 'research', ais: false, minNm: 40, maxNm: 300, distress: true, n: [6, 10], win: 3, mode: 'dock', minDepth: 80, maxDepth: 600, sub: true },
};
/** A free sea spot: charted, deep enough, with a safe route and a travel time that fits `maxH`. */
function findSpot(rng, { minNm, maxNm, minDepth = 40, maxDepth = 1e9, maxH = 8 }) {
  const s = sim.s;
  for (let t = 0; t < 40; t++) {
    const d = minNm + rng() * (maxNm - minNm), a = rng() * Math.PI * 2;
    const p = { lat: s.lat + (Math.cos(a) * d) / 60, lon: s.lon + (Math.sin(a) * d) / (60 * Math.cos((s.lat * Math.PI) / 180)) };
    const fl = seafloor.depthAt(p.lat, p.lon); if (fl == null || fl < minDepth || fl > maxDepth || !seafloor.inside(p.lat, p.lon)) continue;
    const h = routeHours(p); if (h == null || h > maxH) continue;
    return { p, hours: h };
  }
  return null;
}
function findSite(rng, maxH) {
  const sites = sim.s.pois.filter((q) => q.type !== 'dock' && q.type !== 'hideout' && q.type !== 'sanctuary' && toward(sim.s, q).nm > 5), order = sites.map((q) => ({ q, r: rng() })).sort((a, b) => a.r - b.r);
  for (const { q } of order.slice(0, 10)) { const h = routeHours(q); if (h != null && h <= maxH) return { q, hours: h }; }
  return null;
}

/** Build one offer from a seed. Returns { def, offer } or null when nothing valid was found. */
export function generate(seed, { type, compulsory, distress, reason: forced } = {}) {
  const g = st(), rng = mulberry(seed), s = sim.s, now = s.clock;
  type = distress ? 'contact' : (type || pick(rng, ['contact', 'survey', 'patrol', 'mapping']));   // mapping: a seabed survey (survey.js), 2026-11-26
  const id = `gen_${g.n + 1}`, vars = { captain: fill('{captain}') };
  let spot, poi = null, reason = null, urgency = 'routine', route = 0, req;
  if (type === 'contact') {
    reason = forced || pick(rng, Object.keys(REASONS).filter((k) => !!REASONS[k].distress === !!distress)); const R = REASONS[reason]; urgency = distress ? 'distress' : 'priority';
    if (R.sanctuary) { const sa = s.pois.filter((q) => q.type === 'sanctuary'); if (!sa.length) return null; poi = pick(rng, sa); const h = routeHours(poi); if (h == null || h > 7) return null; spot = { p: { lat: poi.lat + (rng() - 0.5) * 0.04, lon: poi.lon + (rng() - 0.5) * 0.04 }, hours: h }; }
    else spot = findSpot(rng, { ...R, maxH: distress ? 5 : 6 });
    if (!spot) return null; if (!poi) poi = nearPlace(spot.p);
    req = R.distress ? 'coastguard' : reason === 'poaching' ? 'fisheries' : reason === 'adrift' ? 'harbour' : 'oera_ops';
  } else if (type === 'patrol') {
    const sa = s.pois.filter((q) => q.type === 'sanctuary'); if (!sa.length) return null; poi = pick(rng, sa); const h = routeHours(poi); if (h == null || h > 8) return null;
    spot = { p: { lat: poi.lat, lon: poi.lon }, hours: h }; req = pick(rng, ['fisheries', 'oera_ops']); reason = 'patrol';
  } else {
    const site = findSite(rng, 9); if (!site) return null; poi = site.q; spot = { p: { lat: poi.lat, lon: poi.lon }, hours: site.hours }; req = pick(rng, ['oera_ops', 'university']);
  }
  route = spot.hours; const R = P.requesters[req], comp = compulsory != null ? compulsory : (R.compulsory && (type === 'survey' || type === 'patrol' || type === 'mapping') ? rng() < 0.5 : R.compulsory);
  const loc = type === 'contact' && reason !== 'poaching' ? describeLoc(rng, spot.p) : describeLoc(rng, spot.p, { bearing: false }); if (type === 'contact' && reason !== 'poaching') spot.p = loc.p;
  const b = toward(s, spot.p), place = type === 'contact' && reason !== 'poaching' ? (poi ? `${poi.name}` : 'open water') : poi.name;
  const durH = type === 'patrol' ? pick(rng, [12, 24]) : 0, expiresH = distress ? 0.5 : type === 'patrol' ? 3 : type === 'contact' ? 1 + Math.floor(rng() * 2) : 12, deadlineH = distress ? Math.ceil((expiresH + route * 1.25 + 0.25) * 2) / 2 : type === 'contact' ? Math.ceil((expiresH + route * 1.6 + 1) * 2) / 2 : null;
  Object.assign(vars, { where: loc.text, duration: `${durH} hours`, place, nm: Math.round(b.nm), dir: compass(b.brg), hours: deadlineH && `${deadlineH} hours`, expires: expiresH < 1 ? `${expiresH * 60} minutes` : `${expiresH} hour${expiresH > 1 ? 's' : ''}` });
  const text = [take(g, rng, `open.${req}`, vars), '',
    take(g, rng, type === 'contact' ? `situation.contact.${reason}` : type === 'patrol' ? 'situation.patrol' : type === 'mapping' ? 'situation.mapping' : 'situation.survey', vars),
    take(g, rng, type === 'contact' ? `ask.contact.${reason}` : type === 'patrol' ? 'ask.patrol' : type === 'mapping' ? 'ask.mapping' : 'ask.survey', vars), '',
    take(g, rng, distress ? 'time.distress' : type === 'patrol' ? 'time.patrol' : deadlineH ? 'time.deadline' : 'time.soft', vars), take(g, rng, distress ? 'limit.distress' : 'limit.expires', vars),
    ...(distress ? [] : [take(g, rng, comp ? 'limit.compulsory' : 'limit.optional', vars)]), '', take(g, rng, `close.${req}`, vars), '', R.sign].join('\n');
  let facts = `Reported position: ${loc.short}${type === 'survey' || type === 'patrol' || type === 'mapping' ? ' (centre of the area)' : ''}. ${loc.how === 'bearing' ? 'Plot it from that place with a bearing and distance on the course page' : 'Enter it as a waypoint on the course page'}, then navigate there yourself. Travel about ${route < 1 ? Math.round(route * 60) + ' minutes' : route.toFixed(1) + ' hours'} by the planned route.`;
  const name = type === 'patrol' ? `Patrol: ${poi.name}` : type === 'contact' ? { adrift: 'Vessel in trouble', lost_survey: 'Silent survey ship', poaching: 'Poachers in the closed area', patrol: `Patrol: ${poi && poi.name}`, sinking: 'MAYDAY: yacht sinking', survivors: 'MAYDAY: survivors in a raft', disabled_ship: 'MAYDAY: disabled ship', disabled_sub: 'MAYDAY: submarine on the bottom' }[reason] : type === 'mapping' ? `Seabed survey: ${poi.name}` : `Survey: ${poi.name}`;
  const objectives = type === 'patrol' ? [
    { id: 'arrive', description: `Enter the patrol area round ${poi.name} (${fmtPos(spot.p)})`, required: true, triggers: [{ type: 'property_at_least', property: `${KEY}Flags.${id}.inside`, value: 1 }] },
    { id: 'watch', description: 'Stay on station until the window ends', required: true, after: 'arrive', triggers: [{ type: 'property_at_least', property: `${KEY}Flags.${id}.served`, value: 1 }] },
    { id: 'contact', description: 'Identify any vessel working the area (scan, sweep or hail)', required: false, triggers: [{ type: 'property_at_least', property: `${KEY}Flags.${id}.ident`, value: 1 }],
      onComplete: [{ type: 'aria_decision', id: `${id}_d`, text: P.decisions.poaching.text, options: P.decisions.poaching.options.map((o) => ({ id: o.id, label: o.label, reply: o.reply, actions: [{ type: 'set_property', property: `${KEY}Flags.${id}.outcome`, value: o.outcome }] })) }] },
    { id: 'report', description: `Send your ${REPORT_NAME.position} from Comms (ask Nicole)`, required: true, after: 'watch', triggers: [{ type: 'report_sent' }] },
  ] : type === 'contact' ? [
    { id: 'go', description: `Reach the reported position (${loc.text}) and close on the contact`, required: true, triggers: [{ type: 'property_at_least', property: `${KEY}Flags.${id}.near`, value: 1 }] },
    { id: 'identify', description: 'Identify the vessel: scan it, sweep it or hail it', required: true, after: 'go', triggers: [{ type: 'property_at_least', property: `${KEY}Flags.${id}.ident`, value: 1 }],
      onComplete: [{ type: 'aria_decision', id: `${id}_d`, text: P.decisions[reason].text, options: P.decisions[reason].options.map((o) => ({ id: o.id, label: o.label, reply: o.reply, actions: [{ type: 'set_property', property: `${KEY}Flags.${id}.outcome`, value: o.outcome },
        ...(REASONS[reason].distress ? [{ type: 'set_property', property: `${KEY}Flags.${id}.${o.id === 'assist' ? 'rescue_start' : 'rescued'}`, value: 1 }] : [{ type: 'set_property', property: `${KEY}Flags.${id}.${o.id === 'assist' ? 'assist_start' : 'assisted'}`, value: 1 }])] })) }] },
    { id: 'decide', description: 'Decide how to handle the vessel', required: true, after: 'identify', triggers: [{ type: 'decision_made', decisionId: `${id}_d` }] },
    ...(REASONS[reason].distress ? [{ id: 'rescue', description: REASONS[reason].mode === 'dock' ? 'Take the crew off: dive the Tern to her depth, dock at her hatch, ferry them to the Aqua Nova or a friendly dock' : 'Take the crew off: bring the Tern up alongside, surfaced, and ferry them to the Aqua Nova or a friendly dock', required: true, after: 'decide', triggers: [{ type: 'property_at_least', property: `${KEY}Flags.${id}.rescued`, value: 1 }] }] : []),
    ...(!REASONS[reason].distress ? [{ id: 'assist', description: 'If you help her: the Tern takes the repair crew across, and comes home', required: true, after: 'decide', triggers: [{ type: 'property_at_least', property: `${KEY}Flags.${id}.assisted`, value: 1 }] }] : []),
    { id: 'report', description: `Send your ${REPORT_NAME.action} to the requester from Comms (ask Nicole)`, required: true, after: REASONS[reason].distress ? 'rescue' : 'assist', triggers: [{ type: 'report_sent' }] },
  ] : type === 'mapping' ? [
    { id: 'go', description: `Go to ${poi.name} (${fmtPos(spot.p)})`, required: true, triggers: [{ type: 'location_enter', location: poi.name.toLowerCase() }] },
    { id: 'survey', description: 'Survey the site: hold station there and tap MAPPING, then Active survey, on the SONAR page (30 minutes)', required: true, after: 'go', triggers: [{ type: 'property_at_least', property: `mission.surveyed.p${poi.id}`, value: 99999 }] },   // value set at acceptance (count + 1)
    { id: 'report', description: `Send your ${REPORT_NAME.science} on the survey from Comms (ask Nicole)`, required: true, after: 'survey', triggers: [{ type: 'report_sent' }] },
  ] : [
    { id: 'go', description: `Go to ${poi.name} (${fmtPos(spot.p)})`, required: true, triggers: [{ type: 'location_enter', location: poi.name.toLowerCase() }] },
    { id: 'analyse', description: 'Take a sample there and analyse it in the Science Lab', required: true, after: 'go', triggers: [{ type: 'property_at_least', property: `mission.science.stats.an_${slugSite(poi.name)}`, value: 99999 }] },   // an analysis of a sample FROM THIS SITE (owner, 2026-12-02: any analysis anywhere used to count)   // value set at acceptance (baseline + 1)
    { id: 'report', description: `Send your ${REPORT_NAME.science} on your findings from Comms (ask Nicole)`, required: true, after: 'analyse', triggers: [{ type: 'report_sent' }] },
  ];
  // contract money (owner, 2026-11-30): by type, more for priority and distress, a little more for a long way out; scaled by the outcome at the end
  const pay = Math.round(((type === 'patrol' ? 90000 : type === 'contact' ? 70000 : 60000) * (urgency === 'priority' ? 1.3 : 1) * (distress ? 1.25 : 1) + Math.min(40000, route * 2000)) / 5000) * 5000;
  facts += `\nContract: ${money(pay)} on a good result; less for a poor one.`;
  const def = { id, name, description: facts, category: 'generated', priority: urgency === 'priority' ? 'high' : 'normal', autoStart: false, prerequisites: [], objectives, onComplete: [],
    gen: { pay, type, reason, urgency, compulsory: comp, requester: req, faction: req === 'fisheries' || req === 'harbour' || req === 'coastguard' ? 'civil' : 'oera', target: spot.p, place, routeH: +route.toFixed(2), seed, durH, area: type === 'patrol' ? { name: poi.name, lat: poi.lat, lon: poi.lon, radius: poi.radius || 10 } : null } };
  const offer = { id, expiresH, deadlineH, durH, routeH: route, delivered: false, offeredAt: null, expiresAt: null, deadlineAt: null };
  // the letter is the story and what you need to decide (where, how far, the pay); how to do it is in PED > Missions and the task steps (owner, 2026-12-02)
  const brief = `Position: ${loc.short}${type === 'survey' || type === 'patrol' || type === 'mapping' ? ' (centre of the area)' : ''}, about ${route < 1 ? Math.round(route * 60) + ' minutes' : route.toFixed(1) + ' hours'} away.\nContract: ${money(pay)} on a good result; less for a poor one.`;
  const message = { id: `offer-${id}`, from: R.from, subject: distress ? name : `${comp ? 'Orders' : 'Request'}: ${name}`, text: text + '\n\n' + brief, missionId: id, offer: true, compulsory: comp };
  return { def, offer, message, vessel: type === 'contact' ? makeVessel(id, reason, spot.p, rng) : null };
}

function makeVessel(id, reason, p, rng) {
  const R = REASONS[reason], k = traffic.cfg.kinds[R.kind], fac = (sim.world.factions || {})[k.faction] || {}, still = reason !== 'poaching';
  const off = { lat: p.lat + 0.004, lon: p.lon + 0.004 }, nn = R.n ? R.n[0] + Math.floor(rng() * (R.n[1] - R.n[0] + 1)) : 0;
  return { id: `s:${id}`, scripted: true, mission: id, kind: R.kind, faction: k.faction, factionName: fac.name || k.faction, stance: reason === 'poaching' ? 'hostile' : 'neutral', label: k.label, size: k.size,
    kt: still ? 0 : 2, A: { ...p }, B: still ? { ...p } : off, L: 0.4, phase: 0, boldness: 0, ais: false, bias: (rng() - 0.5) * 2, name: reason === 'poaching' ? 'Unmarked trawler' : reason === 'sinking' ? 'MY ' + pick(rng, ['Second Wind', 'Reverie', 'Idle Hours']) : reason === 'survivors' ? 'Life raft' : reason === 'disabled_ship' ? 'MV ' + pick(rng, ['Northern Light', 'Cape Resolve', 'Tidewater Spirit']) : reason === 'disabled_sub' ? 'DSV ' + pick(rng, ['Nautilus II', 'Deepwatch', 'Pelagia']) : reason === 'adrift' ? 'F/V ' + pick(rng, ['Marion K', 'Dawn Patrol', 'Two Sisters']) : 'RV ' + pick(rng, ['Calypso II', 'Meridian Star', 'Kestrel']),
    casualty: R.distress ? { n: nn, mode: R.mode, depth: R.sub ? Math.round(seafloor.depthAt(p.lat, p.lon) || 0) : 0, winH: R.win, waiting: nn, aboard: 0, saved: 0, lost: 0, started: false, endsAt: null, alongside: 0, last: null } : null, mhz: +(156 + 0.025 * Math.floor(rng() * 240)).toFixed(3), reply: Math.floor(rng() * 1000), ident: false, alerted: false, dyn: null, hitAt: -1e9 };
}

// ---------- offers ----------
const mail = (m) => missionManager.sendMessage(m);
const activeGen = () => { const g = st(); return g.active; };
export const hasActive = () => !!activeGen();
export const activeDef = () => { const g = st(); return g.active ? g.defs[g.active] : null; };
export const pendingOffer = () => st().offer;
export const isGenerated = (id) => !!st().defs[id];

export function makeOffer(opts = {}) {
  const g = st(); if (g.offer || (g.active && !opts.distress)) return null;   // a distress call can arrive during a mission
  for (let tries = 0; tries < 16; tries++) {
    const r = generate((Math.floor(Math.random() * 2e9) ^ (g.n * 7919)) >>> 0, opts); if (!r) continue;
    if (opts.distress) r.def.gen.distress = true;
    g.n++; g.defs[r.def.id] = r.def; g.offer = r.offer; g.held = r.message; g.nextAt = null; if (r.vessel) g.pendingVessel = r.vessel;
    missionManager.missions.set(r.def.id, r.def);
    if (opts.distress) {   // a distress call is heard on any band: Nicole tells the Captain, and the offer arrives without a link
      r.offer.distress = true;
      say('comms', `Captain, I am picking up a distress call. I recommend we re-establish communications.`, 'mission', { notice: 'DISTRESS CALL' });
      deliver(g);
    } else save(g);
    return r;
  }
  g.nextAt = sim.s.clock + 1800; save(g);   // nothing valid here: try again in half an hour of game time
  return null;
}
/** Accept the pending offer: place the contact, set the survey baseline, start the mission. */
export function acceptOffer(id) {
  const g = st(); if (!g.offer || g.offer.id !== id || !g.offer.delivered) return false;
  if (g.active) { if (!g.defs[id].gen.distress) return false; finish(g.active, 'quit', { forced: true, key: 'quit_distress' }); }   // a distress call outranks any mission: break away, no penalty
  const def = g.defs[id];
  if (def.gen.type === 'survey') { const o = def.objectives.find((x) => x.id === 'analyse'), base = Number(gameState.getProperty(o.triggers[0].property)) || 0; o.triggers[0].value = base + 1; }
  if (def.gen.type === 'mapping') { const o = def.objectives.find((x) => x.id === 'survey'), prop = o.triggers[0].property; o.triggers[0].value = (Number(gameState.getProperty(prop)) || 0) + 1; }   // a fresh survey, not an old one
  if (g.pendingVessel) { g.vessels = [...g.vessels, g.pendingVessel]; traffic.scripted = g.vessels; delete g.pendingVessel; traffic.candKey = ''; }
  if (def.gen.type === 'patrol') {
    const o = g.offer, a = def.gen.area; g.patrol = { id, name: a.name, lat: a.lat, lon: a.lon, radius: a.radius, from: o.startAt, to: o.endAt, inside: 0, last: null, spawnAt: o.startAt + (1 + Math.random() * 2) * H, spawned: false };
    def.objectives.find((x) => x.id === 'watch').description = `Stay on station in ${a.name} from ${clockText(o.startAt)} until ${clockText(o.endAt)}`;
    def.objectives.find((x) => x.id === 'arrive').description = `Enter the patrol area (the box ${a.radius * 2} nm across round ${a.name}) before ${clockText(o.startAt)}`;
    sim.tempAOs = [{ id, name: a.name, lat: a.lat, lon: a.lon, radius: a.radius, from: o.startAt, to: o.endAt }];
  }
  if (def.gen.type === 'contact' && !def.gen.distress && g.offer.deadlineAt) {   // late arrival pays less (owner, 2026-12-10): the last quarter of the window, acceptance to the deadline, pays a quarter
    const now = sim.s.clock, lateFrom = now + LATE_FROM * (g.offer.deadlineAt - now); def.gen.lateFrom = lateFrom;
    const go = def.objectives.find((x) => x.id === 'go'); if (go) go.description = `${go.description.replace(/ and close on the contact$/, '')}: ${(P.late && P.late.objective || 'by {late} for the full fee, and by {deadline} at the latest').replace(/\{(late|deadline)\}/g, (m, k) => clockText(k === 'late' ? lateFrom : g.offer.deadlineAt))}`;
  }
  g.active = id; g.offerAccepted = { ...g.offer, acceptedAt: sim.s.clock }; g.offer = null; save(g);
  missionManager.missions.set(id, def);
  return missionManager.startMission(id);
}
export function declineOffer(id, why = 'declined') {
  const g = st(); if (!g.offer || g.offer.id !== id) return false;
  const def = g.defs[id]; g.offer = null; delete g.pendingVessel; g.done = [...g.done, { id, outcome: why, c: sim.s.clock }].slice(-40); scheduleNext(g); save(g);
  if (def.gen.compulsory) applyOutcome(why === 'expired' ? 'expired' : 'declined', {}, `${why}: ${def.name}`);
  if (def.gen.compulsory) earn(-QUIT_FINE, `Penalty: orders ${why}: ${def.name}`);
  return true;
}
const LATENCY_GS = { 1: 3, 2: 2, 3: 4 }, DOWN_GS = { 1: 8, 2: 3, 3: 20 };
/** The offer reaches the Captain: its clocks start now, and the mail lands in the inbox. */
function deliver(g) {
  const o = g.offer, now = sim.s.clock; if (!o || o.delivered) return;
  o.delivered = true; o.offeredAt = now; o.expiresAt = now + o.expiresH * H; o.deadlineAt = o.deadlineH ? now + o.deadlineH * H : null;
  const m = g.held; g.held = null;
  if (o.durH) { o.startAt = Math.ceil((now + (o.expiresH + o.routeH * 1.3 + 0.5) * H) / H) * H; o.endAt = o.startAt + o.durH * H; m.text += `\nOn station from ${clockText(o.startAt)} to ${clockText(o.endAt)} (${o.durH} hours) inside the marked area.`; }
  m.text += (o.deadlineAt ? `\nAnswer by ${clockText(o.expiresAt)}. Be on scene by ${clockText(o.deadlineAt)}.` : `\nAnswer by ${clockText(o.expiresAt)}.`);
  save(g); mail(m);
  const def = g.defs[o.id]; sim.emit('mission-offer', { id: o.id, name: def.name, compulsory: def.gen.compulsory, distress: !!def.gen.distress });
}
/** Mail arrives only over a working link, and a weak signal is slow. Returns true when a link carries it. */
function carry(g) {
  const o = g.offer, best = bestSource(); if (!best) { o.carryAt = null; return false; }
  if (o.carryAt == null) { const L = LINKS[SOURCES.find((x) => x.id === best.id).link - 1], f = Math.max(0.3, Math.min(1.15, best.dB / L.base)); o.carryAt = sim.s.clock + (LATENCY_GS[L.n] || 3) + (DOWN_GS[L.n] || 8) / f; }
  return sim.s.clock >= o.carryAt;
}
function scheduleNext(g, h = null) { g.nextAt = sim.s.clock + (h == null ? Math.random() * MAX_TIMER_H : h) * H; }

// ---------- ending ----------
function removeScripted(g, id) { g.vessels = g.vessels.filter((v) => v.mission !== id); traffic.scripted = g.vessels; traffic.candKey = ''; }
/** Which of Nicole's three reports a generated mission asks for (B-005): a contact wants the action report (what we found and did), a patrol the position
 *  report (where we kept station), a survey or seabed survey the science report. */
export const REPORT_FOR = { contact: 'action', patrol: 'position', survey: 'science', mapping: 'science' };
export const REPORT_NAME = { science: 'science report', position: 'position report', action: 'action report' };
/** The report the active mission is waiting for, or null: 'science' | 'position' | 'action'. */
export function reportAsked() {
  const g = st(), id = g.active, def = id && g.defs[id]; if (!def) return null;
  const o = (gameState.getProperty('mission.objectives') || []).find((x) => x.missionId === id && /_report$/.test(x.id) && x.status === 'active');
  return o ? REPORT_FOR[def.gen.type] || null : null;
}
/** Late arrival (owner, 2026-12-10): reaching the contact in the last quarter of the window pays this share of the outcome's fee. */
export const LATE_FROM = 0.75, LATE_PAY = 0.25;
const OUTCOME_WORD = { assist: 'helped', document: 'documented', warn_off: 'warned off', withdraw: 'withdrew', too_late: 'too late', quit: 'abandoned', survey: 'surveyed', assist_rescue: 'rescued', patrol: 'patrolled', patrol_partial: 'patrolled in part' };
const FACTION_EXTRA = { poaching: { warn_off: { poachers: -2 } } };
function finish(id, outcome, { forced = false, key = null } = {}) {
  const g = st(), def = g.defs[id]; if (!def || g.active !== id) return;
  const O = outcome, extra = (FACTION_EXTRA[def.gen.reason] || {})[O] || {};
  applyOutcome(key || O, extra, `${def.name}, ${OUTCOME_WORD[O] || O}`);
  { const cs = (g.vessels.find((x) => x.mission === id) || {}).casualty, lives = cs && cs.started && cs.n ? 0.4 + 0.6 * (cs.saved || 0) / cs.n : 1;   // a rescue pays by the people saved
    const late = !!flag(id, 'late') && !/^(quit|too_late)/.test(key || O), pay = Math.round(((def.gen.pay || 60000) * (OUTCOME_PAY[key || O] ?? OUTCOME_PAY[O] ?? 0.5) * lives * (late ? LATE_PAY : 1)) / 1000) * 1000; def.gen.late = late;   // contract money for the outcome
    if (pay > 0) earn(pay, `Contract: ${def.name} (${OUTCOME_WORD[O] || O})`); else if (def.gen.compulsory && /^quit/.test(key || O)) { earn(-QUIT_FINE, `Penalty: ${def.name} abandoned`); def.gen.fined = QUIT_FINE; }
    def.gen.paid = pay; }
  if (forced) {   // the manager did not finish it (quit or too late): take it down by hand
    missionManager.activeMissions.delete(id); missionManager.completedMissions.add(id);
    const done = gameState.getProperty('mission.completedIds') || []; if (!done.includes(id)) gameState.updateProperty('mission.completedIds', [...done, id]);
    gameState.updateProperty('mission.objectives', (gameState.getProperty('mission.objectives') || []).filter((o) => o.missionId !== id));
  }
  { const mv = g.vessels.find((x) => x.mission === id), cs = mv && mv.casualty;   // the closing log (B-005): what was found, what was done, who was saved, the contract
    const vars = { mission: def.name, vessel: (mv && mv.name) || 'the vessel', label: ((mv && mv.label) || 'vessel').toLowerCase(), done: OUTCOME_WORD[O] || O, saved: cs ? cs.saved : 0, n: cs ? cs.n : 0, pay: def.gen.paid ? money(def.gen.paid) : 'nothing' };
    const pool = P.logOutcome && (P.logOutcome[key || O] || P.logOutcome[O]), tpl = pool && pool.length ? pick(mulberry(def.gen.seed + 2), pool) : null;
    def.logOutcome = (tpl || `${vars.mission}: ${mv ? `${vars.vessel}, a ${vars.label}, was found. ` : ''}Outcome: ${vars.done}.${cs && cs.started ? ` Saved: ${cs.saved} of ${cs.n}.` : ''} Contract payment: ${vars.pay}.`).replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
    const live = missionManager.missions.get(id); if (live && live !== def) live.logOutcome = def.logOutcome;
    gameState.updateProperty('mission.lastEnded', { id, name: def.name, outcome: key || O, base: O, to: P.requesters[def.gen.requester].from, vessel: vars.vessel, label: vars.label, saved: vars.saved, n: vars.n, pay: vars.pay, sent: false }); }   // the Captain's debrief (B-025) is built from this
  removeScripted(g, id); g.patrol = null; sim.tempAOs = []; g.active = null; g.done = [...g.done, { id, outcome: O, c: sim.s.clock }].slice(-40); scheduleNext(g); save(g);
  const cas = (g.vessels.find((x) => x.mission === id) || {}).casualty, lines = (def.gen.late && P.debrief[`${key || O}_late`]) || P.debrief[key || O] || P.debrief[O] || P.debrief.document, rng = mulberry(def.gen.seed + 1);
  mail({ id: `debrief-${id}`, from: P.requesters[def.gen.requester].from, subject: `Re: ${def.name}`, text: `${fill('{captain}')},\n\n${pick(rng, lines)}${cas && cas.started ? ` Saved: ${cas.saved} of ${cas.n}.` : ''}${def.gen.paid ? `\n\nContract payment: ${money(def.gen.paid)}${def.gen.pay && def.gen.paid < def.gen.pay ? ` of the ${money(def.gen.pay)} offered, for the result we got` : ''}. Your funds stand at ${money(funds())}.` : def.gen.fined ? `\n\nNo payment, and a penalty of ${money(def.gen.fined)} for orders not carried out.` : '\n\nNo payment for this result.'}\n\n${P.requesters[def.gen.requester].sign}` });
  sim.emit('mission-ended', { id, outcome: O });
}
/** The Captain quits an accepted mission. Compulsory costs more; a started rescue costs the most. */
export function quitMission(id = activeGen()) {
  const g = st(); if (!id || g.active !== id) return false;
  const def = g.defs[id], started = def.gen.type === 'contact' && flag(id, 'near');
  finish(id, 'quit', { forced: true, key: def.gen.compulsory ? 'quit' : started ? 'quit_rescue' : 'quit_optional' });
  return true;
}

// ---------- orders ----------
export function requestOrders() {
  const g = st(); if (!g.active && !g.offer && !canTransmit().ok) return { ok: false, why: 'link' }; if (g.active) return { ok: false, why: 'active' }; if (g.offer) return { ok: false, why: 'offer' }; if (g.nextAt && g.nextAt - sim.s.clock < 600) return { ok: true, soon: true };
  const oera = rep('oera');
  g.nextAt = sim.s.clock + (oera >= 30 ? 120 : 600); save(g); return { ok: true };
}

// ---------- the clock ----------
let last = 0;
function tick() {
  if (!P) return; const g = st(), now = sim.s.clock; if (now - last < 5) return; last = now;
  if (!g.offer && g.distressAt != null && now >= g.distressAt) { g.distressAt = now + (10 + Math.random() * 30) * H; save(g); makeOffer({ distress: true }); return; }
  if (g.offer && !g.offer.delivered) {   // waiting for a link
    if (carry(g)) deliver(g);
    else if (!g.offer.told && !sim.away) { g.offer.told = true; say('comms', crewLine('offer.nolink', {}, 'Captain, UOA has traffic waiting for us, but we have no link. Shall I float the comm buoy?'), 'mission', { key: 'offer-nolink', valid: () => !!(g.offer && !g.offer.delivered), choices: ['Float the comm buoy'] }); save(g); }
    return;
  }
  if (g.offer && sim.away) { if (g.offer.expiresAt - now < 1800) { g.offer.expiresAt = now + 1800; save(g); } return; }   // asleep: the offer waits for the Captain (half an hour after waking at least)
  if (g.offer && now >= g.offer.expiresAt) { declineOffer(g.offer.id, 'expired'); return; }
  if (!g.offer && !g.active && g.nextAt != null && now >= g.nextAt) { makeOffer(); return; }
  const id = g.active; if (!id) return; const def = g.defs[id], v = g.vessels.find((x) => x.mission === id);
  if (def.gen.type === 'contact' && v) {
    const p = { lat: v.A.lat, lon: v.A.lon };   // scripted contacts stay put (or nearly), so the start point is good enough for "near"
    if (!flag(id, 'near') && toward(sim.s, p).nm <= 3) { prop(id, 'near', 1); prop(id, 'arrivedAt', now); if (def.gen.lateFrom != null && now >= def.gen.lateFrom && !def.gen.distress) { prop(id, 'late', 1); say('aria', (P.late && P.late.arrival) || 'We are on scene, Captain. The window was nearly closed, so the contract will pay only a quarter of the fee.', 'mission'); } sim.emit('mission-contact', { id, stage: 'reached', name: v.name, label: v.label, mission: def.name }); }   // the wake-up briefing names her (B-005, away.js)
    if (flag(id, 'near') && v.ident && !flag(id, 'ident')) { prop(id, 'ident', 1); sim.emit('mission-contact', { id, stage: 'identified', name: v.name, label: v.label, mission: def.name }); }
  }
  if (def.gen.type === 'patrol' && g.patrol) patrolTick(g, id, now);
  if (v && v.casualty) rescueTick(g, id, v, now);
  if (v && flag(id, 'assist_start') && !flag(id, 'assisted')) assistTick(g, id, v, now);
  const dl = g.offerAccepted && g.offerAccepted.deadlineAt;
  const rescue = def.gen.distress, onScene = def.gen.type === 'contact' && flag(id, 'near');
  if (dl && now > dl && !flag(id, 'outcome') && !onScene) finish(id, 'too_late', { forced: true, key: rescue ? 'too_late_rescue' : null });
}
// ---------- rescue: the Tern does it ----------
const clockWords = (sec) => { const m = Math.round(sec / 60); return m >= 90 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} minutes`; };
function startRescue(id, v, now) {
  const c = v.casualty; c.started = true; c.endsAt = now + c.winH * H; c.last = now; c.alongside = 0;
  say('science', c.mode === 'dock'
    ? `Captain, ${c.n} people aboard and air for about ${clockWords(c.endsAt - now)}. The Tern must dive to ${c.depth} m, hold still beside her and dock at her hatch. She carries four at a time.`
    : `Captain, ${c.n} people to take off and about ${clockWords(c.endsAt - now)} to do it. The Tern must be surfaced and alongside, holding still. She carries four at a time.`, 'mission');
}
/** Pick-up: surface casualty = Tern surfaced and within 0.2 nm, still; submarine = at her depth (±15 m), within 0.12 nm, still. Drop-off: the bay, or a friendly dock. */
function rescueTick(g, id, v, now) {
  const c = v.casualty; if (!c.started && flag(id, 'rescue_start')) startRescue(id, v, now); if (!c.started || c.done) return;
  const sh = shuttle(), dt = Math.min(c.last == null ? 0 : now - c.last, 120); c.last = now;
  if (c.waiting > 0 && now < c.endsAt && sh.state === 'out') {
    const there = toward(sh, v.A).nm <= (c.mode === 'dock' ? 0.12 : 0.2) && !sh.moving && (c.mode === 'dock' ? Math.abs((sh.depth || 0) - c.depth) <= 15 : (sh.depth || 0) <= 3);
    if (there && !c.onScene) { c.onScene = true; const why = (g.defs[id] && g.defs[id].gen && g.defs[id].gen.reason) || 'adrift'; say('comms', crewLine('tern.onScene', { sees: crewLine(`tern.sees.${why}`, {}, `the ${v.label || 'casualty'}`, id) }, `Captain, the Tern reports on scene with the ${v.label || 'casualty'}.`, id), 'mission'); say('comms', crewLine('tern.tiedRescue', { mating: c.mode === 'dock' ? 'mating to her escape hatch' : 'tied up alongside her' }, `Captain, the Tern reports ${c.mode === 'dock' ? 'mating to her escape hatch' : 'tied up alongside her'}.`, id), 'mission'); }   // the Tern's radio, through Nicole (owner, 2026-12-02)
    if (!there) c.onScene = false;
    c.alongside = there ? c.alongside + dt : 0;
    if (c.alongside >= (c.mode === 'dock' ? 90 : 60)) {
      const free = SHUTTLE_SEATS - aboard(sh), k = Math.min(c.waiting, free); c.alongside = 0;
      if (k > 0) { sh.pax = (sh.pax || 0) + k; c.waiting -= k; c.aboard += k; const m = Math.max(1, Math.round((toward(sh, sim.s).nm / SHUTTLE_KT) * 60));
        say('comms', crewLine('tern.aboard', { k, s: k > 1 ? 's' : '', m, rest: `${crewLine('tern.aboardMsg', {}, '', id + k)} ${c.waiting ? `${c.waiting} still waiting. Shall I call her home to land them?` : 'That is everyone.'}`.trim() }, `Captain, the Tern reports ${k} survivor${k > 1 ? 's' : ''} aboard. ${c.waiting ? `${c.waiting} still waiting.` : 'That is everyone.'} From here she is about ${m} minutes from us.`, id + c.aboard), 'mission', c.waiting ? { key: 'tern-aboard', valid: () => shuttle().state === 'out', choices: ['Call back the Tern'] } : {}); if (!c.waiting) say('comms', crewLine('tern.medbay', {}, 'The Tern asks that Dr. Patel stands by in the medical bay.', id), 'mission'); }
      else if (!c.fullSaid) { c.fullSaid = true; say('comms', crewLine('tern.full', {}, 'The Tern reports she is full. Shall I call her home to land this load?', id), 'mission', { key: 'tern-aboard', valid: () => shuttle().state === 'out', choices: ['Call back the Tern'] }); }
    }
  }
  if (c.aboard > 0) {
    const home = sh.state === 'bay', dock = sh.state === 'out' && dockList().some((p) => !enemyDock(p) && toward(sh, p).nm <= 0.4);
    if (home || dock) { sh.pax = Math.max(0, (sh.pax || 0) - c.aboard); c.saved += c.aboard; say('science', `${c.aboard} survivor${c.aboard > 1 ? 's' : ''} landed${home ? ' aboard the Aqua Nova' : ' at the dock'}. Dr. Patel has them. ${c.saved} of ${c.n} saved.`, 'mission'); c.aboard = 0; c.fullSaid = false; }
  }
  if (now >= c.endsAt && c.waiting > 0) { c.lost = c.waiting; c.waiting = 0; say('science', `Captain, we are out of time. ${c.lost} could not be reached.`, 'mission'); }
  if (c.waiting === 0 && c.aboard === 0) {
    c.done = true; prop(id, 'outcome', c.saved === c.n ? 'assist_rescue' : c.saved > 0 ? 'rescue_partial' : 'rescue_none'); prop(id, 'saved', c.saved); prop(id, 'rescued', 1);
  }
}
/** B-005: "Help them" on a vessel that is not in distress (adrift, silent survey ship). The Tern goes: launched through the bay (the doors open, as for any
 *  Tern run), sent to the vessel, held alongside while Doyle's crew work (ASSIST_S), then called home. The mission waits for all of it. */
const ASSIST_S = 20 * 60;
function assistTick(g, id, v, now) {
  const a = g.assist && g.assist.id === id ? g.assist : (g.assist = { id, stage: 0, said: null });
  const sh = shuttle(), dest = { id: 'assist', name: v.label || 'the vessel', lat: v.A.lat, lon: v.A.lon }, doyle = 'Chief Doyle and the repair crew';
  if (a.stage === 0) {
    if (sh.state === 'out') { orderTern({ kind: 'goto', dest }); a.stage = 1; save(g); return; }
    if (sh.state !== 'bay') return;   // being launched or recovered
    const r = launchTern({ kind: 'goto', dest });
    if (r.ok) { a.stage = 1; a.said = null; save(g); if (r.text) say('security', r.text, 'mission'); }
    else if (a.said !== (r.why || r.text)) { a.said = r.why || r.text; say('security', r.why === 'fast' || /slow|fast/i.test(r.text || '') ? crewLine('tern.tooFast', { crew: doyle }, `Captain, ${doyle} are ready, but we are too fast to launch the Tern. I will send her across as soon as we are below 8 knots.`, id) : (r.text || 'The Tern cannot launch yet, Captain.'), 'mission'); save(g); }
    return;
  }
  if (a.stage === 1) {
    if (sh.state === 'bay' && !bay().ops.shuttle) { a.stage = 0; return; }   // she is back aboard without doing it (or the launch fell through): try again
    if (sh.state !== 'out') return;
    if (toward(sh, v.A).nm <= 0.3) { a.stage = 2; a.t0 = now; save(g); say('comms', crewLine('tern.tiedAssist', { label: v.label || 'her', crew: doyle }, `Captain, the Tern is alongside ${v.label || 'her'}. ${doyle} are crossing now.`, id), 'mission'); }
    return;
  }
  if (a.stage === 2) {
    if (sh.state !== 'out' || toward(sh, v.A).nm > 0.6) { a.stage = 1; return; }   // she was called away: wait for her to be back
    if (now - a.t0 >= ASSIST_S) { a.stage = 3; save(g); say('comms', crewLine('tern.repairsDone', { eta: clockWords(toward(sh, sim.s).nm / SHUTTLE_KT * 3600) }, `Captain, ${doyle} are done: the antenna is fitted and her people are signalling UOA. The Tern is coming home.`, id), 'mission'); orderTern({ kind: 'home' }); prop(id, 'assisted', 1); }
  }
}
/** On station: time inside the area counts only inside the window. Poachers show up an hour or two in. 80% coverage serves the patrol. */
function patrolTick(g, id, now) {
  const p = g.patrol, dt = p.last == null ? 0 : now - p.last; p.last = now;
  const t = toward(sim.s, p), inside = Math.abs(t.dx) <= p.radius && Math.abs(t.dy) <= p.radius;   // the area is a box (drawn as one on the chart), radius nm each way
  if (inside && !flag(id, 'inside')) prop(id, 'inside', 1);
  if (inside && now >= p.from && now <= p.to) p.inside += Math.min(dt, 120);
  if (!p.spawned && now >= p.spawnAt && now < p.to) {
    p.spawned = true; const rng = mulberry(g.defs[id].gen.seed + 7), n = 1 + Math.floor(rng() * 2);
    for (let i = 0; i < n; i++) {
      let at = null; for (let t = 0; t < 12 && !at; t++) { const a = rng() * 6.283, r = Math.sqrt(rng()) * p.radius * 0.7, q = { lat: p.lat + (Math.cos(a) * r) / 60, lon: p.lon + (Math.sin(a) * r) / (60 * Math.cos(p.lat * Math.PI / 180)) }; const fl = seafloor.depthAt(q.lat, q.lon); if (fl != null && fl >= 25) at = q; }
      if (!at) continue; const v = makeVessel(id, 'poaching', at, rng); v.id = `s:${id}:${i}`; g.vessels = [...g.vessels, v];
    }
    traffic.scripted = g.vessels; traffic.candKey = '';
  }
  if (!flag(id, 'ident') && g.vessels.some((v) => v.mission === id && v.ident)) prop(id, 'ident', 1);
  if (now >= p.to && !flag(id, 'served')) {
    if (p.inside >= 0.8 * (p.to - p.from)) prop(id, 'served', 1); else finish(id, 'patrol_partial', { forced: true });
  }
}
function onEnd(e) {   // the manager completed a generated mission: record the outcome the decision set
  const id = e.detail.id, g = st(); if (g.active !== id) return;
  const def = g.defs[id]; finish(id, flag(id, 'outcome') || (def.gen.type === 'survey' || def.gen.type === 'mapping' ? 'survey' : def.gen.type === 'patrol' ? 'patrol' : 'document'));
}

/** Call once after the mission manager and the reputation module are loaded. */
/** Mission start: the first offer comes in `minutes` of game time, and a distress call may follow later. */
export function startOffers(minutes = 10) { const g = st(); if (g.active || g.offer) return; g.nextAt = sim.s.clock + minutes * 60; g.distressAt = sim.s.clock + (6 + Math.random() * 30) * H; save(g); }
export async function initGenerator() {
  await loadPhrases(); const g = st();
  for (const def of Object.values(g.defs)) missionManager.missions.set(def.id, def);
  traffic.scripted = g.vessels || []; sim.tempAOs = g.patrol ? [{ id: g.patrol.id, name: g.patrol.name, lat: g.patrol.lat, lon: g.patrol.lon, radius: g.patrol.radius, from: g.patrol.from, to: g.patrol.to }] : []; missionManager.restoreFromState();
  document.addEventListener('mission-completed', onEnd);
  sim.afterStep.push(tick);
  // the first generated offer follows the commissioning (mysticReef; firstSurvey in older saves); after that, every report starts the timer
  document.addEventListener('mission-completed', (e) => { const g2 = st(); if (!g2.active && !g2.offer && g2.nextAt == null && (e.detail.id === 'firstSurvey' || e.detail.id === 'mysticReef')) { scheduleNext(g2); g2.distressAt = sim.s.clock + (6 + Math.random() * 30) * H; save(g2); } });
}
