// The SNR page of the bridge console: passive sonar.
//   Left half of the display: a top-down, track-up map centred on the chosen source, with range rings. Every contact is a light bearing line from the source.
//   With a fix the contact's symbol and name are at its place; with no fix a "?" sits at the end of the line, on the outer ring.
//   Right half: the contacts by range (or, with no range, by age). A tap on a symbol, a line or a row opens the info box in its place.
//   The same page is the main page of the Sensors station (mountSnr below).
//   Centre controls: Source (a list: the ship or an AURA), Full sweep, and with a contact picked, Scan and Clear.   Right desk: range - and +, DSP.
import { MAP_SWEEP_NM, sim, toward, sonarMode, BEAM_HALF, LISTEN_DPS, clockText, AURA_CODES } from './sim.js';
import { el } from './util.js';
import { mapZoom } from './mapZoom.js';
import { scanned, fileScan, observe } from './findings.js';
import { surveySite, surveying, startSurvey, stopSurvey, SURVEY_KT, startPassive, passiveRunning } from './survey.js';
import { tell } from './notify.js';
import { drawContact, contactSvg, frameColour } from './contactIcons.js';
import { sources, source, setSource, contactsFor, sonarContacts, selected, select, snr, sweeping, startMapSweep, stopSweep, startScan, canScan, toggleInvestigate, canInvestigate, SCAN_NM, trackLog } from './sonar.js';

const RANGES = [0.5, 1, 2, 4, 8, 16, 32, 64, 128, 256];   // the same steps as the NAV chart: one master range for the whole console
const set = (node, v) => { if (node._v !== v) { node._v = v; node.textContent = v; } };
const pad3 = (v) => String(Math.round(v) % 360).padStart(3, '0');
const view = { range: 8 };   // the master range: shared by the large and the medium copy, and with NAV (bridge.js links the two)
const hooks = [];
/** Set the range from outside (NAV zoomed). */
export const setSnrRange = (r) => { view.range = r; };
/** Set the master range from a page that zooms (Main display NAV) and tell the other pages. */
export const setSnrRangeAll = (r) => { view.range = r; hooks.forEach((f) => f(r)); };
/** The SNR range now (nm). */
export const snrRange = () => view.range;
/** Call f(range) when the SNR range buttons change the range. */
export const onSnrRange = (f) => hooks.push(f);
/** The sonar the page works: the Source's (the ship, or the AURA picked as Source; owner, 2026-12-03). */
const ear = (id = source().id) => sim.ear(id) || sim.s;
const ageText = (s) => (s < 90 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min`);

// ---- what the SNR controls do: shared by the HD page here and the retro pixel page (pxSnr.js), so the two never differ ----
const atSite = () => { const a = sim.s.at; return a && a.type !== 'dock' && !scanned(a) ? a : null; };   // the ship at a site it has not scanned yet
export const snrAct = {
  ear: (id) => ear(id), atSite,
  zoom(d) { const i = Math.max(0, Math.min(RANGES.length - 1, RANGES.indexOf(view.range) + d)); view.range = RANGES[i]; hooks.forEach((f) => f(view.range)); sim.touch(); },
  setMode(m) { const E = ear(), was = sonarMode(E), who = source().id === 'ship' ? '' : source().name + ': ';
    if (m !== 'off' && E === sim.s && sim.outOfWater()) { tell('sensors', 'The sonar will not work out of the water, Captain. We are in the dry dock.'); return; }
    sim.setSonarMode(m, E);
    if (m !== was) tell('sensors', who + (m === 'active' ? (E.beam == null ? 'going active. We will hear a long way, and everyone out there will hear us.' : `directed ping down ${pad3(E.beam)}. Only that sector hears us.`) : m === 'passive' ? 'passive, listening only.' : 'sonar off.').replace(/^./, (x) => x.toUpperCase())); },
  beam() { const E = ear(); if (E.beam == null) { const sel = selected(); sim.setBeam(sel ? sel.bearing : source().heading, E); } else sim.setBeam(null, E); },   // no speech (owner, 2026-12-03): the wedge on the scope says it
  listen() { const E = ear(); if (E.listen) { E.listen = null; sim.touch(); } else sim.startListen(E); },
  mapping() { sim.setMapping(sim.s.mapping === false); },
  sweep() { if (sweeping()) stopSweep(); else startMapSweep(); },
  siteScan() { const a = atSite(); if (!a || passiveRunning()) return; const r = startPassive(a); tell('sensors', r.ok ? `Listening and looking at ${a.name}, Captain. ${r.mins} minutes, and we have to hold station.` : 'We need to slow down to scan the site.', r.ok ? '' : 'error'); },   // listen and look (owner, 2026-12-02)
  survey() {   // hold station at a site for 30 minutes: a detailed chart and a survey finding (survey.js)
    if (surveying()) { stopSurvey('captain'); return; }
    const x = startSurvey(); tell('sensors', x.ok ? `Surveying ${surveySite().name}, Captain: sonar pulses out to 3 miles, charting the floor in detail. Thirty minutes. Hold station.` : x.why === 'fast' ? `Slow to ${SURVEY_KT} knots or less to survey` : 'Bring the ship to a site first', x.ok ? 'mission' : 'error'); },
  scan() { startScan(); },
  deselect() { const st = snr(); if (st.sel) select(st.sel); },
  invest() { toggleInvestigate(); sim.touch(); },
  // a tap on a contact (scope or list) selects it; with a focused beam it also centres the beam on it, and a second tap keeps it selected
  // (owner, 2026-12-03: select AND focus). Without a focused beam a second tap closes it, as before.
  pick(id) { const E = ear(), c = contactsFor(source().id).find((q) => q.id === id), focused = E.sonar && E.beam != null;
    if (focused && c) { sim.setBeam(c.bearing, E); if (snr().sel !== id) select(id); } else select(id); },
  aim(brg) { sim.setBeam(brg, ear()); },
};

export function createSnrView({ bbtn }) {
  const copies = [];
  const rangeTxt = el('span', { class: 'rng' });
  const zoom = snrAct.zoom;

  function make(compact, res = 1) {   // res: canvas resolution factor (below 1 = chunky pixels)
    const m = el('div', { class: 'bd bd-snr' + (compact ? ' compact' : '') });
    const wrap = el('div', { class: 'snr-map' }), canvas = el('canvas'); wrap.append(canvas); const ctx = canvas.getContext('2d');
    const side = el('div', { class: 'snr-side' });
    const head = el('div', { class: 'snr-head' }), stat = el('div', { class: 'snr-stat' }), list = el('div', { class: 'snr-list' });
    const info = el('div', { class: 'snr-info' });
    // the track log (owner, 2026-11-29): every designated track, newest first, with what we know of it
    let logMode = false;
    const logBtn = el('button', { class: 'snr-logbtn', text: 'TRACK LOG', onclick: (e) => { e.stopPropagation(); logMode = !logMode; logBtn.classList.toggle('on', logMode); logBox._sig = ''; update(); } });
    const logBox = el('div', { class: 'snr-list snr-log' });
    side.append(head, el('div', { class: 'snr-statrow' }, stat, logBtn), list, logBox, info); m.append(wrap, side);
    const hits = []; let W = 0, H = 0, G = null;   // G: the last drawn centre and heading (aiming the beam by a tap)

    // ---- the info box: short labels, six values in a grid, one line of sound. A tap on the box closes it (a second tap on the contact does too). ----
    const iName = el('b', { class: 'in-name' }), iType = el('div', { class: 'in-type' }), iNotes = el('div', { class: 'in-notes' });
    const iVals = {}, iRows = el('div', { class: 'in-rows' });
    for (const [k, l] of [['brg', 'BRG'], ['rng', 'RNG'], ['spd', 'SPEED'], ['dep', 'DEPTH'], ['crs', 'CRS'], ['age', 'AGE']]) { iVals[k] = el('b'); iRows.append(el('div', { class: 'in-r' }, el('small', { text: l }), iVals[k])); }
    info.append(iName, iType, iRows, iNotes); info.addEventListener('click', () => select(snr().sel));

    // a tap on a contact (scope or list) selects it; with a focused beam it also centres the beam on it, and a second tap keeps it selected
    // (owner, 2026-12-03: select AND focus). Without a focused beam a second tap closes it, as before.
    const pick = snrAct.pick;
    // ---- the list ----
    const rows = new Map();
    const rowFor = (c) => {
      let r = rows.get(c.id);
      if (!r) {
        const ic = el('span', { class: 'sr-ic' }), nm = el('b'), sub = el('small'), rg = el('span', { class: 'sr-rg' });
        const b = el('button', { class: 'snr-row', onclick: () => pick(c.id) }, ic, el('span', { class: 'sr-t' }, nm, sub), rg);
        r = { b, ic, nm, sub, rg, key: '' }; rows.set(c.id, r);
      }
      return r;
    };

    function draw(src, cons) {
      const r = canvas.parentNode.getBoundingClientRect(), lw = wrap.offsetWidth, lh = wrap.offsetHeight; if (!lw || !lh) return;
      const sc = r.width / lw, dpr = Math.min(window.devicePixelRatio || 1, 2) * res, cw = Math.round(lw * sc * dpr), ch = Math.round(lh * sc * dpr);
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; canvas.style.width = lw + 'px'; canvas.style.height = lh + 'px'; }
      ctx.setTransform(canvas.width / lw, 0, 0, canvas.height / lh, 0, 0); W = lw; H = lh;
      const u = Math.max(0.8, Math.min(lw, lh) / 440), cx = lw / 2, cy = lh / 2, R = Math.min(lw, lh) / 2 - 22 * u, hd = (src.heading * Math.PI) / 180, range = view.range;
      G = { cx, cy, hd, src: src.id };
      const at = (brg, nm) => { const a = (brg * Math.PI) / 180 - hd, k = (nm / range) * R; return { x: cx + Math.sin(a) * k, y: cy - Math.cos(a) * k }; };
      ctx.clearRect(0, 0, lw, lh);
      ctx.fillStyle = '#0B0F1A'; ctx.fillRect(0, 0, lw, lh);
      // range rings and the bearing scale
      ctx.lineWidth = 1; ctx.font = `${12 * u}px system-ui`; ctx.textAlign = 'left';
      for (let i = 1; i <= 4; i++) { ctx.strokeStyle = i === 4 ? 'rgba(92, 209, 212,.7)' : 'rgba(92, 209, 212,.28)'; ctx.lineWidth = i === 4 ? 2 : 1; ctx.beginPath(); ctx.arc(cx, cy, (R * i) / 4, 0, 6.2832); ctx.stroke(); ctx.fillStyle = 'rgba(186, 200, 217,.75)'; ctx.fillText(`${+(range * i / 4).toFixed(2)}`, cx + 4, cy - (R * i) / 4 + 13 * u); }
      ctx.strokeStyle = 'rgba(92, 209, 212,.7)'; ctx.fillStyle = '#87DCFF'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `${12 * u}px system-ui`;
      for (let b = 0; b < 360; b += 10) {
        const a = (b * Math.PI) / 180 - hd, major = b % 30 === 0, r0 = R + (major ? -9 : -5) * u; ctx.lineWidth = major ? 1.6 : 1; ctx.beginPath();
        ctx.moveTo(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0); ctx.lineTo(cx + Math.sin(a) * R, cy - Math.cos(a) * R); ctx.stroke();
        if (major) ctx.fillText(b === 0 ? 'N' : pad3(b), cx + Math.sin(a) * (R + 13 * u), cy - Math.cos(a) * (R + 13 * u));
      }
      ctx.textBaseline = 'alphabetic';
      // active sonar: the ping's ripple spreading out from the ship (owner, 2026-11-27: like a ripple in a pond)
      const E = ear(src.id), rip = sim.rippleNm(E);
      if (rip != null && rip < range * 1.6) { const rr = (rip / range) * R; ctx.save(); ctx.globalAlpha = Math.max(0, 1 - rip / (range * 1.6)); ctx.strokeStyle = '#87DCFF'; ctx.lineWidth = 3 * u; ctx.beginPath(); (E.beam == null ? ctx.arc(cx, cy, rr, 0, 6.2832) : ctx.arc(cx, cy, rr, ((E.beam - BEAM_HALF) * Math.PI) / 180 - hd - Math.PI / 2, ((E.beam + BEAM_HALF) * Math.PI) / 180 - hd - Math.PI / 2)); ctx.stroke(); ctx.globalAlpha *= 0.35; ctx.lineWidth = 10 * u; ctx.beginPath(); (E.beam == null ? ctx.arc(cx, cy, Math.max(0, rr - 8 * u), 0, 6.2832) : ctx.arc(cx, cy, Math.max(0, rr - 8 * u), ((E.beam - BEAM_HALF) * Math.PI) / 180 - hd - Math.PI / 2, ((E.beam + BEAM_HALF) * Math.PI) / 180 - hd - Math.PI / 2)); ctx.stroke(); ctx.restore(); }
      // the beam (owner, 2026-11-29): a wedge down the focused or directed bearing; the passive listen sweep: a turning line
      if (E.sonar && E.beam != null) {
        const a0 = ((E.beam - BEAM_HALF) * Math.PI) / 180 - hd - Math.PI / 2, a1 = ((E.beam + BEAM_HALF) * Math.PI) / 180 - hd - Math.PI / 2;
        ctx.save(); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, a0, a1); ctx.closePath(); ctx.fillStyle = E.sonarActive ? 'rgba(135, 220, 255,.16)' : 'rgba(92, 209, 212,.12)'; ctx.fill();
        ctx.strokeStyle = E.sonarActive ? 'rgba(135, 220, 255,.7)' : 'rgba(92, 209, 212,.6)'; ctx.lineWidth = 1.5 * u; ctx.stroke();
        ctx.fillStyle = '#87DCFF'; ctx.font = `700 ${12 * u}px system-ui`; ctx.textAlign = 'center'; const am = (a0 + a1) / 2; ctx.fillText(`BEAM ${pad3(E.beam)}`, cx + Math.cos(am) * R * 0.55, cy + Math.sin(am) * R * 0.55); ctx.restore();
      }
      if (E.listen) {
        const az = Math.min(360, (sim.s.clock - E.listen.t0) * LISTEN_DPS), a = (az * Math.PI) / 180 - hd - Math.PI / 2;
        ctx.save(); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, -hd - Math.PI / 2, a); ctx.closePath(); ctx.fillStyle = 'rgba(92, 209, 212,.07)'; ctx.fill();
        ctx.strokeStyle = '#5CD1D4'; ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); ctx.stroke(); ctx.restore();
      }
      // the full map sweep: one pulse radiating out to MAP_SWEEP_NM (owner, 2026-11-30)
      const sw = snr().sweep;
      if (sw && sw.src === src.id) {
        const rr = Math.min(R, ((Math.min(360, sw.az) / 360) * MAP_SWEEP_NM / range) * R);
        ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, rr, 0, 6.2832); ctx.fillStyle = 'rgba(255, 224, 102,.06)'; ctx.fill();
        ctx.strokeStyle = '#FFE066'; ctx.lineWidth = 2.5 * u; ctx.beginPath(); ctx.arc(cx, cy, rr, 0, 6.2832); ctx.stroke(); ctx.restore();
      }
      // contacts
      hits.length = 0; const st = snr();
      for (const c of cons) {
        // the bearing line: from the centre, or (a contact only another listener hears) from that listener's place; it ends on the outer ring
        let o = { x: cx, y: cy }; if (c.remote) { const t = toward(src, c.from); o = at(t.brg, t.nm); }
        const ra = (c.bearing * Math.PI) / 180 - hd, dx = Math.sin(ra), dy = -Math.cos(ra), ox = o.x - cx, oy = o.y - cy, bq = ox * dx + oy * dy, disc = bq * bq - (ox * ox + oy * oy - R * R);
        const tt = disc < 0 ? -1 : -bq + Math.sqrt(disc), picked = st.sel === c.id;
        if (!c.pos && tt <= 0) continue;   // heard by a listener outside the map and pointing away: nothing to draw at this range
        const edge = c.pos || tt > 0 ? { x: o.x + dx * Math.max(tt, 0), y: o.y + dy * Math.max(tt, 0) } : o;
        ctx.save(); if (c.lost) ctx.setLineDash([4, 6]);
        ctx.strokeStyle = picked ? '#FFE066' : c.lost ? 'rgba(216, 230, 242,.22)' : 'rgba(216, 230, 242,.42)'; ctx.lineWidth = picked ? 2.4 : 1.2; ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(edge.x, edge.y); ctx.stroke(); ctx.restore();
        const inside = c.pos && c.range <= range, p = c.pos ? (inside ? at(c.bearing, c.range) : at(c.bearing, range)) : edge, rad = 11 * u;
        ctx.save(); ctx.translate(p.x, p.y); ctx.globalAlpha = c.lost ? 0.4 : c.pos && !inside ? 0.7 : 1;
        if (picked) { ctx.strokeStyle = '#FFE066'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(0, 0, rad + 7 * u, 0, 6.2832); ctx.stroke(); }
        drawContact(ctx, c.pos ? c.icon.type : 'unknown', c.pos ? c.icon.aff : 'unknown', rad);
        ctx.restore();
        ctx.font = `${12.5 * u}px system-ui`; ctx.textBaseline = 'middle'; ctx.fillStyle = c.pos ? '#D8E6F2' : '#FFE066'; ctx.globalAlpha = c.lost ? 0.5 : 1;
        const label = c.pos ? `${c.name}  ${c.range.toFixed(1)}` : `${pad3(c.bearing)}°`, left = p.x > cx + R * 0.45;
        ctx.textAlign = left ? 'right' : 'left'; ctx.fillText(label, p.x + (left ? -rad - 5 * u : rad + 5 * u), p.y); ctx.globalAlpha = 1; ctx.textBaseline = 'alphabetic';
        hits.push({ id: c.id, x: p.x, y: p.y, r: rad + 10 * u, x1: o.x, y1: o.y, x2: edge.x, y2: edge.y });
      }
      // the AURAs out, as on the AURA page (owner, 2026-12-03): a diamond with its two letters where it is; a tap makes it the Source.
      // Its contacts' bearing lines already start from it. No link: grey, dashed, at its last known place with a '?'.
      for (const w of sim.s.auras) {
        if (w.dead || String(w.n) === String(src.id)) continue;
        const seen = sim.auraSeen(w), t = toward(src, seen); if (t.nm > range) continue;
        const p = at(t.brg, t.nm), k = 10 * u, lost = !seen.known, col = lost ? '#A1B1C4' : (w.mode === 'task' || w.mode === 'trail') ? '#FFB838' : '#FFE066';
        ctx.save(); if (lost) ctx.setLineDash([4, 3]); ctx.fillStyle = lost ? 'rgba(40, 48, 64,0.85)' : '#283040'; ctx.strokeStyle = col; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(p.x, p.y - k); ctx.lineTo(p.x + k, p.y); ctx.lineTo(p.x, p.y + k); ctx.lineTo(p.x - k, p.y); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
        ctx.fillStyle = '#D8E6F2'; ctx.font = `800 ${9 * u}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(lost ? '?' : AURA_CODES[w.n - 1] || 'A' + w.n, p.x, p.y + 0.5); ctx.textBaseline = 'alphabetic';
        hits.push({ aura: w.n, x: p.x, y: p.y, r: k + 8 * u, x1: p.x, y1: p.y, x2: p.x, y2: p.y });
      }
      // the listener in the middle (owner, 2026-12-01: it follows the Source): the ship's arrow, or the AURA's diamond with its name.
      // Listening through an AURA, the ship is drawn where she is, if she is on the map.
      const shipArrow = (x, y, a) => { ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = '#5CD1D4'; ctx.beginPath(); ctx.moveTo(0, -9 * u); ctx.lineTo(6 * u, 7 * u); ctx.lineTo(0, 3 * u); ctx.lineTo(-6 * u, 7 * u); ctx.closePath(); ctx.fill(); ctx.restore(); };
      if (src.id === 'ship') shipArrow(cx, cy, 0);
      else {
        ctx.save(); ctx.translate(cx, cy); ctx.strokeStyle = '#FFE066'; ctx.fillStyle = 'rgba(255, 224, 102,.25)'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(0, -9 * u); ctx.lineTo(8 * u, 0); ctx.lineTo(0, 9 * u); ctx.lineTo(-8 * u, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#FFE066'; ctx.font = `bold ${11 * u}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText(String(src.name || '').toUpperCase(), 0, 12 * u); ctx.restore();
        const t = toward(src, sim.s);
        if (t.nm <= range) { const p = at(t.brg, t.nm); shipArrow(p.x, p.y, ((sim.s.heading - src.heading) * Math.PI) / 180); ctx.fillStyle = '#5CD1D4'; ctx.font = `${11 * u}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText('AQUA NOVA', p.x, p.y + 11 * u); }
        ctx.textBaseline = 'alphabetic';
      }
      ctx.fillStyle = '#87DCFF'; ctx.font = `${12 * u}px system-ui`; ctx.textAlign = 'left'; ctx.fillText('TRACK UP', 8, 16 * u); ctx.fillText(`RANGE ${range} NM`, 8, 30 * u);
    }
    // a tap: on a symbol, or near a bearing line
    canvas.addEventListener('click', (ev) => {
      const r = canvas.getBoundingClientRect(), x = ((ev.clientX - r.left) * W) / r.width, y = ((ev.clientY - r.top) * H) / r.height;
      let best = null, bd = 1e9;
      for (const h of hits) {
        const dI = Math.hypot(x - h.x, y - h.y); if (dI <= h.r && dI < bd) { best = h; bd = dI; }
        const dx = h.x2 - h.x1, dy = h.y2 - h.y1, L = Math.hypot(dx, dy) || 1, t = ((x - h.x1) * dx + (y - h.y1) * dy) / (L * L), dl = Math.hypot(x - (h.x1 + dx * t), y - (h.y1 + dy * t));
        if (t > 0 && t <= 1.02 && dl < 16 && dl + 8 < bd) { best = h; bd = dl + 8; }
      }
      const st = snr();
      if (best && best.aura) { setSource(best.aura); sim.touch(); return; }   // an AURA's diamond: listen through that AURA (as a tap on it picks it on the AURA page)
      const E = G && ear(G.src), focused = E && E.sonar && E.beam != null;
      if (!best && focused) { sim.setBeam(((Math.atan2(x - G.cx, G.cy - y) + G.hd) * 180) / Math.PI, E); return; }   // a focused beam: a tap on empty water aims it there
      if (best) pick(best.id); else if (st.sel) select(st.sel);   // a tap on a contact opens it, a second tap closes it
    });

    function update() {
      const src = source(), st = snr(), cons = sonarContacts(src.id), sel = selected(), sw = st.sweep;
      draw(src, cons);
      set(head, `${{ off: 'SONAR OFF', passive: 'PASSIVE SONAR', active: 'ACTIVE SONAR' }[sonarMode(ear(src.id))]} · ${src.name}${src.ok ? '' : ' · NO LINK'}`);
      const live = cons.filter((c) => !c.lost).length;
      set(stat, sw ? `MAP PULSE ${((Math.min(360, sw.az) / 360) * MAP_SWEEP_NM).toFixed(1)} NM` : st.scan ? `SCANNING… ${Math.max(0, Math.ceil(st.scan.until - sim.s.clock))} s` : `${live} CONTACT${live === 1 ? '' : 'S'}${cons.length > live ? ` · ${cons.length - live} FADED` : ''}`);
      stat.className = 'snr-stat' + (sw || st.scan ? ' act' : '');
      if (logMode && !sel) {
        list.hidden = true; info.hidden = true; logBox.hidden = false;
        const L = trackLog(), sig = L.map((r) => r.d + r.last + r.brg + r.name).join('|') + Math.floor(sim.s.clock / 30);
        if (logBox._sig !== sig) { logBox._sig = sig;
          logBox.replaceChildren(...(L.length ? L.map((r) => { const live = sim.s.clock - r.last < 5, hist = (r.hist || []).slice(-4).map(([, b]) => pad3(b)).join(' › ');
            return el('div', { class: 'snr-logrow' + (live ? '' : ' old') }, el('b', { text: `${r.d}  ${r.name}` }),
              el('small', { text: `${live ? 'HEARD NOW' : 'LAST ' + clockText(r.last).replace(/^Day \d+ /, '')} · FIRST ${clockText(r.first).replace(/^Day \d+ /, '')} · BRG ${pad3(r.brg)}° · ${r.fix ? 'RANGE FIXED' : r.tma ? 'TMA ' + r.tma + '%' : 'BEARING ONLY'}` }),
              hist ? el('small', { text: `BEARINGS ${hist}` }) : null); }) : [el('div', { class: 'snr-empty', text: 'NO TRACKS YET' })]));
        }
        return;
      }
      logBox.hidden = true;
      list.hidden = !!sel; info.hidden = !sel;
      if (sel) {
        const tag = (sel.lost ? 'SIGNAL LOST' : sel.scanned ? 'SCANNED' : '');
        set(iName, `${sel.desig ? sel.desig + ' · ' : ''}${sel.name}`); iName.style.color = sel.hostile ? '#C98E68' : '';
        set(iType, [sel.type, sel.side === 'Unknown' ? '' : sel.side.split(' · ')[0], tag].filter(Boolean).join(' · '));
        set(iVals.brg, pad3(sel.bearing) + '°'); set(iVals.rng, sel.range == null ? 'NO FIX' : sel.pos && sel.pos.tma ? `~${sel.range.toFixed(1)} nm · TMA ${Math.round(sel.pos.tma * 100)}%` : sel.range.toFixed(1) + ' nm'); set(iVals.dep, sel.depth); set(iVals.spd, sel.speed);
        set(iVals.crs, sel.course == null ? '—' : pad3(sel.course) + '°'); set(iVals.age, ageText(sel.age));
        set(iNotes, [...sel.notes, sel.inv.length ? `${sel.inv.join(', ')} investigating` : sel.remote ? `Heard by ${sel.byName}` : ''].filter(Boolean).join('\n'));
        return;
      }
      const keep = new Set();
      for (const c of cons) {
        const r = rowFor(c); keep.add(c.id);
        const key = c.icon.type + c.icon.aff + (c.pos ? 'f' : 'u') + (c.lost ? 'l' : '');
        if (r.key !== key) { r.key = key; r.ic.innerHTML = contactSvg(c.pos ? c.icon.type : 'unknown', c.pos ? c.icon.aff : 'unknown', 34); }
        set(r.nm, `${c.desig ? c.desig + ' · ' : ''}${c.pos ? c.name : 'Unknown contact'}`); set(r.sub, `BRG ${pad3(c.bearing)}°${c.lost ? ' · LOST' : c.remote ? ' · ' + c.byName : c.inv.length ? ' · AURA' : ''}`); set(r.rg, c.range != null ? (c.pos && c.pos.tma ? '~' : '') + c.range.toFixed(1) + ' nm' : ageText(c.age));
        r.b.classList.toggle('lost', c.lost); r.b.style.setProperty('--col', frameColour(c.icon.aff));
      }
      for (const [id, r] of rows) if (!keep.has(id)) { r.b.remove(); rows.delete(id); }
      const want = cons.map((c) => rows.get(c.id).b);
      if (want.some((b, i) => list.children[i] !== b)) list.replaceChildren(...want);
      if (!cons.length) { if (!list._empty) { list._empty = el('div', { class: 'snr-empty', text: 'NO CONTACTS' }); } if (list.firstChild !== list._empty) list.replaceChildren(list._empty); }
    }
    const out = { m, update };
    copies.push(out); return out;
  }

  // ---- controls (owner, 2026-11-29). Centre pad: Mode, Beam, Listen, Map, Source. Mode and Map open a row of their own.
  // Right pad: for the picked contact, Scan, Probe and Clear. A focused beam is aimed by tapping its bearing on the scope (owner, 2026-11-29). ----
  const MODES = { off: 'Off', passive: 'Passive', active: 'Active' };
  const modeB = bbtn('Passive', () => { row = row === 'mode' ? null : 'mode'; side(); });
  const offB = bbtn('Off', () => setMode('off')), pasB = bbtn('Passive', () => setMode('passive')), actB = bbtn('Active', () => setMode('active'));
  const setMode = (m) => { snrAct.setMode(m); row = null; side(); };
  const beamB = bbtn('Beam: all', () => { snrAct.beam(); side(); });
  const listenB = bbtn('Listen', () => { snrAct.listen(); side(); });
  const mapB = bbtn('Map', () => { row = row === 'map' ? null : 'map'; side(); });
  const mapOnB = bbtn('Mapping', () => { snrAct.mapping(); side(); });
  const sweepB = bbtn('Active map sweep', () => { if (sweeping()) stopSweep(); else if (!startMapSweep()) return; side(); });
  const srcB = bbtn('Source', () => { row = row === 'src' ? null : 'src'; side(); });
  const backB = () => bbtn('Back', () => { row = null; side(); }, 'back');
  const siteB = bbtn('Passive scan', () => { snrAct.siteScan(); side(); });
  const survB = bbtn('Active survey', () => { snrAct.survey(); side(); });
  // for the picked contact (owner, 2026-12-01: the old Scan / Probe / Clear did not say what they did): ID SCAN takes a 10-second close
  // listen for a fix and identity (within 6 nm, further for a known signature); SEND AURA sends one to close on it and stay with it;
  // DESELECT drops the pick
  const scanB = bbtn('ID scan', () => { snrAct.scan(); side(); }); scanB.classList.add('tog'); mapOnB.classList.add('tog');
  const clearB = bbtn('Deselect', () => { snrAct.deselect(); side(); });
  const invB = bbtn('Send AURA', () => { snrAct.invest(); side(); });
  // each centre button names its setting above its value, as on the AURA page (owner, 2026-11-30): MODE Passive, BEAM All round, ...
  for (const [b, k] of [[modeB, 'MODE'], [beamB, 'BEAM'], [listenB, 'PASSIVE SWEEP'], [mapB, 'MAPPING'], [srcB, 'SOURCE']]) { b.dataset.k = k; b.classList.add('kv'); }
  const r1 = el('div', { class: 'rowN' }, modeB, beamB, listenB, mapB, srcB);
  const rMode = el('div', { class: 'rowN' }, offB, pasB, actB, backB());
  const rMap = el('div', { class: 'rowN' }, mapOnB, sweepB, siteB, survB, backB());
  const srcList = el('div', { class: 'snr-srcs' });
  const c = el('div', { class: 'bc' }, r1, rMode, rMap, srcList);
  let row = null, srcSig = '';
  function side() {
    const st = snr(), sel = selected(), srcs = sources(), s = sim.s, E = ear(), m = sonarMode(E), focused = E.sonar && E.beam != null, ship = source().id === 'ship';
    set(rangeTxt, view.range + ' NM');
    modeB.textContent = MODES[m] || 'Off'; modeB.classList.toggle('on', row === 'mode'); modeB.classList.toggle('warn', m === 'active');
    for (const [b, k] of [[offB, 'off'], [pasB, 'passive'], [actB, 'active']]) b.classList.toggle('on', m === k);
    beamB.disabled = !E.sonar; beamB.textContent = E.beam == null ? '360°' : `${pad3(E.beam)}°`; beamB.classList.toggle('on', focused);
    listenB.disabled = !E.sonar || E.sonarActive; listenB.classList.toggle('on', !!E.listen); listenB.textContent = E.listen ? 'Sweeping' : 'Off';
    mapB.classList.toggle('on', row === 'map' || !!st.sweep); mapB.textContent = st.sweep ? 'Sweeping' : s.mapping === false || !s.sonar ? 'Off' : 'On';
    mapOnB.textContent = 'Mapping'; mapOnB.classList.toggle('on', s.mapping !== false && s.sonar); mapOnB.disabled = !s.sonar || !ship;   // the mapping sonar is the ship's
    sweepB.classList.toggle('on', !!st.sweep); sweepB.textContent = st.sweep ? 'Stop sweep' : 'Active map sweep'; sweepB.disabled = (!source().ok || (source().id === 'ship' && !s.sonar)) && !st.sweep;
    srcB.classList.toggle('on', row === 'src'); srcB.textContent = st.src && st.src !== 'ship' ? ((srcs.find((x) => x.id === st.src) || {}).name || 'Ship') : 'Ship';
    r1.hidden = !!row; rMode.hidden = row !== 'mode'; rMap.hidden = row !== 'map'; srcList.hidden = row !== 'src';
    siteB.hidden = !atSite();
    const sv = surveying(); survB.hidden = !sv && !surveySite(); survB.classList.toggle('on', !!sv); survB.textContent = sv ? `Surveying ${Math.max(1, Math.ceil((sv.end - sim.s.clock) / 60))} min` : 'Active survey';
    clearB.disabled = !sel;
    scanB.disabled = !canScan(); scanB.textContent = 'ID scan'; scanB.classList.toggle('on', !!st.scan);
    invB.disabled = !canInvestigate(); invB.classList.toggle('on', !!(sel && sel.inv.length)); invB.textContent = sel && sel.inv.length ? 'Recall AURA' : 'Send AURA';   // an AURA is on it: the button brings it back to formation
    const sig = row + '|' + st.src + '|' + srcs.map((x) => x.id + x.name + x.ok).join();
    if (row === 'src' && sig !== srcSig) {
      srcSig = sig; const bs = srcs.map((x) => { const b = bbtn(x.ok ? x.name : x.name + ' · NO LINK', () => { setSource(x.id); row = null; side(); }, x.id === st.src ? 'on' : ''); b.disabled = !x.ok; return b; });
      srcList.replaceChildren(el('div', { class: 'rowN' }, ...bs.slice(0, 5)));   // the ship and up to four AURAs: one row
    }
  }
  const rng = [bbtn('−', () => zoom(1), 'sym'), el('div', { class: 'rngbox' }, el('small', { text: 'RANGE' }), rangeTxt), bbtn('+', () => zoom(-1), 'sym')];   // the Sensors station's range buttons (the bridge uses its yellow desk keys)
  return { make, c, v: [scanB, invB, clearB], rng, expand: null, side, zoom };
}

/** The Sensors station's main page: the SNR display with its controls and range buttons under it, in station buttons. */
export function mountSnr(body) {
  const bbtn = (text, onclick, cls = '') => el('button', { class: `bbtn ${cls}`, text, onclick });
  const v = createSnrView({ bbtn }), page = v.make(false);
  const screen = el('div', { style: 'position:relative;flex:1;min-height:330px' }, page.m);
  const ctl = el('div', { class: 'bc', style: 'position:relative;inset:auto;flex:none;height:120px' }, ...v.c.children);
  // the map's + and - in its corner, as on the AURA page (owner, 2026-12-01); the contact buttons under it
  const z = mapZoom((d) => v.zoom(d)); page.m.querySelector('.snr-map').append(z.box);
  const range = el('div', { class: 'rowN', style: 'flex:none;height:64px' }, ...v.v);
  body.append(screen, el('div', { class: 'msc', style: 'flex:none;display:flex;flex-direction:column;gap:6px' }, ctl, range));
  return { update() { page.update(); v.side(); set(z.label, `${snrRange()} nm`); }, el: [screen, ctl, range] };
}
