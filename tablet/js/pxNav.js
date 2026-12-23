// The Main display's NAV page as native pixels (Display > Consoles: Retro, owner 2026-12-06). docs/RETRO_SKIN_PLAN.md.
// The same chart as the HD page (nd.js), redrawn for 320 x 240:
//   chart y 17-216: sea floor contours (coast amber, shelf and deep lines in blues, fine 10 m lines where charted or in the sonar ring),
//   the area limit hatched red, the Route (amber, dashed), mission boxes, sites (triangles), traffic (affiliation frames), AURAs,
//   Remora, the Tern, the ship and her one-hour vector, a scale bar; the range top right, the orientation top left.
//   keys y 196-238 in two banks (pxKeys.js): top DEST, ROUTE, LNAV, PAN (the actions); bottom RNG -, RNG +, SHW, CTR/AHD, N UP/HDG (the view). A lat/lon grid, and the position log (pxNavLog.js) after the owner's concept art.
// Readability decisions (owner's rules in pxMain.js): one line of text per contact (its name; the rest is in the box a tap opens),
// site names only out to 16 nm, labels skipped where they would overlap, numbers in 1x glyphs.
import { sim, toward, auraName, AURA_CODES, MAP_SWEEP_NM, LISTEN_DPS, auraRingNm, AURA_LINK_NM, patternPoints } from './sim.js';
const SURVEY_PULSE_NM = 3;   // survey.js SURVEY_CHART_NM (as nd.js: not imported)
import { buoysNear } from './channelNav.js';
import { posText, drawLog } from './pxNavLog.js';
import { drawFill } from './pxNavFill.js';
import { AFF, FEATURE, markShape, tri, diamond, ownShip, iconLook, ghostMark, beaconMark, ageShort } from './pxMarks.js';
import { ghostsFor, contactsFor } from './sonar.js';
import { viaAuras } from './contactFacts.js';
import { seafloor } from './seafloor.js';
import { chartShips, shownName, idName, declaredAs } from './traffic.js';
import { shuttle } from './bayops.js';
import { affiliation, placeAffiliation } from './contactIcons.js';
import { scrollBar } from './pxScroll.js';
import { keyBank } from './pxKeys.js';
import { tone, strengthOf, noteLine, fading, auraAim } from './pxTrace.js';

/** The depth numbers on the major contours (B-098): which levels get one, by the chart's range, so a far-out chart is not a column of numbers. Multiples of this many metres. */
export const depthStep = (range) => (range <= 8 ? 100 : range <= 32 ? 500 : 1000);
/** the depth numbers of the last drawing (for tests): where the labelled lines met the edges, and which numbers were placed */
export const navDepth = { hits: 0, placed: [] };
export const RANGES = [0.5, 1, 2, 4, 8, 16, 32, 64, 128, 256];
export const TYPES = { reef: 'Reef', wreck: 'Wreck', vent: 'Hydrothermal vent', dock: 'Port', base: 'Base', colony: 'Undersea colony', mine: 'Mine', platform: 'Platform', canyon: 'Canyon', seamount: 'Seamount' };
/** What a site is, for its shape: port, base, colony, mine, platform, or a plain site (a triangle). */
const siteKind = (poi) => (poi.type !== 'dock' ? 'site' : ['base', 'colony', 'mine', 'platform'].includes(poi.kind) ? poi.kind : 'port');
const C = { bg: '#0B0F1A', coast: '#FFA300', shallow: '#C98E68', lbl: '#87DCFF', txt: '#A6BCCF', white: '#D8E6F2', dim: '#4A6582', amber: '#FFB838',
  yel: '#FFE066', ok: '#5CD1D4', bad: '#E04358', ink: '#071324', key: '#1D2B53', keyHi: '#263B59', panel: '#12161F', line: '#2F8EC9' };
const pad3 = (n) => String(Math.round(((n % 360) + 360) % 360)).padStart(3, '0');
export const CH = { x: 0, y: 17, w: 320, h: 177 };   // the chart's box on the screen; two key rows below it from y 196, as the other pages

/** state: { range, up: 'north'|'hdg', ahead, picked, sel } kept by mainDisplay; act: { zoom(d), cycleUp(), toggleAhead(), lnav(), pick(x) }
 *  box: the chart's box (the bridge's screens give the whole screen); keys: false on the bridge's screens, where the desk pads are the controls (owner, 2026-12-08) */
export function drawNav(scr, st, act, box = CH, { keys: withKeys = true, auras = null, chrome = true } = {}) {   // auras: { sel } the AURA page: bigger AURAs a tap can pick ({ kind: 'aura', n }), the picked one ringed
  const s = sim.s, W = box.w, H = box.h, ox = box.x, oy = box.y, cx = ox + W / 2, cy = oy + H / 2, R = Math.min(W, H) / 2 - 8;
  const small = scr.coarse && scr.w < 250, edge = small ? 7 : 0;   // the small desk display: part of the box is behind the frame, and no room for grid labels
  const logDx = scr.infoBars ? Math.round((scr.w * 240) / 1430) : 0;   // the info bar over the chart's left corner is 240 of the window's 1430 stage px wide
  const upDeg = st.upDeg != null ? st.upDeg : st.up === 'north' ? 0 : s.heading, hr = (upDeg * Math.PI) / 180, hc = Math.cos(hr), hs = Math.sin(hr);
  // the centre: the ship, or half a screen ahead of her (look-ahead)
  let c = { lat: s.lat, lon: s.lon };
  if (st.pan) c = { lat: st.pan.lat, lon: st.pan.lon };   // the bridge desk's PAN: the chart centred where it was panned to
  else if (st.ahead) {
    const sa = ((s.heading - upDeg) * Math.PI) / 180, room = Math.min(Math.abs(Math.sin(sa)) > 1e-3 ? W / 2 / Math.abs(Math.sin(sa)) : 1e9, Math.abs(Math.cos(sa)) > 1e-3 ? H / 2 / Math.abs(Math.cos(sa)) : 1e9);
    const d = Math.min(st.range * 1.5, ((0.6 * room) / R) * st.range), a = (s.heading * Math.PI) / 180;
    c = { lat: s.lat + (Math.cos(a) * d) / 60, lon: s.lon + (Math.sin(a) * d) / (60 * Math.cos((s.lat * Math.PI) / 180)) };
  }
  const scale = R / st.range, kx = 60 * Math.cos((c.lat * Math.PI) / 180) * scale, ky = 60 * scale;
  // east/north pixels from the centre -> screen (turned for HDG up), and back
  const rot = (e, n) => ({ x: cx + e * hc - n * hs, y: cy - (e * hs + n * hc) });
  const P = (lon, lat) => rot((lon - c.lon) * kx, (lat - c.lat) * ky);
  const at = (o) => P(o.lon, o.lat);
  const unrot = (x, y) => { const e1 = x - cx, n1 = cy - y; return { e: e1 * hc + n1 * hs, n: -e1 * hs + n1 * hc }; };
  const inChart = (x, y, m = 0) => x >= ox - m && x < ox + W + m && y >= oy - m && y < oy + H + m;
  const clipPick = (col) => (i, x, y) => (inChart(x, y) ? col : null);
  scr.rect(ox, oy, W, H, C.bg);
  const on = (k) => st[k] !== false;   // SHOW menu toggles (contours, fill, grid, names); missing = on, except fill (off until chosen)

  // ---- sea floor ----
  const depthHits = [];   // where the labelled contours meet the chart's left and right edges: { l (negative metres), y, right }
  if (seafloor.ready) {
    // depth fill (SHOW > FILL): bands from shallow (light) to deep (dark); rebuilt when the view moves, and every 5 s as charting goes on
    const reach = Math.hypot(W, H) / 2 + 4, dLon = reach / kx, dLat = reach / ky;
    // the segments of a contour level as the chart draws them; the land fill walks the same ones (pxNavFill.js), so the green meets the orange line exactly
    const forSegs = (lv, fn) => {
      for (const ln of lv.lines) {
        if (ln.x1 < c.lon - dLon || ln.x0 > c.lon + dLon || ln.y1 < c.lat - dLat || ln.y0 > c.lat + dLat) continue;
        if ((ln.x1 - ln.x0) * kx < 2 && (ln.y1 - ln.y0) * ky < 2) continue;   // a loop smaller than a pixel would only be a speck
        const a = ln.a, n = a.length / 2; let p0 = P(a[0], a[1]), first = true;
        for (let i = 1; i < n; i++) {
          const p1 = P(a[i * 2], a[i * 2 + 1]);
          if (Math.abs(p1.x - p0.x) + Math.abs(p1.y - p0.y) < 1 && i < n - 1) continue;   // under a pixel: skip ahead
          if (inChart(p0.x, p0.y, 2) || inChart(p1.x, p1.y, 2)) { fn(p0, p1, first); first = false; }
          p0 = p1;
        }
      }
    };
    // a changed coast (tiles loading in) must rebuild the cached green: its identity goes in the key
    const fillCoastId = (sf) => { const lv = sf.rough && sf.rough.find((l) => l.l === 0); return lv ? sf.rough.length + ':' + lv.lines.length : 'none'; };
    const coastSegs = () => { const lv = seafloor.rough.find((l) => l.l === 0), out = []; if (lv) forSegs(lv, (p0, p1) => out.push(p0.x | 0, p0.y | 0, p1.x | 0, p1.y | 0)); return Int32Array.from(out); };
    drawFill(scr, box, (x, y) => { const u = unrot(x, y); return { lat: c.lat + u.n / ky, lon: c.lon + u.e / kx }; }, [Math.round(c.lat * ky * 8), Math.round(c.lon * kx * 8), st.range, upDeg.toFixed(2), box.x, box.y, box.w, box.h, fillCoastId(seafloor), st.fill ? Math.floor(Date.now() / 5000) : 0].join(), !st.fill, coastSegs);
    // depth numbers on the major contours, at the chart's left and right edges (owner, 2026-12-21, B-098): while a level that is to be labelled is drawn, note where its segments cross
    // the two edge columns (no second pass over the lines); the numbers are queued with the other labels below
    const marks3 = on('contours') && !small ? depthStep(st.range) : 0, edgeL = ox + edge + 1, edgeR = ox + W - edge - 2, yLo = oy + 24 + edge, yHi = oy + H - 24 - edge;
    const cross = (l, p0, p1, clip) => {
      for (const xe of [edgeL, edgeR]) {
        if ((p0.x - xe) * (p1.x - xe) >= 0 || p0.x === p1.x) continue;
        const y = p0.y + ((xe - p0.x) / (p1.x - p0.x)) * (p1.y - p0.y); if (y < yLo || y > yHi || (clip && !clip(xe, y))) continue;
        depthHits.push({ l, y: Math.round(y), right: xe === edgeR });
      }
    };
    const lines = (levels, colFor, dash, clip, tag) => {
      for (const lv of levels) {
        const col = colFor(lv.l); if (!col) continue;
        const lab = tag && marks3 && lv.l < 0 && lv.l % marks3 === 0;
        if (!dash && !clip) { scr.batch(col, { x: ox, y: oy, w: W, h: H }, (seg) => forSegs(lv, (p0, p1) => { seg(p0.x, p0.y, p1.x, p1.y); if (lab) cross(lv.l, p0, p1); })); continue; }   // one stroke for the whole level (HD)
        let k = 0;
        forSegs(lv, (p0, p1, first) => { if (first) k = 0; k += scr.line(p0.x, p0.y, p1.x, p1.y, col, (j, x, y) => (inChart(x, y) && (!clip || clip(x, y)) && (!dash || ((k + j) % 6) < 3) ? col : null)); if (lab) cross(lv.l, p0, p1, clip); });
      }
    };
    // the coast always; the rough depth lines only with CONTOURS on and FILL off (the fill's band edges are those lines)
    lines(seafloor.rough, (l) => (l === 0 ? C.coast : !on('contours') || st.fill ? null : l > -100 ? '#1E5B91' : l > -500 ? '#2673AD' : '#2F8EC9'), false, null, true);
    if (seafloor.c120 && on('contours')) lines(seafloor.c120, () => '#829BB3', true);   // 120 m: super cruise needs this much water
    // fine contours where charted, and in the live sonar ring (out to 16 nm range: further out they only clutter)
    if (st.range <= 16) {
      // what each sonar charts (as nd.js): a site survey's pulses, the ship's mapping ring (8 nm while a full sweep runs; none with the mapping sonar off, B-105), each AURA's own range.
      // nm: the dashed ring; live: what shows charted right now (a sweep shows what it has reached, not its whole 8 nm)
      const sw = s.snr && s.snr.sweep, swNow = sw && (sw.src === 'ship' || sw.src == null);
      const sv = s.survey && (s.pois || []).find((q) => q.id === s.survey.id);
      const live = [...(sv ? [{ lat: sv.lat, lon: sv.lon, nm: SURVEY_PULSE_NM, live: Math.max(0.2, s.survey.nm || 0) }] : []),
        ...(s.sonar && (s.mapping !== false || swNow) ? [{ lat: s.lat, lon: s.lon, nm: swNow ? MAP_SWEEP_NM : sim.fineNm(s), live: sim.fineNm(s) }] : []),
        ...(s.auras || []).filter((q) => !q.dark && !q.dead).map((q) => ({ lat: q.lat, lon: q.lon, nm: auraRingNm(q) }))];
      const view = seafloor.chartView(c.lat - dLat, c.lat + dLat, c.lon - dLon, c.lon + dLon);
      const tiles = seafloor.loadTiles([...view.keys, ...live.flatMap((q) => seafloor.tilesNear(q.lat, q.lon, q.nm))], () => {});
      if (tiles.length) {
        const rects = view.runs.map((r) => ({ e0: (r.lon0 - c.lon) * kx, e1: (r.lon1 - c.lon) * kx, n0: (r.lat0 - c.lat) * ky, n1: (r.lat1 - c.lat) * ky }));
        const rings = live.map((q) => ({ e: (q.lon - c.lon) * kx, n: (q.lat - c.lat) * ky, r2: ((q.live || q.nm) * scale) ** 2, R: seafloor.reach(q.lat, q.lon, q.live || q.nm) }));
        const clip = (x, y) => { const u = unrot(x, y); return rings.some((g) => (u.e - g.e) ** 2 + (u.n - g.n) ** 2 <= g.r2 && seafloor.losClear(g.R, (u.e - g.e) / scale, (u.n - g.n) / scale)) || rects.some((r) => u.e >= r.e0 && u.e <= r.e1 && u.n >= r.n0 && u.n <= r.n1); };
        const [c100, cMin] = st.fill ? ['#4A6582', '#263B59'] : ['#2673AD', '#174575'];   // over the fill: grey-blue, so the lines still show on the bands
        const fine = (l) => (l === 0 ? null : l >= -20 ? C.shallow : !(l > -200 || (l > -1000 ? l % 20 === 0 : l > -3500 ? l % 50 === 0 : l % 100 === 0)) ? null : l % 100 === 0 ? c100 : cMin);
        if (on('contours')) for (const t of tiles) lines(t, fine, false, clip, true);   // the sweep and survey glow below show even with contours off: the sonar at work
        // the mapping sonar at work (owner, 2026-11-30): contours light as the sound passes over them. A full map sweep: one pulse out to
        // MAP_SWEEP_NM (yellow); a site survey: a pulse every 4 s out to 3 nm (teal). Lit inside a ring just behind the pulse front.
        const glow = (gx, gy, r0, r1, col) => {
          const e0 = (gx - c.lon) * kx, n0 = (gy - c.lat) * ky, a2 = (Math.max(0, r0) * scale) ** 2, b2 = (r1 * scale) ** 2;
          for (const t of tiles) lines(t, (l) => (fine(l) ? col : null), false, (x, y) => { const u = unrot(x, y), d2 = (u.e - e0) ** 2 + (u.n - n0) ** 2; return d2 >= a2 && d2 <= b2 && clip(x, y); });
        };
        if (swNow) { const r = (Math.min(360, sw.az || 0) / 360) * MAP_SWEEP_NM; glow(s.lon, s.lat, r - 1, r - 0.35, '#873B1E'); glow(s.lon, s.lat, r - 0.35, r, '#FFE066'); }
        if (sv) { const r = ((Date.now() / 4000) % 1) * SURVEY_PULSE_NM; glow(s.lon, s.lat, r - 0.5, r - 0.1, '#36B0BA'); glow(s.lon, s.lat, r - 0.1, r, '#87DCFF'); }   // from the ship (owner, 2026-12-09)
      }
      // the pulse fronts, over the contours
      if (swNow) circle(scr, at(s), ((Math.min(360, sw.az || 0) / 360) * MAP_SWEEP_NM) * scale, '#FFE066', inChart);
      if (sv) circle(scr, at(s), ((Date.now() / 4000) % 1) * SURVEY_PULSE_NM * scale, '#5CD1D4', inChart);
      // the sonar's mapping ring: dashed
      for (const q of live) { const p = at(q), r = q.nm * scale, n = Math.max(24, Math.ceil(r * 6.3)); for (let i = 0; i < n; i++) { if (i % 6 > 2) continue; const t = (i / n) * 6.2832, x = Math.round(p.x + Math.sin(t) * r), y = Math.round(p.y - Math.cos(t) * r); if (inChart(x, y)) scr.px(x, y, '#1C7082'); } }   // dashes: 3 pixels on, 3 off
    }
    // the area limit: outside the charted area, hatched red (sampled every 4 px; cached while the view stands still)
    const key = [c.lat.toFixed(3), c.lon.toFixed(3), st.range, Math.round(upDeg)].join();
    if (limitCache.key !== key) {
      const out = []; for (let y = 0; y < H; y += 4) for (let x = 0; x < W; x += 4) { const u = unrot(ox + x + 2, oy + y + 2); if (!seafloor.inside(c.lat + u.n / ky, c.lon + u.e / kx)) out.push([x, y]); }
      limitCache.key = key; limitCache.out = out;
    }
    for (const [x, y] of limitCache.out) for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if ((x + i + y + j) % 5 === 0) scr.px(ox + x + i, oy + y + j, '#8A1F31');
  }

  // ---- the latitude and longitude grid (owner's concept art, 2026-12-06): a line every few minutes or degrees, labelled at the chart's edge ----
  const gridLabels = [];
  if (on('grid')) {
    const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200];   // minutes of arc
    const step = (STEPS.find((m) => (m / 60) * Math.min(kx, ky) >= 58) || 1200) / 60, reach = Math.hypot(W, H) / 2 + 4, dLon = reach / kx, dLat = reach / ky;   // step: a label (about 45 px) fits between two lines
    const G = '#544F63', clipEnd = (a, b) => {   // the segment a-b cut to the chart box: its two ends
      const pts = []; for (let i = 0; i <= 64; i++) { const x = a.x + ((b.x - a.x) * i) / 64, y = a.y + ((b.y - a.y) * i) / 64; if (inChart(x, y)) pts.push({ x, y }); }
      return pts.length ? [pts[0], pts[pts.length - 1]] : null; };
    for (let lon = Math.ceil((c.lon - dLon) / step) * step; lon <= c.lon + dLon; lon += step) {
      const a = P(lon, c.lat - dLat), b = P(lon, c.lat + dLat); scr.line(a.x, a.y, b.x, b.y, G, clipPick(G));
      const e = clipEnd(a, b); if (e) { const hi = e[0].y < e[1].y ? e[0] : e[1]; gridLabels.push([posText(lon, 'lon', step), hi.x + 2, Math.max(oy + 12, hi.y + 12)]); }   // along the top, under the range
    }
    for (let lat = Math.ceil((c.lat - dLat) / step) * step; lat <= c.lat + dLat; lat += step) {
      const a = P(c.lon - dLon, lat), b = P(c.lon + dLon, lat); scr.line(a.x, a.y, b.x, b.y, G, clipPick(G));
      const e = clipEnd(a, b); if (e) { const lf = e[0].x < e[1].x ? e[0] : e[1]; gridLabels.push([posText(lat, 'lat', step), Math.max(ox + 2 + logDx, lf.x + 2), lf.y - 9]); }
    }
  }
  // ---- the passive listen sweep: a turning beam from the ship, bright near her and fading out (owner, 2026-11-30) ----
  const shipAt = at(s);
  if (s.listen && s.sonar) {
    const brg = ((s.clock - s.listen.t0) * LISTEN_DPS) % 360, a = ((brg - upDeg) * Math.PI) / 180, L = Math.max(st.range * 1.2, 8) * scale;
    scr.line(shipAt.x, shipAt.y, shipAt.x + Math.sin(a) * L, shipAt.y - Math.cos(a) * L, null, (j, x, y) => (inChart(x, y) ? (j < L * 0.35 ? '#87DCFF' : j < L * 0.7 ? '#2F8EC9' : '#174575') : null));
  }
  // ---- an active ping: its ripple spreading from the ship (all round, or the 40 degree beam), dimming as it goes ----
  { const rip = sim.rippleNm(s); if (rip != null && rip < st.range * 1.6) {
    const col = rip < st.range * 0.8 ? '#87DCFF' : '#2F8EC9', rr = rip * scale;
    if (s.beam == null) circle(scr, shipAt, rr, col, inChart);
    else for (let d = -20; d <= 20; d += 40 / Math.max(8, rr * 0.7)) { const a = ((s.beam + d - upDeg) * Math.PI) / 180, x = shipAt.x + Math.sin(a) * rr, y = shipAt.y - Math.cos(a) * rr; if (inChart(x, y)) scr.px(x, y, col); }
  } }
  // ---- search patterns (owner, 2026-12-02): legs flown dim and solid, legs to fly amber and dashed with a dot at each turn ----
  const pattern = (from, pts, k) => {
    if (!pts || pts.length < 2) return;
    for (let i = 1; i < Math.max(1, k); i++) { const a = at(pts[i - 1]), b = at(pts[i]); scr.line(a.x, a.y, b.x, b.y, '#4A6582', clipPick('#4A6582')); }
    let p0 = at(from), n = 0;
    for (const q of pts.slice(Math.max(0, k))) { const p1 = at(q); n += scr.line(p0.x, p0.y, p1.x, p1.y, null, (j, x, y) => (inChart(x, y) && (n + j) % 5 < 3 ? '#FFA300' : null)); if (inChart(p1.x, p1.y)) scr.rect(p1.x - 1, p1.y - 1, 2, 2, '#FFA300'); p0 = p1; }
  };
  for (const q of s.auras || []) if (q.mode === 'search' && q.pat && !q.dead) { try { pattern(sim.auraSeen(q), patternPoints(q.pat), q.pat.k - 1); } catch (e) { /* no pattern yet */ } }
  { const tn = shuttle(); if (tn && tn.state === 'out' && tn.mode === 'search' && tn.pat && tn.pat.wps) pattern(tn, tn.pat.wps, tn.pat.k); }
  // ---- relay links (owner, 2026-12-02): data pulsing along each link, ship to relay and relay to the craft it reaches for us ----
  {
    const t = shuttle(), relays = [...(s.auras || []).filter((q) => (q.mode === 'relay' || q.mode === 'reach') && !q.dead && !q.dark), ...(t && t.state === 'out' && t.mode === 'relay' && !t.dead ? [t] : [])];
    const off = Math.floor(Date.now() / 120) % 6, link = (A, B) => scr.line(A.x, A.y, B.x, B.y, null, (j, x, y) => (!inChart(x, y) ? null : (j + 6 - off) % 6 === 0 ? '#59C3F7' : '#174575'));
    for (const r of relays) {
      if (toward(s, r).nm <= AURA_LINK_NM) link(shipAt, at(r));
      for (const q of s.auras || []) if (q !== r && !q.dead && !q.dark && !relays.includes(q) && toward(s, q).nm > AURA_LINK_NM && toward(r, q).nm <= AURA_LINK_NM) link(at(r), at(q));
    }
  }
  // ---- the comm buoy: streamed astern on its tether (horizontal reach = tether x sin(lean)), an orange float ----
  { const b = s.ants && s.ants.buoy;
    if (b && b.ext > 0.5 && !b.broken) {
      const lean = Math.atan(Math.max(0, s.speed) / 3), m = b.ext * Math.sin(lean), d = Math.max(6, (m / 1852) * scale), a = ((s.heading + 180 - upDeg) * Math.PI) / 180;
      const bx = shipAt.x + Math.sin(a) * d, by = shipAt.y - Math.cos(a) * d;
      scr.line(shipAt.x, shipAt.y, bx, by, '#D8E6F2', clipPick('#D8E6F2')); if (inChart(bx, by)) scr.rect(bx - 1, by - 1, 3, 3, '#FFA300');
    } }
  // ---- the Route: amber, dashed; waypoints a cross and a name, turn points a small square ----
  const ship = at(s), labels = [];
  // labels are placed last, clear of the markers and of each other: each has a first spot and others round its mark (a site: below, above, right, left);
  // one that fits neither is left off (tap the mark for its box)
  const marks = [], queue = [];
  const reserve = (x, y, r = 4) => marks.push([x - r, y - r, x + r + 1, y + r + 1]);
  // pri: who wins a crowded spot (owner, 2026-12-06: AURA names were popping on and off as the craft moved): our own craft 3, traffic and
  // waypoints 2, sites and the one-hour label 1, the grid 0. A label keeps the spot it had last time when that spot is still free.
  const label = (t, x, y, col, align = 'left', pri = 1) => { if (on('names') || pri !== 1 && pri !== 2) queue.push({ t, x, y, col, align, pri, n: queue.length }); };   // NAMES off: sites and traffic go unnamed; our craft keep their codes
  const placeLabels = () => {
    const taken = [...marks], free = (b) => inChart(b[0], b[1]) && inChart(b[2], b[3]) && !taken.some((o) => o[0] < b[2] && b[0] < o[2] && o[1] < b[3] && b[1] < o[3]);
    queue.sort((a, b) => b.pri - a.pri || a.n - b.n);
    for (const q of queue) {
      const w = scr.textW(q.t), spots = q.align === 'edge' ? [[q.x, q.y]] : q.align === 'center' ? [[q.x - (w >> 1), q.y], [q.x - (w >> 1), q.y - 18], [q.x + 6, q.y - 9], [q.x - w - 6, q.y - 9]] : q.align === 'right' ? [[q.x - w, q.y]]
        : [[q.x, q.y], [q.x - w - 10, q.y], [q.x - 5 - (w >> 1), q.y - 9], [q.x - 5 - (w >> 1), q.y + 11]];   // right, left, above, below its mark
      const last = lastSpot.get(q.t), order = last != null && last < spots.length ? [last, ...spots.keys()].filter((v, i, a) => a.indexOf(v) === i) : [...spots.keys()];
      for (const k of order) {
        const [x0, y0] = spots[k];
        const b = [Math.round(x0) - 1, Math.round(y0) - 1, Math.round(x0) + w + 1, Math.round(y0) + 8];
        if (!free(b)) continue;
        taken.push(b); lastSpot.set(q.t, k); if (q.depth != null) navDepth.placed.push({ l: q.depth, x: Math.round(x0), y: Math.round(y0), right: q.align === 'right' }); scr.rect(b[0], b[1], b[2] - b[0], b[3] - b[1], C.bg); scr.text(q.t, x0, y0, q.col); break;   // a dark backing: lines do not run through the words
      }
    }
  };
  if (s.fixes.length || s.wpt) {
    const plotted = !!s.wpt || (!!s.plotted && s.route && s.route.length > 0), pts = plotted ? s.route : s.fixes, col = plotted ? C.amber : '#873B1E';
    let p0 = ship, k = 0;
    for (const q of [...pts, ...(s.wpt && s.routeSnapped ? [s.wpt] : [])]) { const p1 = at(q); k += scr.line(p0.x, p0.y, p1.x, p1.y, col, (j, x, y) => (inChart(x, y) && (k + j) % 6 < 4 ? col : null)); p0 = p1; }
    if (plotted) for (const q of s.route) if (q.tp) { const p = at(q); scr.box(p.x - 2, p.y - 2, 5, 5, C.amber); }
    for (const f of s.fixes) {
      if (f.type !== 'waypoint') continue;
      const p = at(f); reserve(p.x, p.y); scr.line(p.x - 4, p.y, p.x + 4, p.y, C.amber, clipPick(C.amber)); scr.line(p.x, p.y - 4, p.x, p.y + 4, C.amber, clipPick(C.amber));
      label(f.name.toUpperCase().slice(0, 14), p.x, p.y + 6, C.amber, 'center', 2);
    }
  }
  // ---- mission areas: amber boxes ----
  const boxes = [...(sim.missionAreas || []), ...(sim.tempAOs || []).map((ao) => { const dLat = ao.radius / 60, dLon = ao.radius / (60 * Math.cos((ao.lat * Math.PI) / 180)), open = s.clock >= ao.from && s.clock <= ao.to;
    return { name: `PATROL AREA${open ? ' ON STATION' : ''}`, lat0: ao.lat - dLat, lat1: ao.lat + dLat, lon0: ao.lon - dLon, lon1: ao.lon + dLon, dashed: !open }; })];
  for (const b of boxes) {
    const q = [P(b.lon0, b.lat1), P(b.lon1, b.lat1), P(b.lon1, b.lat0), P(b.lon0, b.lat0)]; let k = 0;
    for (let i = 0; i < 4; i++) { const a = q[i], d = q[(i + 1) % 4]; k += scr.line(a.x, a.y, d.x, d.y, C.amber, (j, x, y) => (inChart(x, y) && (!b.dashed || (k + j) % 6 < 3) ? C.amber : null)); }
    label(String(b.name).toUpperCase().slice(0, 24), Math.max(ox + 2, Math.min(q[0].x, q[3].x) + 2), Math.max(oy + 2, Math.min(q[0].y, q[1].y) - 9), C.amber);
  }

  // ---- sites: shape by kind (port, base, colony, mine, platform; a natural site a triangle), colour by side (grey: no one's); selected ringed white, the destination amber ----
  const hits = [];   // things a tap can pick: { x, y, pick }
  for (const poi of s.pois) {
    const p = at(poi); if (!inChart(p.x, p.y, 4)) continue;
    const isSel = st.sel && st.sel.id === poi.id, isW = s.wpt && s.wpt.id === poi.id;
    const kind = siteKind(poi), col = kind === 'site' && !poi.stance ? FEATURE : AFF[placeAffiliation(poi)];   // shape: what it is; colour: whose (a reef is no one's)
    if (kind === 'site') scr.rect(p.x - 4, p.y - 4, 9, 8, C.bg);
    if (kind === 'site') tri(scr, p.x, p.y - 3, p.x + 3, p.y + 2, p.x - 3, p.y + 2, col, inChart); else markShape(scr, p.x, p.y, kind, col, false);
    if (isSel || isW) ring(scr, p.x, p.y, 6, isW ? C.amber : '#FFFDF5', inChart);
    hits.push({ x: p.x, y: p.y, pick: poi }); reserve(p.x, p.y);
    if (st.range <= 16 || isSel || isW) label(poi.name.toUpperCase().slice(0, 16), p.x, p.y + 5, C.txt, 'center');
  }
  // ---- traffic: a ship ring, a sub bowl or a ? (what it is) in its side's colour (whose it is), a course vector, the name ----
  const live = new Set();
  // the same contacts as the SONAR and TAC pages (owner, B-032): the chart's ships, each with its record from the sonar's list (a position the sonar has worked out by tracking it, its vector),
  // and the contacts the sonar still holds that the chart has let go (lost a minute ago: drawn faded where they may be)
  const recOf = new Map(contactsFor('ship').map((c) => [c.id, c])), items = chartShips().map((a) => ({ a, c: recOf.get('ship:' + a.v.id) }));
  for (const c of recOf.values()) if (c.kind === 'ship' && c.pos && c.rec && !items.some((it) => 'ship:' + it.a.v.id === c.id)) items.push({ a: { v: c.ref, pos: c.pos, rec: c.rec, stale: true, ageS: c.rec.ageS || 0, ais: !!c.ais, lines: [] }, c });
  for (const { a, c } of items) {
    const v = a.v, col = AFF[affiliation(v)] || C.yel, pos = a.pos || (c && c.pos) || null, rec = (c && c.rec) || a.rec, stale = a.stale || !!(c && c.lost);
    if (!pos) {   // bearing only: the icon where the bearing meets the edge of the chart. No bearing line or number on the NAV page (owner, B-011); the AURA and Remora pages (st.bearings) draw a fading line
      const ln = a.lines.find((l) => l.src === 'ship') || a.lines[0]; if (!ln) continue;
      const o = at(ln.from), th = ((ln.brg - upDeg) * Math.PI) / 180, ux = Math.sin(th), uy = -Math.cos(th);
      let k = R * 0.9; for (const [p0, d, a0, a1] of [[o.x, ux, ox + 8, ox + W - 8], [o.y, uy, oy + 8, oy + H - 8]]) if (d) { const t = ((d > 0 ? a1 : a0) - p0) / d; if (t > 0) k = Math.min(k, t); }
      const lx = o.x + ux * k, ly = o.y + uy * k;
      if (st.bearings) { const stg = strengthOf(a); noteLine('ship:' + v.id, { from: ln.from, brg: ln.brg, col: col, strength: stg }, s.clock); live.add('ship:' + v.id); const tc = tone(stg); if (tc) scr.line(o.x, o.y, lx, ly, tc, (j, x, y) => (inChart(x, y) ? tc : null)); }
      markShape(scr, lx, ly, 'unid', col, false); if (scr.marks) scr.marks.push({ id: 'ship:' + v.id, x: lx, y: ly, kind: 'edge' });
      continue;
    }
    const q = at(pos); if (!inChart(q.x, q.y, 3)) continue;
    const isSel = s.selContact === 'ship:' + v.id, vec = rec && rec.vec;   // the record's vector: from a sensor, from TMA, or from the track of successive fixes
    if (vec && vec.hdg != null && vec.kt > 0.3) { const th = ((vec.hdg - upDeg) * Math.PI) / 180, L = 4 + Math.min(10, vec.kt * 0.6); scr.line(q.x + Math.sin(th) * 3, q.y - Math.cos(th) * 3, q.x + Math.sin(th) * L, q.y - Math.cos(th) * L, col, clipPick(col)); }
    if (stale && pos.err > 0.1) { const er = Math.min(60, pos.err * scale); if (er >= 5) for (let d = 0; d < 360; d += 5) { const px = Math.round(q.x + Math.sin((d * Math.PI) / 180) * er), py = Math.round(q.y - Math.cos((d * Math.PI) / 180) * er); if (inChart(px, py) && (d / 5) % 2 === 0) scr.px(px, py, '#637387'); } }   // a dead-reckoned mark: where it may be by now (B-007)
    { const lk = iconLook(rec.icon, rec); markShape(scr, q.x, q.y, lk.kind, lk.col, lk.faint); if (scr.marks) scr.marks.push({ id: 'ship:' + v.id, x: q.x, y: q.y, kind: lk.kind, col: lk.col, faint: lk.faint }); }   // one record on every page (contactRecord.js, B-012): the same mark as the SNR and TAC pages
    if (isSel || (st.picked && st.picked.kind === 'ship' && st.picked.a.v.id === v.id)) ring(scr, q.x, q.y, 6, '#FFFDF5', inChart);
    hits.push({ x: q.x, y: q.y, pick: { kind: 'ship', a } }); reserve(q.x, q.y);
    if (st.range <= 16) label((v.ident ? idName(v) : 'UNKNOWN').toUpperCase().slice(0, 14), q.x + 5, q.y - 3, col, 'left', 2);
    if (rec && rec.assist) label(rec.assist.phase === 'alongside' ? 'ASSIST ALONGSIDE' : `ASSIST ETA ${Math.max(1, Math.round(rec.assist.etaS / 60))} MIN`, q.x + 5, q.y + 5, '#5CD1D4', 'left', 2);   // our helper (owner B-092)
  }
  for (const g of ghostsFor()) { const q = at(g.pos); if (inChart(q.x, q.y, 3)) ghostMark(scr, q.x, q.y, g.pos.err * scale, inChart); }   // unconfirmed fixes: faint, never a contact
  if (st.bearings) for (const g of fading(live, s.clock)) {   // a contact no longer heard: its line dies away
    const o = at(g.rec.from), th = ((g.rec.brg - upDeg) * Math.PI) / 180, tc = tone(g.alpha); if (!tc) continue;
    scr.line(o.x, o.y, o.x + Math.sin(th) * R * 0.9, o.y - Math.cos(th) * R * 0.9, tc, (j, x, y) => (inChart(x, y) && j % 3 < 2 ? tc : null));
  }
  // ---- AURAs (dark green diamonds and codes, amber diamond on a task; grey with ? where the link is lost), Remora, the Tern ----
  for (const q0 of s.auras || []) {
    const seen = sim.auraSeen(q0), p = at(seen); if (!inChart(p.x, p.y, 3)) continue;
    const col = !seen.known ? '#A1B1C4' : q0.mode === 'task' || q0.mode === 'trail' ? C.amber : '#008751';   // dark green normally (owner, 2026-12-06)
    const dr = auras ? 5 : 3; if (auras) { hits.push({ x: p.x, y: p.y, pick: { kind: 'aura', n: q0.n } }); if (auras.sel === q0.n) ring(scr, p.x, p.y, 9, '#FFFDF5', inChart); }
    const aim = auraAim(q0); if (aim && seen.known) { const th = ((aim.brg - upDeg) * Math.PI) / 180, L = Math.max(6, aim.nm * scale), ex = p.x + Math.sin(th) * L, ey = p.y - Math.cos(th) * L, hc = col;   // what it is doing: a heading line as long as its next 5 minutes (B-009)
      scr.line(p.x + Math.sin(th) * (dr + 1), p.y - Math.cos(th) * (dr + 1), ex, ey, hc, (j, x, y) => (inChart(x, y) ? hc : null));
      for (const sd of [-0.5, 0.5]) scr.line(ex, ey, ex - Math.sin(th + sd) * 3, ey + Math.cos(th + sd) * 3, hc, (j, x, y) => (inChart(x, y) ? hc : null)); }
    if (q0.elt || (q0.known && q0.known.beacon)) {   // a beacon: low battery or adrift, sending from where it was last heard (B-046): the recovery marker, ELT and how old the position is
      const age = Math.max(0, s.clock - (seen.at != null ? seen.at : s.clock)); beaconMark(scr, p.x, p.y, age > 600, inChart); reserve(p.x, p.y);
      label(`ELT ${ageShort(age)}`, p.x + 8, p.y - 3, '#FF004D', 'left', 2);
      if (!auras) hits.push({ x: p.x, y: p.y, pick: { kind: 'beacon', n: q0.n } });
      continue;
    }
    diamond(scr, p.x, p.y, dr, col, inChart); reserve(p.x, p.y); label((AURA_CODES[q0.n - 1] || 'A' + q0.n) + (seen.known ? '' : '?'), p.x + dr + 2, p.y - 3, seen.known ? '#008751' : '#A1B1C4', 'left', 3);   // names in dark green (owner, 2026-12-06)
  }
  if (s.rov) {
    const p = at(s.rov); if (!s.rov.lost) scr.line(ship.x, ship.y, p.x, p.y, '#76879C', clipPick('#76879C'));
    if (inChart(p.x, p.y, 3)) { scr.box(p.x - 2, p.y - 2, 5, 5, s.rov.lost ? C.bad : '#BAC8D9'); label(s.rov.lost ? 'RM?' : 'RM', p.x + 4, p.y - 3, '#BAC8D9', 'left', 3); }
  }
  { const t = shuttle(); if (t && t.state === 'out' && t.lat != null) { const p = at(t); if (inChart(p.x, p.y, 3)) { scr.box(p.x - 2, p.y - 2, 5, 5, t.dead ? C.bad : '#FF004D'); scr.rect(p.x - 1, p.y - 1, 3, 1, '#FF004D'); scr.px(p.x, p.y, '#FF004D'); label('TN', p.x + 4, p.y - 3, '#FF004D', 'left', 3); } } }

  // ---- the ship, and where she will be in an hour at this speed ----
  const sa = ((s.heading - upDeg) * Math.PI) / 180, ux = Math.sin(sa), uy = -Math.cos(sa);
  if (s.speed > 0.2) {
    const L = s.speed * scale, ex = ship.x + ux * L, ey = ship.y + uy * L;
    scr.line(ship.x + ux * 8, ship.y + uy * 8, ex, ey, C.white, (j, x, y) => (inChart(x, y) && j % 6 < 3 ? C.white : null));
    if (inChart(ex, ey)) { ring(scr, ex, ey, 2, C.white, inChart); label(`1H ${s.speed.toFixed(1)}NM`, ex + 4, ey - 9, C.txt); }
  }
  // the channel buoys (owner, 2026-12-14): red and green dots either side of a dock's channel centre line, only while the chart is zoomed in enough to show them (4 nm and closer)
  if (st.range <= 4) for (const bu of buoysNear(c.lat, c.lon, st.range * 1.5)) {
    const p = P(bu.lon, bu.lat); if (!inChart(p.x, p.y, -2)) continue;
    const x = Math.round(p.x), y = Math.round(p.y); scr.rect(x - 2, y - 2, 5, 5, C.bg); scr.rect(x - 1, y - 1, 3, 3, bu.side === 'red' ? '#FF004D' : '#3DDC84');
  }
  // her mark: the shared Aqua Nova dart (pxMarks.js ownShip)
  ownShip(scr, ship.x, ship.y, sa, inChart);
  reserve(ship.x, ship.y, 8);
  if (st.log) { const b = drawLog(scr, ox + 3 + logDx, oy + 12, true); marks.push([b.x, b.y, b.x + b.w, b.y + b.h]); }   // names keep clear of the log
  for (const [t, x, y] of gridLabels) if (!small && x >= ox + logDx && x + t.length * 6 <= ox + W - logDx) label(t, x, y, '#A1B1C4', 'left', 0);   // none under the info bars   // after the marks' names: a name wins a crowded spot
  if (st.up !== 'north') marks.push([ox + 4, oy + H - 32, ox + 26, oy + H - 2]);   // the N pointer's corner: no number under it
  navDepth.hits = depthHits.length; navDepth.placed = [];
  { const seen = new Set(), xL = ox + edge + 2, xR = ox + W - edge - 2;   // one number per level per edge crossing; a crowded spot is left to the first (labels do not overlap)
    for (const h of depthHits) { const k = h.l + (h.right ? 'r' : 'l') + Math.round(h.y / 9); if (seen.has(k)) continue; seen.add(k); queue.push({ t: String(-h.l), x: h.right ? xR : xL, y: h.y - 4, col: C.lbl, align: h.right ? 'right' : 'edge', pri: 0, n: queue.length, depth: h.l }); } }
  placeLabels();

  // ---- chrome: orientation top left, range top right, scale bar bottom right, N pointer when turned ----
  if (chrome) {
  const up = st.up === 'hdg' ? 'HDG UP' : 'N UP';
  scr.rect(ox + 1 + logDx + edge, oy + 1 + edge, scr.textW(up + (st.ahead ? ' AHD' : '')) + 4, 10, C.bg); scr.text(up + (st.ahead ? ' AHD' : ''), ox + 3 + logDx + edge, oy + 2 + edge, C.lbl);
  const rl = `${st.range} NM`; scr.rect(ox + W - logDx - edge - scr.textW(rl) - 5, oy + 1 + edge, scr.textW(rl) + 4, 10, C.bg); scr.text(rl, ox + W - logDx - edge - 3, oy + 2 + edge, C.yel, 'right');
  if (st.up !== 'north') { const nx2 = ox + 14, ny2 = oy + H - 16, a = (-upDeg * Math.PI) / 180; scr.line(nx2, ny2, nx2 + Math.sin(a) * 6, ny2 - Math.cos(a) * 6, C.amber); scr.text('N', Math.round(nx2 + Math.sin(a) * 10) - 2, Math.round(ny2 - Math.cos(a) * 10) - 4, C.amber); }
  const nice = [0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 50].filter((v) => v <= st.range / 2).pop() || 0.1, len = Math.round(nice * scale), sx = ox + W - 6 - edge - len, sy = oy + H - 5 - edge;
  scr.rect(sx, sy, len, 1, C.lbl); scr.rect(sx, sy - 2, 1, 3, C.lbl); scr.rect(sx + len - 1, sy - 2, 1, 3, C.lbl); scr.text(nice + ' NM', sx + (len >> 1), sy - 10, C.lbl, 'center');
  }

  // ---- the navigational position log (owner's concept art): toggled with the LOG key ----
  if (st.log) drawLog(scr, ox + 3 + logDx, oy + 12);   // top left, under the orientation (owner, 2026-12-08: bottom left it covered the ship)
  // ---- the information box for a tapped site or ship (tap the box to close it) ----
  if (st.picked) infoBox(scr, st, act, ox + W - 131 - logDx, oy + 13, oy + H - 4);   // top right: the log has the top left
  // ---- taps on the chart: the nearest site or ship within a finger's reach, else nothing (closes the box) ----
  scr.hit(ox, oy, W, H, (x, y) => { if (st.panMode && act.panTo) { if (st.menu) { act.toggleMenu(); return; }
    let near = null, nd = 12; for (const h of hits) { const d = Math.hypot(h.x - x, h.y - y); if (d < nd) { nd = d; near = h.pick; } }
    if (near) { act.pick(near); return; }   // while panning a tap on a contact or a place still opens its information (owner, B-022); open water recentres the chart
    const u = unrot(x, y); act.panTo({ lat: c.lat + u.n / ky, lon: c.lon + u.e / kx }); return; }   // PAN: a tap centres the chart there
    let best = null, bd = 12; for (const h of hits) { const d = Math.hypot(h.x - x, h.y - y); if (d < bd) { bd = d; best = h.pick; } } act.pick(best); }, false, 'chart');

  // ---- keys ----
  // the desk's NAV keys (owner, 2026-12-08: the same controls as the bridge, where they are on the desk pads): the centre pad's DEST, ROUTE
  // and LNAV with the yellow range keys; the right pad's PAN, SHW (a drop-up menu: the desk's SHW switches), CTR/AHD and N UP/HDG
  if (st.menu) showMenu(scr, st, act, box);
  // top: the actions (DEST, ROUTE, LNAV, PAN); bottom: the view (RNG, SHW, CTR/AHD, N UP). Shared key banks (pxKeys.js)
  const UPL = { north: 'N UP', hdg: 'HDG' };
  if (withKeys) keyBank(scr, [
    // PAN on (owner, 2026-12-09: as on the bridge desk): the top row becomes the four arrows and PAN OFF; each push moves the chart a quarter of its range
    st.panMode && act.panBy ? [{ l: 'UP', id: 'pan.up', arrow: 'up', fn: () => act.panBy(0, 1) }, { l: 'DOWN', id: 'pan.down', arrow: 'down', fn: () => act.panBy(0, -1) }, { l: 'LEFT', id: 'pan.left', arrow: 'left', fn: () => act.panBy(-1, 0) }, { l: 'RIGHT', id: 'pan.right', arrow: 'right', fn: () => act.panBy(1, 0) }, { l: 'PAN', v: 'OFF', fn: act.togglePan, on: () => true }] :
    [{ l: 'DEST', fn: act.dest, unusable: () => !act.dest }, { l: 'ROUTE', fn: act.route, unusable: () => !act.route }, { l: 'LNAV', fn: act.lnav, on: () => !!s.wpt, warn: true }, { l: 'PAN', fn: act.togglePan, on: () => !!st.panMode || !!st.pan }],
    [{ l: 'RNG -', fn: () => act.zoom(1) }, { l: 'RNG +', fn: () => act.zoom(-1) }, { l: 'SHW', fn: act.toggleMenu, on: () => !!st.menu }, { l: st.ahead ? 'AHD' : 'CTR', fn: act.toggleAhead, on: () => !!st.ahead }, { l: UPL[st.up] || 'N UP', fn: act.cycleUp }],
  ], box.y + box.h + 2);
}
const limitCache = { key: "", out: [] };

// ---- the SHW menu: rises from the SHW key; each row toggles one thing and the menu stays open; SHW or the chart closes it ----
export const SHOW_ROWS = [   // [id, label, value text(st), lit(st)]: the desk's SHW switches (orientation and CTR/AHD have their own keys)
  ['log', 'POS LOG', (st) => (st.log ? 'ON' : 'OFF'), (st) => !!st.log],
  ['contours', 'CONTOURS', (st) => (st.contours !== false ? 'ON' : 'OFF'), (st) => st.contours !== false],
  ['fill', 'DEPTH FILL', (st) => (st.fill ? 'ON' : 'OFF'), (st) => !!st.fill],
  ['grid', 'GRID', (st) => (st.grid !== false ? 'ON' : 'OFF'), (st) => st.grid !== false],
  ['names', 'NAMES', (st) => (st.names !== false ? 'ON' : 'OFF'), (st) => st.names !== false],
];
function showMenu(scr, st, act, box) {
  const RH = 16, MW = 124, kw = Math.floor((box.w + 1) / 4), x = kw + Math.round((kw - MW) / 2), y0 = box.y + box.h - SHOW_ROWS.length * RH - 3;   // above the SHW key
  scr.rect(x - 2, y0 - 2, MW + 4, SHOW_ROWS.length * RH + 5, C.bg); scr.box(x - 2, y0 - 2, MW + 4, SHOW_ROWS.length * RH + 5, C.lbl);
  SHOW_ROWS.forEach(([id, l, val, lit], i) => {
    const y = y0 + i * RH, onNow = lit(st);
    scr.rect(x, y, MW, RH - 1, C.key); scr.rect(x, y, MW, 1, C.keyHi);
    scr.text(l, x + 4, y + 4, C.white);
    const v = val(st), vw = scr.textW(v) + 6;
    scr.rect(x + MW - vw - 3, y + 2, vw, RH - 5, onNow ? C.ok : '#263B59'); scr.text(v, x + MW - 6, y + 4, onNow ? C.ink : C.txt, 'right');
    scr.hit(x, y, MW, RH - 1, () => act.show(id), false, 'show.' + id);
  });
}
const lastSpot = new Map();   // label text -> the spot it used last frame (stops labels hopping)

// ---- the information box ----
function infoBox(scr, st, act, x, y, limitY = 1e9) {
  const s = sim.s, p = st.picked, rows = [];
  let name, type;
  if (p.kind === 'beacon') {   // an AURA's recovery beacon: who, how much battery it had, when it was heard
    const w = (s.auras || []).find((q) => q.n === p.n), seen = w ? sim.auraSeen(w) : null;
    if (!w) { act.pick(null); return; }
    const t = toward(s, seen), age = Math.max(0, s.clock - (seen.at != null ? seen.at : s.clock));
    name = auraName(w); type = 'AURA BEACON (ELT)';
    rows.push(['RNG', t.nm.toFixed(1) + ' NM'], ['BATTERY', Math.round(w.bat == null ? 0 : w.bat) + '%'], ['HEARD', ageShort(age) + ' AGO'], ['POSITION', age > 600 ? 'OLD' : 'FRESH']);
  } else if (p.kind === 'poi') {
    const t = toward(s, p.p), fl = seafloor.ready ? seafloor.depthAt(p.p.lat, p.p.lon) : null;
    name = p.p.name; type = TYPES[p.p.type] || p.p.type || '';
    rows.push(['BRG', pad3(t.brg)], ['RNG', t.nm.toFixed(1) + ' NM'], ['FLOOR', fl != null ? Math.round(fl) + ' M' : '-']);
  } else {
    const a = p.a, v = a.v, t = toward(s, a.pos || a);
    name = shownName(a); type = v.ident ? [(declaredAs(v) || v).label, (declaredAs(v) || v).factionName].filter(Boolean).join(' ') : 'Surface contact';
    rows.push(['RNG', t.nm.toFixed(1) + ' NM'], ['SPEED', v.ident && v.kt != null ? v.kt.toFixed(0) + ' KT' : '-'], ['AIS', a.rec && a.rec.mismatch ? 'SPOOFED?' : a.ais ? 'ON' : 'OFF']);   // no bearing on the NAV page (owner, B-011); AIS that does not match the screw is a warning (T-10)
    for (const t of viaAuras(a.rec)) rows.push(['VIA', t.replace(/ VIA AURA /, ' ')]);   // AIS or ESM an AURA holds: "AIS 2"
    if (a.rec && a.rec.active) rows.push(['FIX', 'ECHO']);   // a range from an active ping
    if (a.stale) rows.push(['STALE', Math.round(a.ageS || 0) + ' S']);
  }
  // the whole description (owner, B-080): the box grows to hold it; if the chart is not tall enough it scrolls with the game's bar
  const all = p.kind === 'poi' && p.p.text ? wrap(String(p.p.text).toUpperCase(), 18) : [], w = 128, base = 23 + rows.length * 9 + 3;
  const fit = Math.max(2, Math.floor((limitY - y - base) / 9)), scroll = all.length > fit, view = scroll ? fit : all.length;
  if (st.noteFor !== p.p) { st.noteFor = p.p; st.noteTop = 0; }
  const top = scroll ? Math.max(0, Math.min(st.noteTop || 0, all.length - view)) : 0, notes = all.slice(top, top + view);
  const h = 23 + rows.length * 9 + (notes.length ? notes.length * 9 + 3 : 0);
  scr.rect(x, y, w, h, C.panel); scr.box(x, y, w, h, C.line);
  scr.text(String(name).toUpperCase().slice(0, 20), x + 4, y + 3, '#FFFDF5');
  scr.text(String(type).toUpperCase().slice(0, 20), x + 4, y + 12, C.dim);
  rows.forEach(([k, v], i) => { scr.text(k, x + 4, y + 22 + i * 9, C.lbl); scr.text(v, x + w - 4, y + 22 + i * 9, C.yel, 'right'); });
  notes.forEach((l, i) => scr.text(l, x + 4, y + 25 + rows.length * 9 + i * 9, C.txt));
  scr.hit(x, y, w, h, () => act.pick(null), false, 'info');
  if (scroll) scrollBar(scr, { x: x + w - 9, y: y + 24 + rows.length * 9, h: view * 9 + 2, total: all.length, view, pos: top, set: (n) => { st.noteTop = n; sim.touch(); }, id: 'infobar', from: x + 3 });
}
const wrap = (t, n) => { const out = []; let line = ''; for (const wd of t.split(/\s+/)) { if ((line + ' ' + wd).trim().length > n) { if (line) out.push(line); line = wd.slice(0, n); } else line = (line + ' ' + wd).trim(); } if (line) out.push(line); return out; };

// ---- small pixel shapes ----
/** a full circle of radius r round point p, one pixel per step */
function circle(scr, p, r, c, ok) { if (r < 1) return; const n = Math.max(16, Math.ceil(r * 6.3)); for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, x = Math.round(p.x + Math.sin(a) * r), y = Math.round(p.y - Math.cos(a) * r); if (ok(x, y)) scr.px(x, y, c); } }
function ring(scr, x, y, r, c, ok) { for (let a = 0; a < 360; a += 6) { const px = Math.round(x + Math.sin((a * Math.PI) / 180) * r), py = Math.round(y - Math.cos((a * Math.PI) / 180) * r); if (ok(px, py)) scr.px(px, py, c); } }
/** a contact frame at 7 px: friendly a circle, neutral a square, unfriendly or hostile a diamond, unknown a square with cut corners; faint = dotted */
