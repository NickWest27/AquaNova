// Navigation display: one canvas, north-up, ship-centred. Redraws only when asked.
import { sim, toward, AURA_CODES, MAP_SWEEP_NM, LISTEN_DPS, auraRingNm, AURA_LINK_NM, patternPoints } from './sim.js';
import { frameThrottle } from './util.js';
const SURVEY_PULSE_NM = 3;   // survey.js SURVEY_CHART_NM (not imported: survey.js imports the sim before the charts are wanted)
import { seafloor } from './seafloor.js';
import { chartShips } from './traffic.js';
import { shuttle } from './bayops.js';
import { affiliation, frameColour, drawContact, placeAffiliation } from './contactIcons.js';

const RANGES = [0.5, 1, 2, 4, 8, 16, 32, 64, 128, 256];   // the chart is about 216 nm across, so 128 and 256 show all of it

// stage: the canvas sits inside the scaled 1920x1080 bridge stage. Sizes then come from layout (not the scaled
// rectangle), and `units` makes text and markers bigger so they read at the stage's smaller on-screen size.
export function createND(wrap, { onPick, pickShips = false, stage = false, units = 1, contours = false, rings = true, craft = null, trackUp = false, focus = null, bigAura = false, onAura = null, res = 1, bare = false, frame = false, chrome = true } = {}) {   // chrome: false drops the up label and the scale bar (the AURA page's map view has its own instruments)   // frame: a thick chamfered border, fore/aft/port/starboard lines through the ship and a north pointer (the AURA page, owner 2026-12-02)   // bare: only the sea floor contours and our own ship (the quarters screen, owner 2026-11-29)   // res: canvas resolution factor (below 1 = chunky pixels, the quarters screen)   // focus: () => a point to centre on (the ship keeps its place and, with trackUp, its heading is still up); bigAura: AURA diamonds carry their code; onAura(q): a tap on an AURA   // trackUp: the ship's heading is up (the map turns); contours stay north-up, so use it without them   // craft: () => { lat, lon, heading } centres the map on a craft (Remora, an AURA) instead of the ship
  const canvas = document.createElement('canvas');
  wrap.prepend(canvas);
  const ctx = canvas.getContext('2d');
  const ctr = () => {
    if (nd.pan) return { lat: nd.pan.lat, lon: nd.pan.lon, heading: sim.s.heading };
    const f = focus && focus(); if (f) return { lat: f.lat, lon: f.lon, heading: sim.s.heading };
    if (craft) { const k = craft(); if (k) return k; }
    const s = sim.s;
    if (nd.ahead) {   // look-ahead (owner, 2026-11-30): the middle of the chart is half a range ahead of the ship, so the ship is drawn back from the middle and more of the chart ahead shows. The ship does not move.
      // how far: 60% of the room on the screen in the direction of travel (a wide screen has more room sideways than up)
      const upA = up === 'north' ? 0 : up === 'trk' ? s.targetHeading : s.heading, sa = ((s.heading - upA) * Math.PI) / 180, w = nd.w || 400, h = nd.h || 300, R = Math.max(20, Math.min(w, h) / 2 - 24);
      const room = Math.min(Math.abs(Math.sin(sa)) > 1e-3 ? w / 2 / Math.abs(Math.sin(sa)) : Infinity, Math.abs(Math.cos(sa)) > 1e-3 ? h / 2 / Math.abs(Math.cos(sa)) : Infinity);
      const d = Math.min(nd.range * 1.5, (0.6 * room / R) * nd.range), a = (s.heading * Math.PI) / 180;
      return { lat: s.lat + (Math.cos(a) * d) / 60, lon: s.lon + (Math.sin(a) * d) / (60 * Math.cos((s.lat * Math.PI) / 180)), heading: s.heading };
    }
    return s;
  };
  // which way is up (owner, 2026-11-30): 'north', 'hdg' (the ship's heading) or 'trk' (the track she is steering: the ordered course)
  let up = trackUp ? 'hdg' : 'north';
  const upDeg = () => (up === 'north' ? 0 : up === 'trk' && !craft && !focus ? sim.s.targetHeading : ctr().heading);
  // rotate an east/north offset so the ship's heading points up (track up), or leave it north up
  const turn = (t) => { if (up === 'north') return t; const h = (upDeg() * Math.PI) / 180, c = Math.cos(h), s = Math.sin(h); return { ...t, dx: t.dx * c - t.dy * s, dy: t.dx * s + t.dy * c }; };
  const nd = { range: 2, sel: null, selAura: null, show: { ships: true, subs: true, base: true, orgs: true, labels: true }, w: 0, h: 0, canvas };

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * res;
    const r = wrap.getBoundingClientRect();
    const lw = wrap.offsetWidth || r.width, lh = wrap.offsetHeight || r.height;   // layout size
    const sc = lw ? r.width / lw : 1;                                               // the stage's or the page's scale
    nd.w = Math.max(1, Math.round(lw / units)); nd.h = Math.max(1, Math.round(lh / units));
    canvas.width = Math.round(lw * sc * dpr); canvas.height = Math.round(lh * sc * dpr);
    canvas.style.width = lw + 'px'; canvas.style.height = lh + 'px';
    ctx.setTransform((canvas.width / lw) * units, 0, 0, (canvas.height / lh) * units, 0, 0);
    nd.draw();
  }

  const px = (p) => {
    const t = turn(toward(ctr(), p));
    const scale = (Math.min(nd.w, nd.h) / 2 - 24) / nd.range;
    return { x: nd.w / 2 + t.dx * scale, y: nd.h / 2 - t.dy * scale, nm: t.nm, brg: t.brg };
  };

  // Real sea floor: rough contours everywhere, 10 m contours only in a circle round the ship (and each deployed AURA).
  const AURA_NM = 3;
  // Sonar sets how much of the sea floor is mapped in detail: sonar on 4 nm, off 0.8 nm (echo sounder only), active sweep 8 nm.
  const fineNm = (s) => sim.fineNm(s);
  // Land and shallows (owner, 2026-11-27): the coast (0 m) is a bold dark yellow; water 20 m deep or less is outlined in light yellow (from the fine
  // charts, so only where we have charted). Deeper contours stay blue.
  const LAND = '#d4a000', SHALLOW = 'rgba(255,240,165,0.8)';
  const shade = (l) => (l === 0 ? LAND : l > -100 ? 'rgba(130,215,255,0.40)' : l > -500 ? 'rgba(90,170,255,0.45)' : 'rgba(110,130,255,0.55)');
  function strokeLevels(levels, p, w, h, fine, ox = 0, oy = 0, over = null) {   // over: { c, w } draws every line in one bright colour (the mapping glow)
    for (const lv of levels) {
      if (fine && (lv.l === 0 || !(lv.l > -200 || (lv.l > -1000 ? lv.l % 20 === 0 : lv.l > -3500 ? lv.l % 50 === 0 : lv.l % 100 === 0)))) continue;   // 10 m on the shelf, then every 20 m to 1000 m, 50 m to 3500 m and 100 m below: finer than before so the deep canyon keeps its detail
      const shallow = fine && lv.l >= -20;
      ctx.strokeStyle = shallow ? SHALLOW : fine ? (lv.l % 100 === 0 ? 'rgba(130,200,255,0.55)' : 'rgba(110,190,230,0.26)') : shade(lv.l);
      ctx.lineWidth = lv.l === 0 ? 3 : shallow ? 1.4 : fine ? 0.9 : 1.1;
      if (over) { ctx.strokeStyle = over.c; ctx.lineWidth = over.w; }
      ctx.beginPath();
      for (const ln of lv.lines) {
        const a = ln.a, n = a.length / 2;
        if (p.x(ln.x1) < -20 - ox || p.x(ln.x0) > w + 20 + ox || p.y(ln.y0) < -20 - oy || p.y(ln.y1) > h + 20 + oy) continue;   // outside the view
        ctx.moveTo(p.x(a[0]), p.y(a[1]));
        for (let i = 1; i < n; i++) ctx.lineTo(p.x(a[i * 2]), p.y(a[i * 2 + 1]));
      }
      ctx.stroke();
    }
  }
  // Area of Operations: everything outside the charted area is a no-transgression zone, hatched red with a dashed limit line.
  function drawLimit(w, h, p, s, kx, ky, ox, oy) {
    const st = 12, x0 = -ox, y0 = -oy, nx = Math.ceil((w + 2 * ox) / st) + 1, ny = Math.ceil((h + 2 * oy) / st) + 1;
    const out = new Uint8Array(nx * ny); let any = false;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const lon = s.lon + (x0 + i * st - w / 2) / kx, lat = s.lat - (y0 + j * st - h / 2) / ky;
      if (!seafloor.inside(lat, lon)) { out[j * nx + i] = 1; any = true; }
    }
    if (!any) return;
    const zone = new Path2D(), edge = new Path2D(), o = (i, j) => (i < 0 || j < 0 || i >= nx || j >= ny ? 0 : out[j * nx + i]);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      if (!out[j * nx + i]) continue;
      const x = x0 + i * st - st / 2, y = y0 + j * st - st / 2;
      zone.rect(x, y, st, st);
      if (!o(i - 1, j) && i > 0) { edge.moveTo(x, y); edge.lineTo(x, y + st); }
      if (!o(i + 1, j) && i < nx - 1) { edge.moveTo(x + st, y); edge.lineTo(x + st, y + st); }
      if (!o(i, j - 1) && j > 0) { edge.moveTo(x, y); edge.lineTo(x + st, y); }
      if (!o(i, j + 1) && j < ny - 1) { edge.moveTo(x, y + st); edge.lineTo(x + st, y + st); }
    }
    ctx.save(); ctx.clip(zone);
    ctx.fillStyle = 'rgba(120,10,20,0.35)'; ctx.fillRect(x0, y0, w + 2 * ox, h + 2 * oy);
    ctx.strokeStyle = 'rgba(255,70,80,0.38)'; ctx.lineWidth = 2; ctx.beginPath();
    const span = (w + 2 * ox) + (h + 2 * oy);
    for (let d = 0; d < span; d += 18) { ctx.moveTo(x0 + d, y0); ctx.lineTo(x0 + d - (h + 2 * oy), y0 + h + 2 * oy); }
    ctx.stroke(); ctx.restore();
    ctx.save(); ctx.strokeStyle = 'rgba(255,90,100,0.95)'; ctx.lineWidth = 2.5; ctx.setLineDash([10, 6]); ctx.stroke(edge); ctx.restore();
  }
  function drawSeafloor(w, h, R) {
    if (!seafloor.ready) return;
    const s = ctr(), sh = sim.s, scale = R / nd.range, kx = 60 * Math.cos((s.lat * Math.PI) / 180) * scale, ky = 60 * scale;
    const p = { x: (lon) => w / 2 + (lon - s.lon) * kx, y: (lat) => h / 2 - (lat - s.lat) * ky };
    const rotOn = up !== 'north', D = rotOn ? Math.hypot(w, h) : 0, ox = rotOn ? (D - w) / 2 : 0, oy = rotOn ? (D - h) / 2 : 0;   // track up turns the chart, so its corners reach further
    strokeLevels(seafloor.rough, p, w, h, false, ox, oy);
    if (seafloor.c120) { ctx.save(); ctx.setLineDash([7, 5]); strokeLevels(seafloor.c120, p, w, h, false, ox, oy, { c: 'rgba(196,120,255,0.85)', w: 1.6 }); ctx.restore(); }   // 120 m: super cruise needs this much water (owner, 2026-12-01)
    drawLimit(w, h, p, s, kx, ky, ox, oy);
    const swNow = sh.snr && sh.snr.sweep && (sh.snr.sweep.src === 'ship' || sh.snr.sweep.src == null);
    // the dashed rings show what each sonar charts (owner, 2026-11-30): the ship's mapping ring, 8 nm while a full sweep runs, and each AURA's own range
    const sv = sh.survey && (sh.pois || []).find((q) => q.id === sh.survey.id);   // a site survey running: pulses ring out from the site, and what it has charted shows live (owner, 2026-12-02)
    const src = [...(sv ? [{ lat: sv.lat, lon: sv.lon, nm: SURVEY_PULSE_NM, live: Math.max(0.2, sh.survey.nm || 0) }] : []), ...(sh.sonar ? [{ lat: sh.lat, lon: sh.lon, nm: swNow ? MAP_SWEEP_NM : fineNm(sh), live: fineNm(sh), ship: true }] : []), ...(sh.auras || []).filter((q) => !q.dark).map((q) => ({ lat: q.lat, lon: q.lon, nm: auraRingNm(q) }))];   // sonar off: no mapping ring round the ship
    // Fine contours show wherever we have charted (fog of war) plus what the sonar and AURAs see right now. At very wide ranges they would only clutter.
    const dLonV = (D || w) / 2 / kx, dLatV = (D || h) / 2 / ky;
    const view = nd.range <= 16 ? seafloor.chartView(s.lat - dLatV, s.lat + dLatV, s.lon - dLonV, s.lon + dLonV) : { runs: [], keys: [] };
    const tiles = nd.range <= 16 ? seafloor.loadTiles([...view.keys, ...src.flatMap((q) => seafloor.tilesNear(q.lat, q.lon, q.nm)), ...(sv ? seafloor.tilesNear(sv.lat, sv.lon, SURVEY_PULSE_NM) : [])], nd.redraw) : [];
    if (tiles.length) {
      ctx.save(); const clip = new Path2D();
      for (const r of view.runs) clip.rect(p.x(r.lon0), p.y(r.lat1), (r.lon1 - r.lon0) * kx, (r.lat1 - r.lat0) * ky);
      for (const q of src) { const n = q.live || q.nm, cx = p.x(q.lon), cy = p.y(q.lat); clip.moveTo(cx + n * scale, cy); clip.arc(cx, cy, n * scale, 0, 6.2832); }   // live rings (a sweep shows what it has charted, not its whole 8 nm)
      ctx.clip(clip);
      for (const t of tiles) strokeLevels(t, p, w, h, true, ox, oy);
      // the mapping sonar at work (owner, 2026-11-30): the contours light up as the sound passes over them, then dim back.
      //   mapping on: a slow pulse rings out from the ship to the mapping range, every few seconds
      //   full map sweep: the lit wedge follows the turning beam out to MAP_SWEEP_NM
      const sx = p.x(sh.lon), sy = p.y(sh.lat), sw = sh.snr && sh.snr.sweep;
      const glow = (path, c, wd) => { ctx.save(); ctx.clip(path, 'evenodd'); for (const t of tiles) strokeLevels(t, p, w, h, true, ox, oy, { c, w: wd }); ctx.restore(); };
      const ring = (r0, r1) => { const g = new Path2D(); g.arc(sx, sy, Math.max(0, r1) * scale, 0, 6.2832); if (r0 > 0) { g.moveTo(sx + r0 * scale, sy); g.arc(sx, sy, r0 * scale, 0, 6.2832); } return g; };
      const wedge = (b0, b1, r) => { const g = new Path2D(); g.moveTo(sx, sy); g.arc(sx, sy, r * scale, ((b0 - 90) * Math.PI) / 180, ((b1 - 90) * Math.PI) / 180); g.closePath(); return g; };
      if (sw && (sw.src === 'ship' || sw.src == null)) {   // the full map sweep: one pulse radiating out to MAP_SWEEP_NM, lighting the contours as it passes (owner, 2026-11-30)
        const r = (Math.min(360, sw.az || 0) / 360) * MAP_SWEEP_NM;
        glow(ring(r - 1.6, r - 0.4), 'rgba(255,200,90,0.45)', 1.2); glow(ring(r - 0.4, r), 'rgba(255,230,150,0.95)', 1.8);
      }
      let svR = null, svX = 0, svY = 0;
      if (sv) {   // survey: a pulse every 4 seconds out to 3 nm; the contours it has charted light as it passes
        svX = p.x(sv.lon); svY = p.y(sv.lat); svR = ((Date.now() / 4000) % 1) * SURVEY_PULSE_NM;
        const ringAt = (r0, r1) => { const g = new Path2D(); g.arc(svX, svY, Math.max(0, r1) * scale, 0, 6.2832); if (r0 > 0) { g.moveTo(svX + r0 * scale, svY); g.arc(svX, svY, r0 * scale, 0, 6.2832); } return g; };
        glow(ringAt(svR - 0.5, svR - 0.1), '#36B0BA', 1.2); glow(ringAt(svR - 0.1, svR), '#87DCFF', 1.8);
      }
      ctx.restore();
      if (svR != null) { ctx.save(); ctx.strokeStyle = '#5CD1D4'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(svX, svY, svR * scale, 0, 6.2832); ctx.stroke(); ctx.restore(); }
      if (sw && (sw.src === 'ship' || sw.src == null)) { const r = (Math.min(360, sw.az || 0) / 360) * MAP_SWEEP_NM; ctx.save(); ctx.strokeStyle = 'rgba(255,210,120,0.8)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(sx, sy, r * scale, 0, 6.2832); ctx.stroke(); ctx.restore(); }   // the pulse front, on top of everything
    }
    ctx.strokeStyle = 'rgba(100,255,218,0.25)'; ctx.setLineDash([4, 6]); ctx.lineWidth = 1; ctx.beginPath();
    for (const q of src) { const cx = p.x(q.lon), cy = p.y(q.lat); ctx.moveTo(cx + q.nm * scale, cy); ctx.arc(cx, cy, q.nm * scale, 0, 6.2832); }
    ctx.stroke(); ctx.setLineDash([]);
  }

  function drawScale(w, h, R) {   // scale bar: the main screen has no range rings
    const scale = R / nd.range, nice = [0.1, 0.25, 0.5, 1, 2, 5, 10, 20].filter((v) => v * scale < w * 0.25).pop() || 0.1, len = nice * scale, x0 = w - 60 - len, y0 = h - 34;
    ctx.strokeStyle = '#9fd8ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0, y0 - 6); ctx.lineTo(x0, y0); ctx.lineTo(x0 + len, y0); ctx.lineTo(x0 + len, y0 - 6); ctx.stroke();
    ctx.fillStyle = '#9fd8ff'; ctx.font = '600 15px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.fillText(nice + ' nm', x0 + len / 2, y0 - 10);
  }
  nd.fineRadius = () => fineNm(sim.s);

  nd.draw = () => {
    const { w, h } = nd, s = sim.s, c = ctr(), cx = w / 2, cy = h / 2;
    const R = Math.min(w, h) / 2 - 24;
    if (R < 20) return; // not laid out yet (hidden)
    ctx.clearRect(0, 0, w, h);
    if (frame) { ctx.save(); chamfer(w, h, FRAME_W / 2); ctx.clip(); }
    ctx.fillStyle = '#03121c'; ctx.fillRect(0, 0, w, h);
    const hd = (upDeg() * Math.PI) / 180, rotOn = up !== 'north';
    if (contours) { if (rotOn) { ctx.save(); ctx.translate(cx, cy); ctx.rotate(-hd); ctx.translate(-cx, -cy); } drawSeafloor(w, h, R); if (rotOn) ctx.restore(); if (!rings && chrome) drawScale(w, h, R); }
    const shipPt = (() => { const t = turn(toward(c, s)), sc = R / nd.range; return { x: cx + t.dx * sc, y: cy - t.dy * sc }; })();   // where Aqua Nova is on this chart
    if (bare) {   // the ship's mark and nothing else
      ctx.save(); ctx.translate(shipPt.x, shipPt.y); ctx.rotate(((s.heading - upDeg()) * Math.PI) / 180); ctx.fillStyle = '#3ddc84'; ctx.strokeStyle = '#04101f'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(11, 14); ctx.lineTo(0, 8); ctx.lineTo(-11, 14); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
      return;
    }
    if (rings) {
    // range rings at a quarter, half or the whole range setting, at most six, carried out to the corners of the screen (contacts are drawn that far too)
    const rx = shipPt.x, ry = shipPt.y, far = Math.max(Math.hypot(rx, ry), Math.hypot(w - rx, ry), Math.hypot(rx, h - ry), Math.hypot(w - rx, h - ry)), farNm = (far / R) * nd.range;   // round the ship (it is off the middle in look-ahead)
    const stepNm = (nd.range / 4) * ([1, 2, 4, 8].find((m) => farNm / ((nd.range / 4) * m) <= 6) || 16), step = (stepNm / nd.range) * R, nR = Math.ceil(far / step);   // a ring always falls on the range setting
    ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(100,255,218,0.25)';
    for (let i = 1; i <= nR; i++) { ctx.beginPath(); ctx.arc(rx, ry, step * i, 0, 6.2832); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(0, ry); ctx.lineTo(w, ry); ctx.moveTo(rx, 0); ctx.lineTo(rx, h); ctx.stroke();
    ctx.fillStyle = '#8fa6bd'; ctx.font = '600 14px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left';
    for (let i = 1; i <= nR; i++) { const x = rx + step * i * 0.7071 + 4, y = ry - step * i * 0.7071 - 4; if (x < w - 40 && y > 14) ctx.fillText(+(stepNm * i).toFixed(2) + ' nm', x, y); }   // labels on the north-east diagonal, clear of the cross
    ctx.textAlign = 'center'; ctx.fillStyle = '#64ffda'; ctx.font = '800 18px system-ui';
    if (up !== 'north') { const hh = (upDeg() * Math.PI) / 180; ctx.fillText('N', rx - (R + 12) * Math.sin(hh), ry - (R + 12) * Math.cos(hh) + 6); } else ctx.fillText('N', rx, Math.max(14, ry - R - 6));
    }
    { // the turning beam of a passive listen sweep, in cyan (owner, 2026-11-30)
      const sc = R / nd.range, beamLine = (brg, nm, col) => { const a = ((brg - upDeg()) * Math.PI) / 180, L = nm * sc;
        const g = ctx.createLinearGradient(shipPt.x, shipPt.y, shipPt.x + Math.sin(a) * L, shipPt.y - Math.cos(a) * L); g.addColorStop(0, col + '0.9)'); g.addColorStop(1, col + '0.15)');
        ctx.save(); ctx.strokeStyle = g; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(shipPt.x, shipPt.y); ctx.lineTo(shipPt.x + Math.sin(a) * L, shipPt.y - Math.cos(a) * L); ctx.stroke(); ctx.restore(); };
      if (s.listen && s.sonar && !craft && !focus) beamLine(((s.clock - s.listen.t0) * LISTEN_DPS) % 360, Math.max(nd.range * 1.2, 8), 'rgba(120,240,255,');
    }
    { const rip = sim.rippleNm(s); if (rip != null && rip < nd.range * 1.6) {   // active sonar: the ping's ripple spreading out from the ship
      const rr = (rip / nd.range) * R; ctx.save(); ctx.globalAlpha = Math.max(0, 1 - rip / (nd.range * 1.6)); ctx.strokeStyle = '#9ff3ff'; ctx.lineWidth = 2.5; ctx.beginPath(); if (s.beam == null) ctx.arc(shipPt.x, shipPt.y, rr, 0, 6.2832); else { const off = (upDeg() * Math.PI) / 180; ctx.arc(shipPt.x, shipPt.y, rr, ((s.beam - 20) * Math.PI) / 180 - Math.PI / 2 - off, ((s.beam + 20) * Math.PI) / 180 - Math.PI / 2 - off); } ctx.stroke(); ctx.restore(); } }   // a directed ping: an arc down its beam
    { const lbl = [up === 'hdg' ? (craft || focus ? 'TRACK UP' : 'HDG UP') : up === 'trk' ? 'TRK UP' : '', nd.ahead && !nd.pan ? 'AHEAD' : ''].filter(Boolean).join(' · '); if (lbl && chrome) { ctx.fillStyle = '#8fa6bd'; ctx.font = '700 14px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left'; if (frame) ctx.fillText(lbl, cut(w, h) + 66, cut(w, h) + 35); else ctx.fillText(lbl, Math.max(10, w * 0.07), 22); } }
    // The Route: a line through the fixes (amber once plotted, with the turn points the helm will steer through; a dim straight preview until then),
    // a cross and name for each waypoint, and a small square for each turn point.
    if (!craft && (s.fixes.length || s.wpt)) {
      const plotted = !!s.wpt || (!!s.plotted && s.route && s.route.length > 0), pts = plotted ? s.route : s.fixes;   // plotted: NAV engaged (s.wpt) or drawn only (s.plotted)
      ctx.setLineDash(s.wpt ? [12, 6] : [8, 8]); ctx.strokeStyle = plotted ? '#ffb020' : 'rgba(255,176,32,0.45)'; ctx.lineWidth = s.wpt ? 3 : 2;
      ctx.beginPath(); ctx.moveTo(shipPt.x, shipPt.y); for (const q of pts) { const a = px(q); ctx.lineTo(a.x, a.y); }
      if (s.wpt && s.routeSnapped) { const e = px(s.wpt); ctx.lineTo(e.x, e.y); }
      ctx.stroke(); ctx.setLineDash([]);
      ctx.font = '700 14px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffb020';
      let n = 0;
      if (plotted) for (const q of s.route) if (q.tp) { const a = px(q); ctx.strokeRect(a.x - 5, a.y - 5, 10, 10); ctx.fillText('TP' + ++n, a.x, a.y - 11); }
      for (const f of s.fixes) {
        if (f.type !== 'waypoint') continue;
        const a = px(f); ctx.beginPath(); ctx.arc(a.x, a.y, 9, 0, 6.2832); ctx.moveTo(a.x - 14, a.y); ctx.lineTo(a.x + 14, a.y); ctx.moveTo(a.x, a.y - 14); ctx.lineTo(a.x, a.y + 14); ctx.stroke();
        ctx.fillText(f.name, a.x, a.y + 28);
      }
    }
    // Links (owner, 2026-12-02): the comm buoy on its short tether, and data pulsing along a relay's links
    { const scale = R / nd.range, at = (o) => { const t = turn(toward(c, o)); return { x: w / 2 + t.dx * scale, y: h / 2 - t.dy * scale }; }, sp = at(s);
      const b = s.ants && s.ants.buoy;
      if (b && b.ext > 0.5 && !b.broken && !craft) {   // the buoy streams astern: horizontal reach = tether x sin(lean)
        const lean = Math.atan(Math.max(0, s.speed) / 3), m = b.ext * Math.sin(lean), px = Math.max(10, (m / 1852) * scale), a = (((s.heading + 180) - upDeg()) * Math.PI) / 180;
        const bx = sp.x + Math.sin(a) * px, by = sp.y - Math.cos(a) * px;
        ctx.save(); ctx.strokeStyle = '#D8E6F2'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(sp.x, sp.y); ctx.lineTo(bx, by); ctx.stroke();
        ctx.fillStyle = '#FFA300'; ctx.fillRect(bx - 3, by - 3, 6, 6); ctx.restore();
      }
      const relays = [...(s.auras || []).filter((q) => (q.mode === 'relay' || q.mode === 'reach') && !q.dead && !q.dark), ...(() => { const t = shuttle(); return t && t.state === 'out' && t.mode === 'relay' && !t.dead ? [t] : []; })()];
      if (relays.length && !craft) {
        const pulse = (A, B) => { ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.strokeStyle = '#174575'; ctx.lineWidth = 3; ctx.setLineDash([]); ctx.stroke(); ctx.strokeStyle = '#59C3F7'; ctx.lineWidth = 2; ctx.setLineDash([3, 9]); ctx.lineDashOffset = -(Date.now() / 30) % 12; ctx.stroke(); };
        ctx.save();
        for (const r of relays) {
          if (toward(s, r).nm <= AURA_LINK_NM) pulse(sp, at(r));   // ship to relay
          for (const q of s.auras || []) if (q !== r && !q.dead && !q.dark && !relays.includes(q) && toward(s, q).nm > AURA_LINK_NM && toward(r, q).nm <= AURA_LINK_NM) pulse(at(r), at(q));   // relay to the craft it reaches for us
        }
        ctx.setLineDash([]); ctx.restore();
      }
    }
    // Search patterns (owner, 2026-12-02: see the planned search on the map): the legs still to fly in amber, dashed; the legs flown, dim
    { const scale = R / nd.range, at = (o) => { const t = turn(toward(c, o)); return { x: w / 2 + t.dx * scale, y: h / 2 - t.dy * scale }; };
      const draw = (from, pts, k) => {   // k: index of the next waypoint
        if (!pts || pts.length < 2) return;
        ctx.save(); ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#4A6582'; ctx.setLineDash([]); ctx.beginPath(); pts.slice(0, Math.max(1, k)).forEach((p, i) => { const q = at(p); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }); ctx.stroke();
        ctx.strokeStyle = '#FFA300'; ctx.setLineDash([6, 4]); ctx.beginPath(); const f = at(from); ctx.moveTo(f.x, f.y); for (const p of pts.slice(k)) { const q = at(p); ctx.lineTo(q.x, q.y); } ctx.stroke();
        ctx.setLineDash([]); ctx.fillStyle = '#FFA300'; for (const p of pts.slice(k)) { const q = at(p); ctx.fillRect(q.x - 2, q.y - 2, 4, 4); }
        ctx.restore();
      };
      for (const q of s.auras || []) if (q.mode === 'search' && q.pat && !q.dead) { try { draw(sim.auraSeen(q), patternPoints(q.pat), q.pat.k - 1); } catch (e) { /* no pattern yet */ } }
      const tn = shuttle(); if (tn && tn.state === 'out' && tn.mode === 'search' && tn.pat && tn.pat.wps) draw(tn, tn.pat.wps, tn.pat.k);
    }
    // AURAs (deployed sensor probes): diamonds
    for (const q0 of s.auras || []) {   // drawn where we believe it is: no link, its last known position with a '?' (owner, 2026-11-30)
      const seen = sim.auraSeen(q0), q = { ...q0, lat: seen.lat, lon: seen.lon }, lost = !seen.known;
      const t = turn(toward(c, q)), scale = R / nd.range, x = w / 2 + t.dx * scale, y = h / 2 - t.dy * scale;
      if (lost && !(x < -20 || x > w + 20 || y < -20 || y > h + 20)) {
        const k = bigAura ? 17 : 8; if (bigAura && nd.selAura === q.n) { ctx.strokeStyle = '#64ffda'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, k + 9, 0, 6.2832); ctx.stroke(); }
        ctx.save(); ctx.setLineDash([4, 3]); ctx.fillStyle = 'rgba(40,48,60,0.85)'; ctx.strokeStyle = '#9aa7b8'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y - k); ctx.lineTo(x + k, y); ctx.lineTo(x, y + k); ctx.lineTo(x - k, y); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
        ctx.fillStyle = '#e6f1ff'; ctx.font = `800 ${bigAura ? 18 : 11}px system-ui`; ctx.textAlign = 'center'; ctx.fillText('?', x, y + (bigAura ? 6 : 4));
        ctx.fillStyle = '#9aa7b8'; ctx.font = '700 13px system-ui'; ctx.textAlign = 'left'; ctx.fillText(`${AURA_CODES[q.n - 1] || 'A' + q.n}?`, x + k + 4, y + 5);
        continue;
      }
      if (x < -20 || x > w + 20 || y < -20 || y > h + 20) continue;
      if (bigAura) {
        const k = 17, col = q.dead ? '#ff6b6b' : (q.mode === 'task' || q.mode === 'trail') ? '#ff9f43' : '#ffd666';
        if (nd.selAura === q.n) { ctx.strokeStyle = '#64ffda'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, k + 9, 0, 6.2832); ctx.stroke(); }
        ctx.fillStyle = '#1d4a2c'; ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x, y - k); ctx.lineTo(x + k, y); ctx.lineTo(x, y + k); ctx.lineTo(x - k, y); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#e6f1ff'; ctx.font = '800 14px system-ui'; ctx.textAlign = 'center'; ctx.fillText(AURA_CODES[q.n - 1] || 'A' + q.n, x, y + 5);
        continue;
      }
      ctx.fillStyle = (q.mode === 'task' || q.mode === 'trail') ? '#ff9f43' : '#ffd666'; ctx.beginPath(); ctx.moveTo(x, y - 7); ctx.lineTo(x + 6, y); ctx.lineTo(x, y + 7); ctx.lineTo(x - 6, y); ctx.fill();
      ctx.font = '700 14px system-ui'; ctx.textAlign = 'left'; ctx.fillText(AURA_CODES[q.n - 1] || 'A' + q.n, x + 9, y + 5);
    }
    // Remora (tethered science ROV): a violet rounded square marked Rm, on a solid, slightly slack tether to the ship (AURAs are yellow or orange diamonds)
    if (s.rov && !craft) {   // tether parted (lost): no tether line, greyed, marked at the last known position
      const lost = !!s.rov.lost, scale = R / nd.range, tr = turn(toward(c, s.rov)), ts = turn(toward(c, s)), x = w / 2 + tr.dx * scale, y = h / 2 - tr.dy * scale, sx = w / 2 + ts.dx * scale, sy = h / 2 - ts.dy * scale;
      ctx.save(); ctx.strokeStyle = '#c792ff'; ctx.lineWidth = 2;
      if (!lost) {   // a solid tether with a little slack in it, bowed to one side (owner, 2026-12-02)
        const mx = (sx + x) / 2, my = (sy + y) / 2, L = Math.hypot(x - sx, y - sy), bow = Math.min(18, L * 0.15);
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(mx + ((y - sy) / (L || 1)) * bow, my - ((x - sx) / (L || 1)) * bow, x, y); ctx.stroke();
      }
      if (lost) ctx.globalAlpha = 0.6;
      const k = bigAura ? 15 : 11; ctx.fillStyle = '#2b1a4d'; ctx.strokeStyle = lost ? '#ff6b6b' : '#c792ff'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.roundRect(x - k, y - k * 0.75, k * 2, k * 1.5, 5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e9d8ff'; ctx.font = `800 ${bigAura ? 14 : 12}px system-ui`; ctx.textAlign = 'center'; ctx.fillText(lost ? 'Rm?' : 'Rm', x, y + 4.5); ctx.restore();
    }
    // Tern (the shuttle): a pink arrowhead marked Tn, pointing along her heading, while she is out of the bay
    { const sh = shuttle();
      if (sh && sh.state === 'out' && sh.lat != null && !craft) {
        const scale = R / nd.range, tt = turn(toward(c, sh)), x = w / 2 + tt.dx * scale, y = h / 2 - tt.dy * scale;
        if (x > -20 && x < w + 20 && y > -20 && y < h + 20) {
          const k = bigAura ? 15 : 12, a = (((sh.heading || 0) - upDeg()) * Math.PI) / 180;
          ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = sh.dead ? '#5a2a3a' : '#4a1d38'; ctx.strokeStyle = sh.dead ? '#ff6b6b' : '#ff7eb6'; ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.moveTo(0, -k * 1.2); ctx.lineTo(k, k); ctx.lineTo(0, k * 0.5); ctx.lineTo(-k, k); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
          ctx.fillStyle = '#ffd0e6'; ctx.font = `800 ${bigAura ? 14 : 12}px system-ui`; ctx.textAlign = 'left'; ctx.fillText('Tn', x + k + 3, y + 4);
        } } }
    // Mission areas (owner, 2026-11-27): a box on the chart for each area a mission assigns (the Trials AO, a patrol area). Amber; a patrol
    // area is dashed until its window opens. The player makes a waypoint and sails into it: an area is not a destination.
    const boxes = [...(sim.missionAreas || []), ...(sim.tempAOs || []).map((ao) => { const dLat = ao.radius / 60, dLon = ao.radius / (60 * Math.cos((ao.lat * Math.PI) / 180)), open = s.clock >= ao.from && s.clock <= ao.to;
      return { name: `PATROL AREA${open ? ' · ON STATION' : ''}`, lat0: ao.lat - dLat, lat1: ao.lat + dLat, lon0: ao.lon - dLon, lon1: ao.lon + dLon, dashed: !open }; })];
    for (const b of boxes) {
      const a = px({ lat: b.lat1, lon: b.lon0 }), c = px({ lat: b.lat0, lon: b.lon1 });
      if (c.x < -20 || a.x > w + 20 || c.y < -20 || a.y > h + 20) continue;
      ctx.save(); ctx.strokeStyle = '#ffb020'; ctx.lineWidth = b.dashed ? 2 : 3; ctx.setLineDash(b.dashed ? [10, 8] : []); ctx.globalAlpha = 0.85;
      if (up !== 'north') { const q = [px({ lat: b.lat1, lon: b.lon0 }), px({ lat: b.lat1, lon: b.lon1 }), px({ lat: b.lat0, lon: b.lon1 }), px({ lat: b.lat0, lon: b.lon0 })]; ctx.beginPath(); q.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.stroke(); }
      else ctx.strokeRect(a.x, a.y, Math.max(6, c.x - a.x), Math.max(6, c.y - a.y));
      ctx.setLineDash([]); ctx.fillStyle = '#ffb020'; ctx.font = '700 15px system-ui'; ctx.textAlign = 'left'; ctx.fillText(b.name, Math.max(4, a.x + 4), Math.max(16, a.y - 8)); ctx.restore();
    }
    // POIs
    ctx.font = '700 17px system-ui';
    for (const poi of s.pois) {
      if (poi.type === 'dock' && !nd.show.base) continue;
      const p = px(poi);
      if (p.x < -40 || p.x > w + 40 || p.y < -40 || p.y > h + 40) continue;
      const isSel = nd.sel && nd.sel.id === poi.id, isW = s.wpt && s.wpt.id === poi.id;
      if (poi.type === 'dock') { ctx.save(); ctx.translate(p.x, p.y); drawContact(ctx, 'installation', placeAffiliation(poi), 10); ctx.restore(); if (isW) { ctx.strokeStyle = '#ffb020'; ctx.lineWidth = 3; ctx.strokeRect(p.x - 14, p.y - 14, 28, 28); } }
      else {
        ctx.fillStyle = isW ? '#ffb020' : isSel ? '#ffffff' : poi.stance === 'hostile' ? '#ff6b6b' : poi.stance === 'wary' ? '#ffb86b' : '#64ffda';
        ctx.beginPath(); ctx.moveTo(p.x, p.y - 10); ctx.lineTo(p.x + 9, p.y + 7); ctx.lineTo(p.x - 9, p.y + 7); ctx.closePath(); ctx.fill();
      }
      if (isSel) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, 18, 0, 6.2832); ctx.stroke(); }
      if (nd.range > 32 && !isSel && !isW) continue;   // zoomed far out the sites sit on top of each other: names only for the selected one and the destination
      ctx.fillStyle = '#e6f1ff'; ctx.fillText(poi.name.length > 22 ? poi.name.slice(0, 21) + '…' : poi.name, p.x, p.y + 28);
    }
    // surface traffic, drawn like a naval tactical plot: a frame for what we know (yellow clover unknown, blue circle friendly, green square neutral, amber diamond suspect, red diamond hostile), a course vector, and a label.
    // A bearing-only sonar contact is a dashed bearing line from the listener with its bearing at the end; two bearings make a fix (dashed ring = error).
    // Each bearing-only contact gets ONE line (the ship's own bearing when it hears it, else the first AURA's), with its marker ON the line and the
    // bearing beside it. A contact heard in the last minute stays, faded, where it was (traffic.chartShips), so nothing blinks at the edge of range.
    // On a craft's own chart (the selected AURA's NAV MAP; owner, 2026-12-03) the shared picture shows too, with EVERY bearing line: the
    // ship's and each AURA's, so the lines can be seen to cross.
    if (nd.show.ships) for (const a of chartShips()) {
      const ik = units > 1.5 ? 0.55 : 1, kf = ik < 1 ? 0.8 : 1;   // the big main screen draws contact symbols, vectors and text smaller
      const v = a.v, aff = affiliation(v), col = frameColour(aff), r = (9 + v.size * 1.5) * ik, fade = a.stale ? 0.4 : 1;
      if (!a.pos) {
        const ln = a.lines.find((l) => l.src === 'ship') || a.lines[0]; if (!ln) continue;
        if (craft) for (const l2 of a.lines) if (l2 !== ln) {   // the other listeners' bearings: plain dashed lines to the chart edge
          const o2 = px(l2.from), t2 = ((l2.brg - upDeg()) * Math.PI) / 180, L2 = Math.hypot(w, h);
          ctx.save(); ctx.strokeStyle = col; ctx.globalAlpha = 0.55 * fade; ctx.lineWidth = 1.3; ctx.setLineDash([5, 6]); ctx.beginPath(); ctx.moveTo(o2.x, o2.y); ctx.lineTo(o2.x + Math.sin(t2) * L2, o2.y - Math.cos(t2) * L2); ctx.stroke(); ctx.restore();
        }
        ctx.save(); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.globalAlpha = 0.75 * fade; ctx.lineWidth = 1.5; ctx.setLineDash([7, 5]); ctx.font = `700 ${12 * kf}px ui-monospace, Menlo, monospace`; ctx.textAlign = 'left';
        const o = px(ln.from), th = ((ln.brg - upDeg()) * Math.PI) / 180, ux = Math.sin(th), uy = -Math.cos(th), len = Math.min(w, h) / 2 - 20;
        // the marker sits on the line where it crosses 80% of the chart radius (kept inside the chart); the line runs from the listener through it
        let k = len * 0.8; const lim = (x, a0, a1) => Math.max(a0, Math.min(a1, x));
        for (const [p0, d, a0, a1] of [[o.x, ux, 18, w - 18], [o.y, uy, 18, h - 18]]) if (d) { const t = ((d > 0 ? a1 : a0) - p0) / d; if (t > 0) k = Math.min(k, t); }
        const lx = lim(o.x + ux * k, 18, w - 18), ly = lim(o.y + uy * k, 18, h - 18);
        ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(lx, ly); ctx.stroke(); ctx.setLineDash([]);
        ctx.save(); ctx.translate(lx, ly); drawContact(ctx, 'unknown', 'unknown', 8 * ik); ctx.restore();
        if (nd.show.labels) ctx.fillText(String(Math.round(ln.brg)).padStart(3, '0') + '°', lx + 12 * ik, ly + 4);
        ctx.restore(); continue;
      }
      ctx.save(); ctx.globalAlpha = fade;
      const q = px(a.pos);
      if (craft) for (const l2 of a.lines || []) { const o2 = px(l2.from); ctx.save(); ctx.strokeStyle = col; ctx.globalAlpha = 0.5 * fade; ctx.lineWidth = 1.2; ctx.setLineDash([5, 6]); ctx.beginPath(); ctx.moveTo(o2.x, o2.y); ctx.lineTo(q.x, q.y); ctx.stroke(); ctx.restore(); }   // who hears it, and from where
      if (q.x < -20 || q.x > w + 20 || q.y < -20 || q.y > h + 20) { ctx.restore(); continue; }
      const isSel = s.selContact === 'ship:' + v.id, fixOnly = !a.ais && a.pos.err > 0.05;
      if (fixOnly) { const er = Math.max(r + 4, (a.pos.err / nd.range) * (Math.min(w, h) / 2 - 24)); ctx.save(); ctx.strokeStyle = col; ctx.globalAlpha = 0.7; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.arc(q.x, q.y, er, 0, 6.2832); ctx.stroke(); ctx.restore(); }
      if (a.pos.hdg != null && v.kt > 0.3) {   // course vector: longer for a faster ship
        const th = ((a.pos.hdg - upDeg()) * Math.PI) / 180, L = r + (6 + v.kt * 1.6) * ik;
        ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(q.x + Math.sin(th) * r, q.y - Math.cos(th) * r); ctx.lineTo(q.x + Math.sin(th) * L, q.y - Math.cos(th) * L); ctx.stroke(); ctx.restore();
      }
      ctx.save(); ctx.translate(q.x, q.y); drawContact(ctx, 'surface', aff, r, { faint: fixOnly }); ctx.restore();
      if (isSel) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q.x, q.y, r + 7 * ik, 0, 6.2832); ctx.stroke(); }
      if (nd.range <= 16 && nd.show.labels) {
        // three short lines: the name; where it is from us (BRG, range); and where it is going (CRS is its course, the same as its vector, then its speed)
        const lx = q.x + r + 6, tag = a.ais ? 'AIS ' : fixOnly ? 'FIX ' : '', t = toward(s, a.pos), pad = (n) => String(Math.round(n)).padStart(3, '0');
        ctx.fillStyle = col; ctx.font = `700 ${12 * kf}px system-ui`; ctx.textAlign = 'left'; ctx.fillText(v.ident ? v.name : 'UNKNOWN', lx, q.y - 1);
        ctx.font = `${11 * kf}px ui-monospace, Menlo, monospace`; ctx.fillStyle = '#b8c9dc';
        ctx.fillText(`${tag}BRG ${pad(t.brg)}° ${t.nm.toFixed(1)}nm`, lx, q.y + 11 * kf + 1);
        if (a.pos.hdg != null) ctx.fillText(`CRS ${pad(a.pos.hdg)}° ${Math.round(v.kt)}kt`, lx, q.y + 22 * kf + 2);
      }
      ctx.restore();   // the fade
    }
    // ship (centre), or in craft mode the craft at the centre and the ship where it is
    const mark = (x, y, hd, col, big) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate((hd * Math.PI) / 180);
      ctx.fillStyle = col; ctx.strokeStyle = '#04101f'; ctx.lineWidth = 2;
      const k = big ? 1 : 0.7;
      ctx.beginPath(); ctx.moveTo(0, -16 * k); ctx.lineTo(11 * k, 14 * k); ctx.lineTo(0, 8 * k); ctx.lineTo(-11 * k, 14 * k); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    };
    if (craft) {
      const t = toward(c, s), scale = R / nd.range; mark(w / 2 + t.dx * scale, h / 2 - t.dy * scale, s.heading, '#3ddc84', false);
      drawCross({ x: cx, y: cy }, w, h, c.heading);   // the craft's own diamond sits in the middle; its fore, aft, port and starboard lines round it (owner, 2026-12-03: no ship arrow on top of the AURA)
    } else mark(shipPt.x, shipPt.y, s.heading - upDeg(), '#3ddc84', true);
    // where we will be in an hour at the present speed: a light dashed vector from the ship
    if (!craft && s.speed > 0.2) {
      const nm = s.speed, a = ((s.heading - upDeg()) * Math.PI) / 180, scale = R / nd.range, ex = shipPt.x + Math.sin(a) * nm * scale, ey = shipPt.y - Math.cos(a) * nm * scale;
      ctx.save(); ctx.strokeStyle = 'rgba(190,235,255,0.65)'; ctx.lineWidth = 1.5; ctx.setLineDash([7, 7]); ctx.beginPath(); ctx.moveTo(shipPt.x + Math.sin(a) * 18, shipPt.y - Math.cos(a) * 18); ctx.lineTo(ex, ey); ctx.stroke(); ctx.setLineDash([]);
      if (ex > 0 && ex < w && ey > 0 && ey < h) { ctx.beginPath(); ctx.arc(ex, ey, 4, 0, 6.2832); ctx.stroke(); ctx.fillStyle = 'rgba(190,235,255,0.85)'; ctx.font = '600 13px ui-monospace, Menlo, monospace'; ctx.textAlign = 'left'; ctx.fillText(`1 h · ${nm.toFixed(1)} nm`, ex + 8, ey - 6); }
      ctx.restore();
    }
    if (frame) { drawCross(shipPt, w, h); ctx.restore(); drawFrame(w, h); drawNorth(); }
  };

  // ---- the framed chart (AURA page): chamfered border, the ship's four lines, north pointer ----
  const FRAME_W = 6, FRAME_COL = '#5CD1D4', cut = (w, h) => Math.round(Math.min(w, h) * 0.075);
  function chamfer(w, h, i) {   // the chart's outline, inset i px, corners cut at 45 degrees
    const c = cut(w, h); ctx.beginPath();
    ctx.moveTo(i + c, i); ctx.lineTo(w - i - c, i); ctx.lineTo(w - i, i + c); ctx.lineTo(w - i, h - i - c); ctx.lineTo(w - i - c, h - i); ctx.lineTo(i + c, h - i); ctx.lineTo(i, h - i - c); ctx.lineTo(i, i + c); ctx.closePath();
  }
  function drawFrame(w, h) { ctx.save(); ctx.strokeStyle = FRAME_COL; ctx.lineWidth = FRAME_W; ctx.lineJoin = 'miter'; chamfer(w, h, FRAME_W / 2); ctx.stroke(); ctx.restore(); }
  function drawCross(p, w, h, hdg = sim.s.heading) {   // fore, aft, port and starboard from the ship (or a craft) out to the frame, with a gap round its mark
    const a = ((hdg - upDeg()) * Math.PI) / 180, L = Math.hypot(w, h), g = 22;
    ctx.save(); ctx.strokeStyle = FRAME_COL; ctx.lineWidth = 2; ctx.beginPath();
    for (let k = 0; k < 4; k++) { const b = a + (k * Math.PI) / 2, sx = Math.sin(b), cy = -Math.cos(b); ctx.moveTo(p.x + sx * g, p.y + cy * g); ctx.lineTo(p.x + sx * L, p.y + cy * L); }
    ctx.stroke(); ctx.restore();
  }
  function drawNorth() {   // a compass pointer in the top-left corner: the arrow points to true north as the chart turns
    const x = cut(nd.w, nd.h) + 30, y = cut(nd.w, nd.h) + 30, r = 22, a = (-upDeg() * Math.PI) / 180;
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = '#071324'; ctx.strokeStyle = FRAME_COL; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.2832); ctx.fill(); ctx.stroke();
    ctx.rotate(a);
    ctx.fillStyle = '#FFB838'; ctx.beginPath(); ctx.moveTo(0, -r + 3); ctx.lineTo(7, 4); ctx.lineTo(0, 0); ctx.lineTo(-7, 4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#647E99'; ctx.beginPath(); ctx.moveTo(0, r - 3); ctx.lineTo(7, 4); ctx.lineTo(0, 0); ctx.lineTo(-7, 4); ctx.closePath(); ctx.fill();
    ctx.rotate(-a); ctx.fillStyle = '#FFB838'; ctx.font = '800 15px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('N', Math.sin(a) * (r + 11), -Math.cos(a) * (r + 11)); ctx.restore();
  }

  nd.setPan = (p) => { nd.pan = p; nd.draw(); };
  nd.setUp = (u) => { up = u; nd.draw(); };   // 'north' | 'hdg' | 'trk'
  nd.getUp = () => up;
  nd.setAhead = (on) => { nd.ahead = !!on; nd.draw(); };   // centre the chart on a point (null = back on the ship)
  nd.setRange = (r) => { nd.range = r; nd.draw(); };
  nd.zoom = (dir) => {
    const i = RANGES.indexOf(nd.range);
    nd.setRange(RANGES[Math.max(0, Math.min(RANGES.length - 1, i + dir))]);
    return nd.range;
  };

  canvas.addEventListener('pointerdown', (e) => {
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) * (nd.w / r.width), y = (e.clientY - r.top) * (nd.h / r.height);   // into canvas units
    if (onAura) { let bw = null, dw = 40; for (const q of sim.s.auras || []) { const t = toward(ctr(), sim.auraSeen(q)), tt = turn(t), sc = (Math.min(nd.w, nd.h) / 2 - 24) / nd.range, d = Math.hypot(nd.w / 2 + tt.dx * sc - x, nd.h / 2 - tt.dy * sc - y); if (d < dw) { dw = d; bw = q; } } if (bw) { onAura(bw); return; } }
    let best = null, bd = 44 / ((r.width / (wrap.offsetWidth || r.width)) * units); // a finger-sized pick radius, in canvas units
    for (const poi of sim.s.pois) { const p = px(poi); const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = poi; } }
    if (pickShips && !craft && nd.show && nd.show.ships) for (const a of chartShips()) { if (!a.pos) continue; const p = px(a.pos), d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = { kind: 'ship', a }; } }   // ships too (the Main display page: owner, 2026-12-01)
    if (best && best.kind === 'ship') { onPick && onPick(best); return; }
    nd.sel = best; nd.draw(); onPick && onPick(best);
  });

  nd.redraw = frameThrottle(nd.draw);
  const ro = new ResizeObserver(resize); ro.observe(wrap);
  nd.destroy = () => { ro.disconnect(); canvas.remove(); };
  resize();
  return nd;
}
