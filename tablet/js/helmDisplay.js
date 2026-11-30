// The bridge HLM page (owner, 2026-11-30): a ship-control panel in the 90s style.
//   top left: depth, heading, speed (actual, and what is ordered)      top middle: the four ballast tanks
//   top right: AFT STEERING, four scales: 1 left stern plane, 2 upper rudder, 3 right stern plane, 4 lower rudder
//   left: BOW PLANES, port and starboard                                lower left: THRUST (port and starboard jets, or the fusion drive)
//   centre: artificial horizon with a pitch ladder, inside a compass card; heading on top; tap the card to order a heading
//   lower right: vertical profile along the heading
// The sim has no pitch or control surfaces of its own: they are worked out from what the ship is doing (dive rate, turn rate, and how far
// she is from the ordered depth and heading), so the gauges always agree with the ship's motion.
import { sim } from './sim.js';
import { profileSamples } from './profile.js';
import { part, eng } from './engineering.js';

const NS = 'http://www.w3.org/2000/svg', W = 1000, H = 420, KT_MPS = 0.5144;
const sv = (t, a = {}, text) => { const n = document.createElementNS(NS, t); for (const k in a) n.setAttribute(k, a[k]); if (text != null) n.textContent = text; return n; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pad3 = (n) => String(Math.round(((n % 360) + 360) % 360)).padStart(3, '0');
const C = { lbl: '#9fb8ff', val: '#ffe14a', ord: '#ffb020', line: '#5a7bd8', dim: '#4c5f8a', ok: '#64ffda', sky: '#2f5fcf', sea: '#123a6b', bad: '#ff5c5c', mark: '#ff7ad9' };
const MONO = { 'font-family': 'VT323, ui-monospace, Menlo, monospace', 'font-weight': 700 };
const MAX_DEFL = 30;   // degrees of control surface deflection shown at the ends of a scale

// ---- the ship's attitude and her control surfaces (owner, 2026-11-30), worked out from her motion. One copy for every screen that shows them:
// the HLM panel and Marcus's two small monitors. Called by each; within 30 ms it hands back the same answer.
let mLast = null, mVs = 0, mTr = 0, mMemo = null;
export function helmModel() {
  const nowMs = performance.now(); if (mMemo && nowMs - mMemo.at < 30) return mMemo;
    const s = sim.s, now = nowMs;
    if (mLast) { const dt = Math.max(0.05, (now - mLast.t) / 1000); mVs = mVs * 0.85 + 0.15 * ((s.depth - mLast.depth) / dt); let dh = ((s.heading - mLast.heading + 540) % 360) - 180; mTr = mTr * 0.85 + 0.15 * (dh / dt); }
    mLast = { t: now, depth: s.depth, heading: s.heading }; const vs = mVs, tr = mTr;
    const v = Math.max(0.3, s.speed * KT_MPS), t = now / 1000;
    // turbulence (owner, 2026-11-30): a little always (eddies and currents), more with speed, a lot in super cruise, and the sea state near
    // the surface. Smooth, not jumpy: a few slow waves mixed. It moves the horizon, and the autopilot's planes and rudders fight it.
    const surf = s.docked ? 0 : clamp(1 - s.depth / 40, 0, 1), A = s.docked ? 0.15 : 0.25 + 0.7 * Math.min(1, s.speed / 14) + (s.cruise ? 2.2 * Math.min(1, s.speed / 100) : 0) + 2.2 * surf;
    const wave = (a, b, c) => (Math.sin(1.3 * t + a) + 0.6 * Math.sin(2.9 * t + b) + 0.8 * Math.sin(0.47 * t + c)) / 2.4;
    const tp = A * wave(0.3, 1.7, 4.1), tro = A * 1.4 * wave(2.2, 0.4, 5.3), ty = A * 0.4 * wave(4.4, 3.1, 0.9);
    const pitch0 = s.docked ? 0 : clamp((-Math.atan2(vs, v) * 180) / Math.PI, -20, 20);   // nose up = positive (climbing: depth falling)
    const pitch = clamp(pitch0 + tp, -25, 25), roll = s.docked ? tro * 0.3 : clamp(tr * 2.2 * Math.min(1, s.speed / 8) + tro, -25, 25);
    const dz = s.targetDepth - s.depth, dhd = ((s.targetHeading - s.heading + 540) % 360) - 180;
    // the control model: an autopilot on the planes and rudders. The planes hold the small steady angle a climb or dive needs, plus a
    // correction for the error and the turbulence; the rudders hold a steady angle in a turn. At rest every surface sits in the middle
    // of its scale, twitching against the sea.
    const pitchCmd = s.docked ? 0 : clamp(-dz / 40, -1, 1) * 20;                     // the pitch wanted (nose up to climb)
    const turnCmd = s.docked ? 0 : clamp(dhd / 10, -1, 1) * 3;                       // the turn rate wanted, degrees a second
    const planes = s.docked ? 0 : clamp(0.35 * pitchCmd + 0.9 * (pitchCmd - pitch0) - 1.6 * tp, -MAX_DEFL, MAX_DEFL);   // + = nose up
    const rud = s.docked ? 0 : clamp(4 * turnCmd + 3 * (turnCmd - tr) - 2.5 * ty, -MAX_DEFL, MAX_DEFL);              // + = to starboard
    const diff = clamp(-roll * 0.5, -8, 8);                                          // the stern planes work against each other to hold her level
  mMemo = { at: nowMs, pitch, roll, planes, rud, diff, A, ty, dhd, pitchCmd,
    aft: [-(planes + diff), rud, -(planes - diff), rud], bow: [-clamp(0.8 * planes - 0.5 * diff, -MAX_DEFL, MAX_DEFL), -clamp(0.8 * planes + 0.5 * diff, -MAX_DEFL, MAX_DEFL)] };
  return mMemo;
}

/** Marcus's two small monitors (owner, 2026-11-30): a mini horizon on the left, the four aft control surfaces on the right. SVG text. */
export function miniHorizon() {
  const m = helmModel(), W = 150, H = 96, cx = 75, cy = 48, R = 38, k = 2.2;
  const lad = [-10, -5, 5, 10].map((p) => `<line x1="${cx - (p % 10 ? 8 : 14)}" y1="${cy - p * k}" x2="${cx + (p % 10 ? 8 : 14)}" y2="${cy - p * k}" stroke="#e6f1ff" stroke-width="1.2"${p < 0 ? ' stroke-dasharray="3 2"' : ''}/>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="100%"><defs><clipPath id="mhc"><circle cx="${cx}" cy="${cy}" r="${R}"/></clipPath></defs><rect width="${W}" height="${H}" fill="#120e1c"/>`
    + `<g clip-path="url(#mhc)"><g transform="rotate(${(-m.roll).toFixed(1)} ${cx} ${cy}) translate(0 ${(m.pitch * k).toFixed(1)})"><rect x="0" y="-200" width="${W}" height="${200 + cy}" fill="#2f5fcf"/><rect x="0" y="${cy}" width="${W}" height="200" fill="#123a6b"/><line x1="0" y1="${cy}" x2="${W}" y2="${cy}" stroke="#e6f1ff" stroke-width="2"/>${lad}</g></g>`
    + `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="#9fb8ff" stroke-width="2"/><path d="M ${cx - 24} ${cy} H ${cx - 8} L ${cx} ${cy + 6} L ${cx + 8} ${cy} H ${cx + 24}" fill="none" stroke="#ffe14a" stroke-width="3"/></svg>`;
}
export function miniSteering() {
  const m = helmModel(), W = 150, H = 96, labels = ['1', '2', '3', '4'];
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="100%"><rect width="${W}" height="${H}" fill="#120e1c"/>` + m.aft.map((d, i) => {
    const x = 12 + i * 34, y0 = 16, h = 70, mid = y0 + h / 2, y = mid + clamp(d / MAX_DEFL, -1, 1) * (h / 2 - 4);
    return `<rect x="${x}" y="${y0}" width="24" height="${h}" fill="none" stroke="#5a7bd8" stroke-width="2" rx="3"/><line x1="${x + 2}" y1="${mid}" x2="${x + 22}" y2="${mid}" stroke="#4c5f8a" stroke-width="1.5"/>`
      + `<line x1="${x + 3}" y1="${y.toFixed(1)}" x2="${x + 21}" y2="${y.toFixed(1)}" stroke="#ff7ad9" stroke-width="3"/><text x="${x + 12}" y="12" fill="#9fb8ff" font-size="11" font-family="VT323, ui-monospace, monospace" font-weight="700" text-anchor="middle">${labels[i]}</text>`;
  }).join('') + '</svg>';
}

export function createHelmDisplay({ compact = false, onHeading } = {}) {
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'hlm2', preserveAspectRatio: 'xMidYMid meet' });
  const T = (x, y, s, fill, size, anchor = 'start') => sv('text', { x, y, fill, 'font-size': size, 'text-anchor': anchor, ...MONO }, s);
  const box = (x, y, w, h) => sv('rect', { x, y, width: w, height: h, fill: 'none', stroke: C.line, 'stroke-width': 3, rx: 10 });

  // ---- static frame: titles and boxes ----
  svg.append(sv('rect', { x: 0, y: 0, width: W, height: H, fill: '#1a1424' }),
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
  svg.append(defs, sv('circle', { cx: CX, cy: CY, r: RC + 8, fill: '#120e1c', stroke: C.line, 'stroke-width': 3 }), card, ah, sv('circle', { cx: CX, cy: CY, r: R, fill: 'none', stroke: C.lbl, 'stroke-width': 3 }), cardFix);
  // horizon world (drawn once; moved by pitch and turned by roll): sky above, sea below, the pitch ladder every 5 degrees
  const PX = 7;   // px per degree of pitch (a line every 2.5 degrees: owner, 2026-11-30)
  ahMove.append(sv('rect', { x: CX - 300, y: CY - 600, width: 600, height: 600, fill: C.sky }), sv('rect', { x: CX - 300, y: CY, width: 600, height: 600, fill: C.sea }),
    sv('line', { x1: CX - 300, y1: CY, x2: CX + 300, y2: CY, stroke: '#e6f1ff', 'stroke-width': 3 }));
  for (let p = -25; p <= 25; p += 2.5) {
    if (!p) continue; const y = CY - p * PX, w = p % 5 ? 14 : 34;
    ahMove.append(sv('line', { x1: CX - w, y1: y, x2: CX + w, y2: y, stroke: '#e6f1ff', 'stroke-width': p % 5 ? 1.5 : 2, 'stroke-dasharray': p < 0 ? '6 4' : '' }));
    if (!(p % 5)) ahMove.append(T(CX + w + 5, y + 6, String(Math.abs(p)), '#e6f1ff', 17), T(CX - w - 5, y + 6, String(Math.abs(p)), '#e6f1ff', 17, 'end'));
  }
  // the fixed ship symbol in the middle, and the roll pointer on top
  cardFix.append(sv('path', { d: `M ${CX - 58} ${CY} H ${CX - 18} L ${CX} ${CY + 14} L ${CX + 18} ${CY} H ${CX + 58}`, fill: 'none', stroke: C.val, 'stroke-width': 5 }), sv('circle', { cx: CX, cy: CY, r: 4, fill: C.val }));
  const hdgBox = sv('g'); cardFix.append(hdgBox);
  // ---- vertical profile ----
  const PFX = 636, PFY = 276, PFW = 354, PFH = 134, profG = sv('g'); svg.append(box(PFX - 6, PFY - 6, PFW + 12, PFH + 12), profG);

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
    const now = performance.now(), m = helmModel(), s = sim.s, { pitch, roll, planes, rud, diff, A, ty, dhd, pitchCmd } = m;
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
    const e = eng(), blow = !!e.blowing, trim = clamp(-pitchCmd / 20, -1, 1);
    const lvl = [55 + trim * 30, 55 + trim * 30, 55 - trim * 30, 55 - trim * 30].map((x) => (blow ? 4 : s.depth < 3 && !s.targetDepth ? 8 : clamp(x, 5, 95)));
    tankG.replaceChildren(...lvl.flatMap((p, i) => { const x = 310 + i * 52, y = 42, h = 78; return [
      sv('rect', { x, y, width: 40, height: h, rx: 14, fill: '#0c0a14', stroke: C.lbl, 'stroke-width': 3 }),
      sv('rect', { x: x + 4, y: y + 4 + (h - 8) * (1 - p / 100), width: 32, height: (h - 8) * (p / 100), rx: 10, fill: blow ? C.bad : '#3a8fd8' }),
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
        sv('rect', { x: CX - 40, y: CY - RC - 44, width: 80, height: 38, fill: '#0c0a14', stroke: C.val, 'stroke-width': 3, rx: 6 }), T(CX, CY - RC - 15, pad3(s.heading), C.val, 32, 'middle'));
    }
    // vertical profile along the heading, 4 nm ahead
    const pts = profileSamples(s, 4), known = pts.filter((x) => x != null);
    const bot = Math.max(30, ...known, s.depth + 20, s.targetDepth + 20) * 1.08, X = (i) => PFX + (PFW * i) / (pts.length - 1), Y = (m) => PFY + (PFH * clamp(m, 0, bot)) / bot;
    let d = ''; pts.forEach((m, i) => { if (m == null) return; d += `${d ? 'L' : 'M'}${X(i).toFixed(1)},${Y(m).toFixed(1)} `; });
    const near = known.some((m) => m - s.depth < 20);
    profG.replaceChildren(sv('rect', { x: PFX, y: PFY, width: PFW, height: PFH, fill: '#0c0a14' }),
      d ? sv('path', { d: `${d}L${X(pts.length - 1)},${PFY + PFH} L${PFX},${PFY + PFH} Z`, fill: near ? 'rgba(255,120,60,.45)' : 'rgba(70,140,200,.5)', stroke: near ? C.ord : '#82c8ff', 'stroke-width': 2 }) : T(PFX + PFW / 2, PFY + 70, 'NO CHART', C.dim, 22, 'middle'),
      Math.abs(s.targetDepth - s.depth) > 2 ? sv('line', { x1: PFX, y1: Y(s.targetDepth), x2: PFX + PFW, y2: Y(s.targetDepth), stroke: C.ord, 'stroke-width': 2, 'stroke-dasharray': '6 5' }) : null,
      sv('polygon', { points: `${PFX + 4},${Y(s.depth) - 7} ${PFX + 4},${Y(s.depth) + 7} ${PFX + 22},${Y(s.depth)}`, fill: C.val }),
      T(PFX + 8, PFY + 22, 'PROFILE', C.lbl, 22), T(PFX + PFW - 4, PFY + 20, `${Math.round(bot)} m · 4 nm`, C.lbl, 16, 'end'));
  }
  const m = document.createElement('div'); m.className = 'bd bd-helm2' + (compact ? ' compact' : ''); m.append(svg);
  api.m = m; api.update = update;
  return api;
}
