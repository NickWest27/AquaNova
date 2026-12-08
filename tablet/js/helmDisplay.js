// The bridge HLM page (owner, 2026-11-30): a ship-control panel in the 90s style.
//   top left: depth, heading, speed (actual, and what is ordered)      top middle: the four ballast tanks
//   top right: AFT STEERING, four scales: 1 left stern plane, 2 upper rudder, 3 right stern plane, 4 lower rudder
//   left: BOW PLANES, port and starboard                                lower left: THRUST (port and starboard jets, or the fusion drive)
//   centre: artificial horizon with a pitch ladder, inside a compass card; heading on top; tap the card to order a heading
//   lower right: vertical profile along the heading (the NAV page's own profile, profile.js, drawn at this size)
//   between the read-outs and THRUST: NAV and NOE annunciators; tap one to turn it on or off
// The sim has no pitch or control surfaces of its own: they are worked out from what the ship is doing (dive rate, turn rate, and how far
// she is from the ordered depth and heading), so the gauges always agree with the ship's motion.
import { sim, vzWanted, BALLAST_MPS, seaState } from './sim.js';
import { createProfile } from './profile.js';
import { toggleNav, toggleNoe } from './helmKeys.js';
import { part, eng } from './engineering.js';

const NS = 'http://www.w3.org/2000/svg', W = 1000, H = 420, KT_MPS = 0.5144;
const sv = (t, a = {}, text) => { const n = document.createElementNS(NS, t); for (const k in a) n.setAttribute(k, a[k]); if (text != null) n.textContent = text; return n; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pad3 = (n) => String(Math.round(((n % 360) + 360) % 360)).padStart(3, '0');
const C = { lbl: '#87DCFF', val: '#FFE066', ord: '#FFB838', line: '#2F8EC9', dim: '#4A6582', ok: '#5CD1D4', sky: '#2673AD', sea: '#174575', bad: '#E04358', mark: '#E8B894' };
const MONO = { 'font-family': 'VT323, ui-monospace, Menlo, monospace', 'font-weight': 700 };
const MAX_DEFL = 30;   // degrees of control surface deflection shown at the ends of a scale

// ---- the ship's attitude and her control surfaces (owner, 2026-11-30), worked out from her motion. One copy for every screen that shows them:
// the HLM panel and Marcus's two small monitors. Called by each; within 30 ms it hands back the same answer.
let mLast = null, mVs = 0, mTr = 0, mMemo = null, mRawVs = 0, mRawTr = 0, mT = 0;
export function helmModel() {
  const nowMs = performance.now(); if (mMemo && nowMs - mMemo.at < 30) return mMemo;
    const s = sim.s, now = nowMs;
    // The sim moves depth and heading in steps (every 200 ms). The rates are measured across each step, then eased over time, so the answer
    // does not depend on how often this is called (the outside view calls it every frame: it used to spike at every step).
    if (!mLast) mLast = { t: now, depth: s.depth, heading: s.heading, dt: now };
    else {
      const dh = ((s.heading - mLast.heading + 540) % 360) - 180;
      if (s.depth !== mLast.depth || dh !== 0) { const dts = Math.max(0.05, (now - mLast.dt) / 1000); if (s.depth !== mLast.depth) mRawVs = (s.depth - mLast.depth) / dts; mRawTr = dh / dts; mLast.depth = s.depth; mLast.heading = s.heading; mLast.dt = now; }
      else if (now - mLast.dt > 450) { mRawVs = 0; mRawTr = 0; }
      const dt = Math.min(0.5, (now - mT) / 1000), k = 1 - Math.exp(-dt / 0.7); mVs += (mRawVs - mVs) * k; mTr += (mRawTr - mTr) * k;
    }
    mT = now; const vs = mVs, tr = mTr;
    const v = Math.max(0.3, s.speed * KT_MPS), t = now / 1000;
    // turbulence (owner, 2026-11-30): a little always (eddies and currents), more with speed, a lot in super cruise, and the sea state near
    // the surface. Smooth, not jumpy: a few slow waves mixed. It moves the horizon, and the autopilot's planes and rudders fight it.
    // Sizes (owner, 2026-11-30): on the surface half a degree to a degree with the sea state; submerged about half a degree in a rough sea,
    // smoother with depth; a little more crossing the thermocline (about 80 m) and when pushing the limits (flank, super cruise).
    const sea = seaState(s.clock), surf = s.depth < 3 ? 1 : Math.exp(-s.depth / 25);
    const A = s.docked ? 0.08 + 0.2 * sea : 0.06 + surf * (0.5 + 0.5 * sea) * (s.depth < 3 ? 1 : 0.5) + 0.12 * Math.min(1, s.speed / 14) + 0.3 * Math.exp(-(((s.depth - 80) / 25) ** 2))
      + (s.speed > 14.2 && !s.cruise ? 0.3 : 0) + (s.cruise ? 0.8 * Math.min(1, s.speed / 100) : 0);
    const wave = (a, b, c) => (Math.sin(1.3 * t + a) + 0.6 * Math.sin(2.9 * t + b) + 0.8 * Math.sin(0.47 * t + c)) / 2.4;
    const tp = A * wave(0.3, 1.7, 4.1), tro = A * 1.2 * wave(2.2, 0.4, 5.3), ty = A * 0.4 * wave(4.4, 3.1, 0.9);
    // the pitch is what the planes do: the ballast's share of the vertical speed (up to BALLAST_MPS) needs no pitch (owner, 2026-11-30)
    const vPl = Math.sign(vs) * Math.max(0, Math.abs(vs) - BALLAST_MPS);
    const pitch0 = s.docked ? 0 : clamp((-Math.atan2(vPl, v) * 180) / Math.PI, -20, 20);   // nose up = positive (climbing: depth falling)
    const pitch = clamp(pitch0 + tp, -25, 25), roll = s.docked ? tro * 0.3 : clamp(tr * 2.2 * Math.min(1, s.speed / 8) + tro, -25, 25);
    const dz = (s.wantDepth != null ? s.wantDepth : s.targetDepth) - s.depth, dhd = ((s.targetHeading - s.heading + 540) % 360) - 180;
    // the control model: an autopilot on the planes and rudders. The planes hold the small steady angle a climb or dive needs, plus a
    // correction for the error and the turbulence; the rudders hold a steady angle in a turn. At rest every surface sits in the middle
    // of its scale, twitching against the sea.
    const want = Math.max(0, vzWanted(dz, s.speed, s.cruise, s.avoiding || s.hug) - BALLAST_MPS);
    const pitchCmd = s.docked ? 0 : (-Math.sign(dz) * Math.atan2(want, v) * 180) / Math.PI;   // the pitch wanted (nose up to climb): gentle for a small change
    const turnCmd = s.docked ? 0 : clamp(dhd / 10, -1, 1) * 3;                       // the turn rate wanted, degrees a second
    const planes = s.docked ? 0 : clamp(0.35 * pitchCmd + 0.9 * (pitchCmd - pitch0) - 1.6 * tp, -MAX_DEFL, MAX_DEFL);   // + = nose up
    const rud = s.docked ? 0 : clamp(4 * turnCmd + 3 * (turnCmd - tr) - 2.5 * ty, -MAX_DEFL, MAX_DEFL);              // + = to starboard
    const diff = clamp(-roll * 0.5, -8, 8);                                          // the stern planes work against each other to hold her level
  mMemo = { at: nowMs, pitch, roll, planes, rud, diff, A, ty, dhd, dz, pitchCmd,
    aft: [-(planes + diff), rud, -(planes - diff), rud], bow: [-clamp(0.8 * planes - 0.5 * diff, -MAX_DEFL, MAX_DEFL), -clamp(0.8 * planes + 0.5 * diff, -MAX_DEFL, MAX_DEFL)] };
  return mMemo;
}

/** Marcus's two small monitors (owner, 2026-11-30): a mini horizon on the left, the four aft control surfaces on the right. SVG text. */
/** The ship as the synthetic view sees her (owner, 2026-12-01): position, the HLM's pitch and roll, and the ordered speed and depth. */
export function shipView() { const s = sim.s, m = helmModel(); return { lat: s.lat, lon: s.lon, heading: s.heading, depth: s.depth, speed: s.speed, kt: s.speed, pitch: m.pitch, roll: m.roll, setKt: s.throttle * sim.maxKt(), setDepth: s.targetDepth }; }   // the orders as given (terrain protection may be holding her shallower)
/** An AURA's attitude for its synthetic view (owner, 2026-12-01: AURAs pitch and roll more than the ship: faster and nimbler). Worked out
 *  from its own turning and climbing. Turbulence follows the ship's rules (owner, 2026-12-03: far less): almost none in calm deep water;
 *  more near the surface in a rough sea, crossing the thermocline (about 80 m) and at very high speed (super cruise). Per AURA. */
const auraMem = new Map();
export function auraView(w, c) {
  const now = performance.now() / 1000, m = auraMem.get(w.n) || { t: now, h: c.heading, d: c.depth, vs: 0, tr: 0 };
  const dt = now - m.t; if (dt > 0.05 && dt < 3) { let dh = ((c.heading - m.h + 540) % 360) - 180; m.tr = m.tr * 0.9 + 0.1 * (dh / dt); m.vs = m.vs * 0.9 + 0.1 * ((c.depth - m.d) / dt); }
  if (dt > 0.05) Object.assign(m, { t: now, h: c.heading, d: c.depth }); auraMem.set(w.n, m);
  const kt = c.kt || 0, v = Math.max(0.5, kt * KT_MPS), surf = c.depth < 3 ? 1 : Math.exp(-c.depth / 25);
  const sea = seaState(sim.s.clock);
  const A = 0.05 + surf * (0.5 + 0.5 * sea) * (c.depth < 3 ? 1 : 0.5) + 0.25 * Math.exp(-(((c.depth - 80) / 25) ** 2)) + 0.1 * Math.min(1, kt / 20) + (w.super ? 0.6 : 0),
    wave = (a, b) => (Math.sin(1.3 * now + a) + 0.6 * Math.sin(2.9 * now + b) + 0.8 * Math.sin(0.47 * now + a + b)) / 2.4;
  const pitch = clamp((-Math.atan2(m.vs, v) * 180) / Math.PI, -35, 35) + A * wave(w.n, 1.3);
  const roll = clamp(m.tr * 4 * Math.min(1, kt / 10), -50, 50) + A * 1.4 * wave(w.n + 2.1, 0.4);   // banks hard into a turn
  return { ...c, pitch, roll };
}
/** The four ballast tanks, percent full (forward pair, aft pair), and whether an emergency blow is on. Shared by the HD and pixel HLM pages. */
export function ballast(m = helmModel()) {
  const s = sim.s, blow = !!eng().blowing, trim = clamp(-m.pitchCmd / 20, -1, 1);
  const bal = s.docked ? 0 : clamp(m.dz / 8, -1, 1) * 20;   // all four flood to go down a little, blow to come up (owner, 2026-11-30: small changes are ballast)
  const surfaced = s.depth < 3 && !s.targetDepth;
  const lvl = [55 + bal + trim * 30, 55 + bal + trim * 30, 55 + bal - trim * 30, 55 + bal - trim * 30].map((x) => (blow ? 4 : surfaced ? 8 : clamp(x, 5, 95)));
  return { lvl, blow, word: blow ? 'BLOWING' : surfaced ? 'SURFACED' : 'TRIMMED' };
}
export function miniHorizon() {
  const m = helmModel(), W = 150, H = 96, cx = 75, cy = 48, R = 38, k = 2.2;
  const lad = [-10, -5, 5, 10].map((p) => `<line x1="${cx - (p % 10 ? 8 : 14)}" y1="${cy - p * k}" x2="${cx + (p % 10 ? 8 : 14)}" y2="${cy - p * k}" stroke="#D8E6F2" stroke-width="1.2"${p < 0 ? ' stroke-dasharray="3 2"' : ''}/>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="100%"><defs><clipPath id="mhc"><circle cx="${cx}" cy="${cy}" r="${R}"/></clipPath></defs><rect width="${W}" height="${H}" fill="#0B0F1A"/>`
    + `<g clip-path="url(#mhc)"><g transform="rotate(${(-m.roll).toFixed(1)} ${cx} ${cy}) translate(0 ${(m.pitch * k).toFixed(1)})"><rect x="0" y="-200" width="${W}" height="${200 + cy}" fill="#2673AD"/><rect x="0" y="${cy}" width="${W}" height="200" fill="#174575"/><line x1="0" y1="${cy}" x2="${W}" y2="${cy}" stroke="#D8E6F2" stroke-width="2"/>${lad}</g></g>`
    + `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="#87DCFF" stroke-width="2"/><path d="M ${cx - 24} ${cy} H ${cx - 8} L ${cx} ${cy + 6} L ${cx + 8} ${cy} H ${cx + 24}" fill="none" stroke="#FFE066" stroke-width="3"/></svg>`;
}
export function miniSteering() {
  const m = helmModel(), W = 150, H = 96, labels = ['1', '2', '3', '4'];
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="100%"><rect width="${W}" height="${H}" fill="#0B0F1A"/>` + m.aft.map((d, i) => {
    const x = 12 + i * 34, y0 = 16, h = 70, mid = y0 + h / 2, y = mid + clamp(d / MAX_DEFL, -1, 1) * (h / 2 - 4);
    return `<rect x="${x}" y="${y0}" width="24" height="${h}" fill="none" stroke="#2F8EC9" stroke-width="2" rx="3"/><line x1="${x + 2}" y1="${mid}" x2="${x + 22}" y2="${mid}" stroke="#4A6582" stroke-width="1.5"/>`
      + `<line x1="${x + 3}" y1="${y.toFixed(1)}" x2="${x + 21}" y2="${y.toFixed(1)}" stroke="#E8B894" stroke-width="3"/><text x="${x + 12}" y="12" fill="#87DCFF" font-size="11" font-family="VT323, ui-monospace, monospace" font-weight="700" text-anchor="middle">${labels[i]}</text>`;
  }).join('') + '</svg>';
}

export function createHelmDisplay({ compact = false, onHeading } = {}) {
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'hlm2', preserveAspectRatio: 'xMidYMid meet' });
  const T = (x, y, s, fill, size, anchor = 'start') => sv('text', { x, y, fill, 'font-size': size, 'text-anchor': anchor, ...MONO }, s);
  const box = (x, y, w, h) => sv('rect', { x, y, width: w, height: h, fill: 'none', stroke: C.line, 'stroke-width': 3, rx: 10 });

  // ---- static frame: titles and boxes ----
  svg.append(sv('rect', { x: 0, y: 0, width: W, height: H, fill: '#12161F' }),
    T(310, 30, 'BALLAST', C.lbl, 30), T(600, 30, 'AFT STEERING', C.lbl, 30), T(14, 160, 'BOW PLANES', C.lbl, 26), T(178, 252, 'THRUST', C.lbl, 26));

  // ---- top left: depth, heading, speed ----
  const readG = sv('g'); svg.append(box(8, 8, 290, 122), readG);
  // ---- ballast: four tanks ----
  const tankG = sv('g'); svg.append(tankG);
  // ---- scales: a vertical tick scale with a marker at the deflection ----
  const scale = (x, y, w, h, label) => {
    const g = sv('g'), mk = sv('g');
    g.append(sv('rect', { x, y, width: w, height: h, fill: 'none', stroke: C.line, 'stroke-width': 3, rx: 6 }), T(x + 8, y + 26, label, C.lbl, 24));
    for (let i = 0; i <= 12; i++) { const yy = y + 36 + ((h - 46) * i) / 12; g.append(sv('line', { x1: x + w - 6, y1: yy, x2: x + w - (i % 3 ? 16 : 26), y2: yy, stroke: C.lbl, 'stroke-width': 2 })); }
    g.append(sv('line', { x1: x + 4, y1: y + 36 + (h - 46) / 2, x2: x + w - 4, y2: y + 36 + (h - 46) / 2, stroke: C.dim, 'stroke-width': 2 }), mk);
    svg.append(g);
    return (deg) => {   // + = trailing edge down / to port: the marker below the middle line
      const yy = y + 36 + (h - 46) / 2 + clamp(deg / MAX_DEFL, -1, 1) * ((h - 46) / 2 - 4);
      mk.replaceChildren(sv('line', { x1: x + 6, y1: yy, x2: x + w - 30, y2: yy, stroke: C.mark, 'stroke-width': 3 }), sv('circle', { cx: x + w / 2 - 12, cy: yy, r: 9, fill: 'none', stroke: C.mark, 'stroke-width': 3 }));
    };
  };
  const aft = [['1', 'L PLANE'], ['2', 'U RUDDER'], ['3', 'R PLANE'], ['4', 'L RUDDER']].map(([n, t], i) => { const f = scale(600 + i * 100, 42, 86, 190, n); svg.append(T(600 + i * 100 + 43, 252, t, C.dim, 17, 'middle')); return f; });
  const bow = [scale(14, 172, 68, 236, 'P'), scale(90, 172, 68, 236, 'S')];
  // ---- thrust ----
  const thrG = sv('g'); svg.append(box(170, 262, 128, 148), thrG);
  // ---- artificial horizon and compass card ----
  const CX = 455, CY = 288, R = 78, RC = 122;
  const clipId = `ahclip${Math.random().toString(36).slice(2, 7)}`;
  const defs = sv('defs'), clip = sv('clipPath', { id: clipId }); clip.append(sv('circle', { cx: CX, cy: CY, r: R })); defs.append(clip);
  const ah = sv('g', { 'clip-path': `url(#${clipId})` }), ahMove = sv('g'); ah.append(ahMove);
  const card = sv('g'), cardFix = sv('g');
  svg.append(defs, sv('circle', { cx: CX, cy: CY, r: RC + 8, fill: '#0B0F1A', stroke: C.line, 'stroke-width': 3 }), card, ah, sv('circle', { cx: CX, cy: CY, r: R, fill: 'none', stroke: C.lbl, 'stroke-width': 3 }), cardFix);
  // horizon world (drawn once; moved by pitch and turned by roll): sky above, sea below, the pitch ladder every 5 degrees
  const PX = 7;   // px per degree of pitch (a line every 2.5 degrees: owner, 2026-11-30)
  ahMove.append(sv('rect', { x: CX - 300, y: CY - 600, width: 600, height: 600, fill: C.sky }), sv('rect', { x: CX - 300, y: CY, width: 600, height: 600, fill: C.sea }),
    sv('line', { x1: CX - 300, y1: CY, x2: CX + 300, y2: CY, stroke: '#D8E6F2', 'stroke-width': 3 }));
  for (let p = -25; p <= 25; p += 2.5) {
    if (!p) continue; const y = CY - p * PX, w = p % 5 ? 14 : 34;
    ahMove.append(sv('line', { x1: CX - w, y1: y, x2: CX + w, y2: y, stroke: '#D8E6F2', 'stroke-width': p % 5 ? 1.5 : 2, 'stroke-dasharray': p < 0 ? '6 4' : '' }));
    if (!(p % 5)) ahMove.append(T(CX + w + 5, y + 6, String(Math.abs(p)), '#D8E6F2', 17), T(CX - w - 5, y + 6, String(Math.abs(p)), '#D8E6F2', 17, 'end'));
  }
  // the fixed ship symbol in the middle, and the roll pointer on top
  cardFix.append(sv('path', { d: `M ${CX - 58} ${CY} H ${CX - 18} L ${CX} ${CY + 14} L ${CX + 18} ${CY} H ${CX + 58}`, fill: 'none', stroke: C.val, 'stroke-width': 5 }), sv('circle', { cx: CX, cy: CY, r: 4, fill: C.val }));
  const hdgBox = sv('g'); cardFix.append(hdgBox);
  // ---- vertical profile ----
  // the NAV page's profile (owner, 2026-11-30: "make it like the nav map's"), drawn on its own canvas and shown here as a picture
  const PFX = 636, PFY = 276, PFW = 354, PFH = 134, prof = createProfile(document.createElement('div'), { w: PFW, h: PFH });
  const profImg = sv('image', { x: PFX, y: PFY, width: PFW, height: PFH, preserveAspectRatio: 'none' }); let profN = -1;
  svg.append(box(PFX - 6, PFY - 6, PFW + 12, PFH + 12), sv('rect', { x: PFX, y: PFY, width: PFW, height: PFH, fill: '#0B0F1A' }), profImg, T(PFX + 150, PFY + 16, 'PROFILE', C.lbl, 18, 'middle'));
  // ---- NAV and NOE annunciators (owner, 2026-11-30): lit while on; tap to toggle ----
  // LNAV: lateral navigation, steering the plotted route (owner, 2026-12-01)
  const ann = [['LNAV', 138, toggleNav], ['NOE', 186, toggleNoe]].map(([t, y, fn]) => {
    const r = sv('rect', { x: 170, y, width: 128, height: 40, rx: 8, fill: '#0B0F1A', stroke: C.dim, 'stroke-width': 3 }), tx = T(234, y + 30, t, C.dim, 28, 'middle');
    const g = sv('g', { class: 'hlm-ann', style: 'cursor:pointer' }); g.append(r, tx); svg.append(g);
    g.addEventListener('click', (ev) => { ev.stopPropagation(); fn(); update(); });
    return { r, tx, set(on) { r.setAttribute('fill', on ? C.ok : '#0B0F1A'); r.setAttribute('stroke', on ? C.ok : C.dim); tx.setAttribute('fill', on ? '#071324' : C.dim); } };
  });

  // ---- tap the compass card: order that heading ----
  svg.addEventListener('click', (ev) => {
    const m = svg.getScreenCTM(); if (!m) return;
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse()), dx = p.x - CX, dy = p.y - CY, d = Math.hypot(dx, dy);
    if (d < R - 6 || d > RC + 14) return;
    const rel = (Math.atan2(dx, -dy) * 180) / Math.PI, h = Math.round((sim.s.heading + rel + 360) % 360);
    if (onHeading) onHeading(h);
  });

  const api = { state: {} };
  // ---- state for rates ----
  let cardKey = '';
  function update() {
    const now = performance.now(), m = helmModel(), s = sim.s, { pitch, roll, planes, rud, diff, A, ty, dhd, dz, pitchCmd } = m;
    // a scale shows + below its middle line, so the planes are drawn with the sign turned: nose-up plane above the middle
    m.aft.forEach((d, i) => aft[i](d));
    api.state = { planes, rud, pitch, roll, A };   // for tests
    m.bow.forEach((d, i) => bow[i](d));
    // read-outs: actual, and what is ordered when it differs
    const ord = (a, b, f) => (Math.abs(a - b) > (f || 0.5) ? b : null);
    const line = (y, k, val, o) => [T(20, y, k, C.lbl, 30), T(170, y, val, C.val, 34, 'end'), o != null ? T(288, y, `>${o}`, C.ord, 26, 'end') : null].filter(Boolean);
    const oSpd = s.throttle * sim.maxKt();
    // the standard order everywhere (owner, 2026-11-30): speed, depth, heading
    readG.replaceChildren(...line(42, 'SPEED', s.speed.toFixed(1), ord(s.speed, oSpd, 0.3) != null ? oSpd.toFixed(1) : null),
      ...line(80, 'DEPTH', String(Math.round(s.depth)), ord(s.depth, s.targetDepth, 2) != null ? Math.round(s.targetDepth) : null),
      ...line(118, 'HDG', pad3(s.heading), ord(0, Math.abs(dhd), 1) != null ? pad3(s.targetHeading) : null));
    // ballast: four tanks, forward pair and aft pair. Trim moves water forward to dive, aft to climb; an emergency blow empties them all.
    const { lvl, blow } = ballast(m);
    tankG.replaceChildren(...lvl.flatMap((p, i) => { const x = 310 + i * 52, y = 42, h = 78; return [
      sv('rect', { x, y, width: 40, height: h, rx: 14, fill: '#0B0F1A', stroke: C.lbl, 'stroke-width': 3 }),
      sv('rect', { x: x + 4, y: y + 4 + (h - 8) * (1 - p / 100), width: 32, height: (h - 8) * (p / 100), rx: 10, fill: blow ? C.bad : '#2F8EC9' }),
      T(x + 20, y + h + 26, String(i + 1), C.lbl, 26, 'middle')]; }), T(522, 86, blow ? 'BLOWING' : s.depth < 3 && !s.targetDepth ? 'SURFACED' : 'TRIMMED', blow ? C.bad : C.dim, 18));
    // thrust: port and starboard jets, or the fusion drive in super cruise
    const jets = [part('prop.port'), part('prop.stbd')], cmd = s.throttle, act = Math.min(1, s.speed / Math.max(1, sim.maxKt()));
    thrG.replaceChildren(...(s.cruise ? [T(234, 300, 'FUSION', C.ok, 24, 'middle'), sv('rect', { x: 186, y: 312, width: 96, height: 84, fill: 'none', stroke: C.lbl, 'stroke-width': 2 }), sv('rect', { x: 188, y: 314 + 80 * (1 - Math.min(1, s.speed / 100)), width: 92, height: 80 * Math.min(1, s.speed / 100), fill: C.ok })]
      : ['P', 'S'].flatMap((n, i) => { const x = 190 + i * 54, y = 290, h = 96, on = jets[i]; return [
        sv('rect', { x, y, width: 36, height: h, fill: 'none', stroke: on ? C.lbl : C.bad, 'stroke-width': 2 }),
        sv('rect', { x: x + 2, y: y + 2 + (h - 4) * (1 - (on ? act : 0)), width: 32, height: (h - 4) * (on ? act : 0), fill: '#3ddc84' }),
        sv('polygon', { points: `${x + 38},${y + (h - 4) * (1 - cmd) + 2} ${x + 48},${y + (h - 4) * (1 - cmd) - 4} ${x + 48},${y + (h - 4) * (1 - cmd) + 8}`, fill: C.ord }),
        T(x + 18, y + h + 20, on ? n : 'OFF', on ? C.lbl : C.bad, 18, 'middle')]; })));
    // artificial horizon
    ahMove.setAttribute('transform', `rotate(${-roll} ${CX} ${CY}) translate(0 ${pitch * PX})`);
    // compass card: turns with the heading; the ordered heading as an orange caret
    const hd = s.heading + ty;   // the card swings a little with the yaw
    const key = `${Math.round(hd * 4)}|${Math.round(s.targetHeading)}`;
    if (key !== cardKey) {
      cardKey = key; const kids = [];
      for (let d = 0; d < 360; d += 5) {
        const a = ((d - hd) * Math.PI) / 180, big = d % 30 === 0, r1 = RC - (big ? 18 : d % 10 ? 6 : 11);
        kids.push(sv('line', { x1: CX + Math.sin(a) * RC, y1: CY - Math.cos(a) * RC, x2: CX + Math.sin(a) * r1, y2: CY - Math.cos(a) * r1, stroke: C.lbl, 'stroke-width': big ? 3 : 2 }));
        if (big) { const t = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[d] || String(d / 10), rr = RC - 30; kids.push(T(CX + Math.sin(a) * rr, CY - Math.cos(a) * rr + 8, t, d % 90 ? C.lbl : C.val, d % 90 ? 20 : 24, 'middle')); }
      }
      const ta = ((s.targetHeading - hd) * Math.PI) / 180, tx = CX + Math.sin(ta) * (RC + 4), ty = CY - Math.cos(ta) * (RC + 4);
      if (Math.abs(dhd) > 0.5) kids.push(sv('polygon', { points: `${tx},${ty} ${tx + Math.sin(ta + 2.6) * 18},${ty - Math.cos(ta + 2.6) * 18} ${tx + Math.sin(ta - 2.6) * 18},${ty - Math.cos(ta - 2.6) * 18}`, fill: C.ord}));
      card.replaceChildren(...kids);
      hdgBox.replaceChildren(sv('polygon', { points: `${CX - 8},${CY - RC - 2} ${CX + 8},${CY - RC - 2} ${CX},${CY - RC + 12}`, fill: C.val }),
        sv('rect', { x: CX - 40, y: CY - RC - 44, width: 80, height: 38, fill: '#0B0F1A', stroke: C.val, 'stroke-width': 3, rx: 6 }), T(CX, CY - RC - 15, pad3(s.heading), C.val, 32, 'middle'));
    }
    // vertical profile along the heading, 4 nm ahead: redrawn by profile.js at most once a second, copied here when it changes
    prof.draw(s, 4); if (prof.n !== profN) { profN = prof.n; profImg.setAttribute('href', prof.canvas.toDataURL()); }
    ann[0].set(!!s.wpt); ann[1].set(!!s.hug);
  }
  const m = document.createElement('div'); m.className = 'bd bd-helm2' + (compact ? ' compact' : ''); m.append(svg);
  api.m = m; api.update = update;
  return api;
}
