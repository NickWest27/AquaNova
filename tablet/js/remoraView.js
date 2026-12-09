// The Remora page's controller (the ROV station; owner, 2026-12-09: one 320 x 240 layout, drawn by pxRemora.js). It holds what the page says and
// does: the page of keys, the picked view, the words in the cut-out and the status lines, and the keys. (Ported from the old HTML page, stations/remora.js.)
// Three pages of keys: DRIVE (speed, heading, depth, go to a site), TOOLS (the sampling tools, the view) and SHIP (launch, recover, auto return).
import { tell } from './notify.js';
import { sim, toward } from './sim.js';
import { launchRemora, recoverRemora, remoraRearm, rearmStep, bay, opStep } from './bayops.js';
import { ROV_NAME, rovRange, tetherLen, tetherOut, rovSite, rovFloor, rovCargo, REMORA_STORE } from './rov.js';
import { TOOLS, pickKind } from './science.js';
import { selectedContact, contactList, targetOf } from './contacts.js';
import { seafloor } from './seafloor.js';
import { mins } from './instruments.js';
import { targetChoices } from './pxTargetMenu.js';

export const RANGES = [0.05, 0.1, 0.25, 0.5, 1, 2];   // she is on a 500 m tether: the map goes in much closer (owner, 2026-12-09)
export const TARGET_NM = 1;   // targets listed within 1 nm of her
export const ui = { page: 'drive', mode: 'synth', range: 0.25, tgt: null, goPick: false, tmenu: false, tTop: 0 };   // kept while the page is closed and opened again
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const say = (t, kind = '') => tell('science', t, kind);
const pad3 = (n) => String(Math.round(((n % 360) + 360) % 360) % 360).padStart(3, '0');
const WHY = { floor: 'Get within 3 m of the sea floor first: To floor.', nothing: 'Nothing to take here. Move to a site.', busy: 'The ROV is busy.', none: 'No ROV out.', full: 'Her sample storage is full. Bring her home to unload.' };
export const VIEW_LBL = { synth: 'VIEW: SYNTHETIC VISION', map: 'VIEW: NAV MAP' };

/** her craft, as the views look from it (null while she is aboard or lost) */
export const craftNow = () => { const r = sim.s.rov; return r && !r.lost ? { lat: r.lat, lon: r.lon, heading: r.heading, depth: r.depth, pitch: r.pitch, roll: r.roll, kt: Math.abs(r.cmd.thr || r.thrSet || (r.go ? 1 : 0)) * 2 } : null; };
export const zoom = (d) => { ui.range = RANGES[clamp(RANGES.indexOf(ui.range) + d, 0, RANGES.length - 1)]; sim.touch(); };
export const toggleView = () => { ui.mode = ui.mode === 'map' ? 'synth' : 'map'; sim.touch(); };

// ---- the state: what she is doing, in a few words ----
export function state() {
  const s = sim.s, r = s.rov, op = bay().ops.rov || null, rr = remoraRearm(), fix = bay().tetherFix;
  const lost = !!(r && r.lost);
  if (op) return { code: op.kind === 'launch' ? 'LAUNCHING' : 'RECOVERING', tone: 'warn', r, op, lost, fix, rr };
  if (lost) return { code: 'LINK LOST', tone: 'bad', r, op, lost, fix, rr };
  if (r) return { code: 'LINK · DATA', tone: 'ok', r, op, lost, fix, rr };
  if (rr) return { code: rearmStep(rr) === 'Unloading samples' ? 'UNLOADING' : 'RE-EQUIP', tone: 'warn', r, op, lost, fix, rr };
  return { code: 'ABOARD', tone: 'ok', r, op, lost, fix, rr };
}
export const hidden = () => { const st = state(); return !st.r || st.lost || (st.op && st.op.kind === 'recover'); };   // her screens go blank while she is aboard, lost or coming aboard

/** the cut-out's lines: [{ t, bad, warn }] */
export function bigInfo() {
  const st = state(), { r, op, lost, fix, rr } = st, s = sim.s;
  const lines = [];
  if (bay().tetherBroken) lines.push({ t: 'TETHER PARTED', bad: true });
  else if (fix) lines.push({ t: `NEW TETHER ${mins((fix.dur - fix.t) / 60).toUpperCase()}`, warn: true });
  else if (r && !lost) { const tn = tetherOut(r), f = tn / tetherLen(); lines.push({ t: `TETHER ${Math.round(tn)}/${tetherLen()} M`, warn: f >= 0.9 }); }
  if (op) lines.push({ t: String(opStep(op) || (op.kind === 'launch' ? 'launching' : 'recovering')).toUpperCase(), warn: true });
  if (!r && rr) lines.push({ t: `${rearmStep(rr).toUpperCase()} ${mins((rr.dur - rr.t) / 60).toUpperCase()}`, warn: true });
  if (lost) lines.push({ t: 'RECOVER: THE TERN', bad: true });
  if (r && !lost && !op) {
    const alt = floorAlt();
    lines.push({ t: order(r) });
    lines.push({ t: `SAMPLES ${rovCargo().length}/${REMORA_STORE}`, warn: rovCargo().length >= REMORA_STORE });
    void alt;
  }
  return { name: ROV_NAME.toUpperCase(), code: st.code, tone: st.tone, lines: lines.slice(0, 2), s };
}
export const order = (r) => (r.go ? `TO ${r.go.name.toUpperCase()}` : r.auto ? 'DRIVING HOME' : r.home ? 'ALONGSIDE' : r.thrSet ? `${(r.thrSet * 2).toFixed(1)} KT${r.hdgTo != null ? ` HDG ${pad3(r.hdgTo)}` : ''}` : r.hdgTo != null ? `HDG ${pad3(r.hdgTo)}` : 'HOLDING');
export const floorAlt = () => { const r = sim.s.rov, fl = rovFloor(); return r && fl != null ? fl - r.depth : null; };

/** the lines on the bottom left of the view: SITE, FLOOR, WORKING */
export function readings() {
  const s = sim.s, r = s.rov; if (!r || r.lost) return [];
  const site = rovSite(), alt = floorAlt(), near = alt != null && alt <= 3, out = [];
  if (site) out.push({ k: 'SITE', t: site.name.toUpperCase(), ok: true });
  else { const n = s.pois.filter((p) => p.type !== 'dock').map((p) => ({ p, ...toward(r, p) })).sort((x, y) => x.nm - y.nm)[0]; out.push({ k: 'SITE', t: n ? `NONE · ${n.p.name.toUpperCase()} ${n.nm.toFixed(2)}NM ${pad3(n.brg)}` : 'NONE' }); }
  out.push({ k: 'FLOOR', t: alt == null ? 'NO CHART' : `${Math.round(alt)} M BELOW${near ? ' REACH' : ''}`, ok: near });
  if (r.job) { const tl = TOOLS[r.job.tool], left = Math.max(0, Math.ceil(r.job.end - s.clock)), w = { collector: 'SAMPLE', drill: 'CORE', magnetometer: 'MAG' }[r.job.tool] || tl.name.toUpperCase().slice(0, 6); out.push({ k: 'WORK', t: `${w} ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, warn: true, f: 1 - left / tl.secs }); }   // a countdown in m:ss (owner, 2026-12-09)
  return out;
}
export const SHORT = { water: 'WATER', sediment: 'SEDIM', rock: 'CORE', bio: 'BIO', magnetic: 'MAG' };
export const slots = () => Array.from({ length: REMORA_STORE }, (_, i) => { const c = rovCargo()[i]; return c ? SHORT[c.kind] || String(c.kind).slice(0, 4).toUpperCase() : null; });

// ---- the target box, as the AURA page's ----
function asTarget(id) {
  const s = sim.s;
  if (id === 'ship') return { name: 'AQUA NOVA', lat: s.lat, lon: s.lon, kt: s.speed, depth: s.depth, hdg: s.heading };
  const c = contactList().find((x) => x.id === id); if (!c) return null;
  const t = targetOf(c); return { ...t, name: String(c.label).toUpperCase(), hdg: c.vessel && c.vessel.ident && c.hdg != null ? c.hdg : null };
}
export function targetNow() {
  if (ui.tgt) return asTarget(ui.tgt);
  const r = sim.s.rov, g = r && (r.go || r.goal);
  if (g) return { name: String(g.name || 'SITE').toUpperCase(), lat: g.lat, lon: g.lon, depth: seafloor.ready ? seafloor.depthAt(g.lat, g.lon) : null, kt: 0 };
  const t = targetOf(selectedContact());
  return t ? { ...t, name: String(t.name || 'TARGET').toUpperCase() } : null;
}
/** the target menu (pxTargetMenu.js): tap the target box to open it */
export const targetMenu = () => ({ open: ui.tmenu, items: ui.tmenu && craftNow() ? targetChoices(craftNow(), TARGET_NM) : [], sel: ui.tgt, top: ui.tTop, setTop: (n) => { ui.tTop = n; }, pick: (id) => { ui.tgt = id; sim.touch(); }, close: () => { ui.tmenu = false; sim.touch(); } });
export function toggleTargetMenu() { ui.tmenu = !ui.tmenu; ui.tTop = 0; sim.touch(); }

// ---- the keys ----
const key = (l, v, fn, on, off, extra = {}) => ({ l, v, fn, on, off, ...extra });
const LAUNCH_WHY = { docked: 'Undock first', fast: 'Slow below 8 kt first', out: 'Already out', busy: 'The bay is busy with another craft', doors: 'The bay doors are too damaged to open', lost: 'Remora is lost. Send the Tern to fetch her' };
const launch = () => { const r = launchRemora(); tell('science', r.ok ? `${ROV_NAME} is being readied in the bay. About ${Math.round(r.secs)} seconds.` : r.why === 'rearm' ? `The team are still unloading and re-equipping her: about ${r.mins} min` : r.why === 'tetherfix' ? `Engineering are splicing a new tether: about ${r.mins} min` : LAUNCH_WHY[r.why] || 'Cannot launch now', r.ok ? 'mission' : 'error', { key: 'bay' }); };
const recover = () => { const r = recoverRemora(); tell('science', r.ok ? `Bringing ${ROV_NAME} aboard. About ${Math.round(r.secs)} seconds.` : r.why === 'busy' ? 'The bay is busy' : 'Bring her close alongside first, Captain (Auto return does): within about 50 m and level with us', r.ok ? 'mission' : 'error', { key: 'bay' }); };
const auto = () => { const r = sim.rovAuto(); say(r.ok ? (r.nm < 0.03 ? 'She is alongside. Matching your depth, then she is ready to come aboard.' : `${ROV_NAME} is driving home on her own, about ${Math.max(1, Math.round(r.hours * 60))} minutes at her speed. Take her aboard when she arrives.`) : r.why === 'busy' ? 'She is working a tool. Wait for it to finish.' : 'No ROV out.'); };

/** the sites she can reach on her tether, nearest first */
export function sites() {
  const r = sim.s.rov; if (!r) return [];
  return sim.s.pois.filter((p) => p.type !== 'dock').map((p) => ({ p, ...toward(r, p) })).filter((x) => toward(sim.s, x.p).nm <= rovRange()).sort((x, y) => x.nm - y.nm).slice(0, 4);
}
const TL = { collector: ['COLLECT', 'SAMPLE'], drill: ['DRILL', 'CORE'], magnetometer: ['MAGNET', 'SCAN'] };
// UP and DOWN change her depth order by 1 m a push (owner, 2026-12-09), and keep going, faster, while held
let rep = null;
const stopRep = () => { if (rep) { clearTimeout(rep.t); clearInterval(rep.i); rep = null; } };
const push = (l, d, v, off) => ({ l, v, off, hold: { down: () => { stopRep(); sim.rovDepth(d); sim.touch(); rep = { t: setTimeout(() => { rep.i = setInterval(() => { sim.rovDepth(d); sim.touch(); }, 140); }, 450) }; }, up: stopRep } });
const NEXT = { drive: 'tools', tools: 'ship', ship: 'drive' }, NEXT_L = { drive: 'TOOLS', tools: 'SHIP', ship: 'DRIVE' };
export function commands() {
  const s = sim.s, st = state(), { r, op, lost, fix, rr } = st;
  const page = !r || lost ? 'ship' : ui.page;
  const more = key('PAGE', NEXT_L[page], () => { ui.page = NEXT[page]; ui.goPick = false; sim.touch(); }, false, !r || lost);
  const busy = !r || !!r.job || lost;
  if (ui.goPick && r) {   // a site to drive to: four nearest, as keys (no dialog)
    const list = sites(), go = (x) => { const g = sim.rovGo(x.p); say(g.ok ? `${ROV_NAME} is driving to ${x.p.name}, about ${Math.max(1, Math.round(g.hours * 60))} minutes. Lower her to the floor when she stops.` : 'She cannot go there now.', g.ok ? '' : 'error'); ui.goPick = false; sim.touch(); };
    if (!list.length) say('No site is within her tether.', 'error');
    return { top: [...list.map((x) => key(x.p.name.toUpperCase().slice(0, 10), `${x.nm.toFixed(2)}NM ${pad3(x.brg)}`, () => go(x))), ...Array(Math.max(0, 5 - list.length)).fill(null)],
      bottom: [null, null, null, null, key('CANCEL', null, () => { ui.goPick = false; sim.touch(); })] };
  }
  if (page === 'ship') {
    return { top: [r && !lost ? key('RECOVER', null, () => { recover(); }, false, !!op) : key('LAUNCH', null, launch, false, !!r || s.docked || !!op || !!rr || !!fix),
      key('AUTO RTN', null, auto, !!r && (r.auto || false), !r || !!r.job || !!r.auto || lost)],
    bottom: [null, null, null, null, r && !lost ? more : null] };
  }
  const tap = (l, fn, v, extra) => key(l, v || null, () => { fn(); sim.touch(); }, false, busy, extra);
  if (page === 'drive') {
    return {
      top: [tap('SLOWER', () => sim.rovSpeed(-0.25)), tap('FASTER', () => sim.rovSpeed(0.25)), tap('YAW L', () => sim.rovYaw(-10)), tap('YAW R', () => sim.rovYaw(10)), tap('STOP', () => sim.rovStop(), null, { stop: true })],
      bottom: [push('UP', -1, `${Math.round(r.depTo != null ? r.depTo : r.depth)}M`, busy), push('DOWN', 1, null, busy),
        tap('TO FLOOR', () => { if (sim.rovToFloor() == null) say('No sea floor chart here.', 'error'); }), tap('GO TO', () => { ui.goPick = true; }), more],
    };
  }
  // tools
  const site = rovSite(), fl = rovFloor(), near = fl != null && fl - r.depth <= 3;
  const ids = Object.keys(TOOLS).filter((id) => TOOLS[id].remora !== false);
  const tools = ids.map((id) => {
    const t = TOOLS[id], kind = pickKind(id, site), useful = !!kind;
    const off = !useful || !!r.job || r.auto || (rovCargo().length >= REMORA_STORE && kind !== 'magnetic') || (t.needsFloor && kind !== 'water' && !near);
    return key(TL[id][0], useful ? TL[id][1] : '—', () => { const u = sim.rovUse(id); say(u.ok ? `${t.name} working` : WHY[u.why], u.ok ? '' : 'error'); sim.touch(); }, !!r.job && r.job.tool === id, off);
  });
  return { top: [...tools, ...Array(Math.max(0, 5 - tools.length)).fill(null)],
    bottom: [key('VIEW', ui.mode === 'map' ? 'NAV MAP' : 'SYNTH', toggleView), key('RNG -', null, () => zoom(1), false, ui.mode !== 'map'), key('RNG +', null, () => zoom(-1), false, ui.mode !== 'map'), null, more] };
}
