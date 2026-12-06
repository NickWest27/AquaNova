// ESM page of the Sensors station (owner, 2026-12-05): laid out like the SONAR page. A track-up scope on the left, the emitters in a list on the right,
// ESM controls in the same big buttons under it. No instructions here: how it works is in the Captain's Manual (Sensors, ESM).
// An emitter is anything transmitting on HF, VHF or UHF. ESM gives a bearing and a signal level, never a range, so the scope puts a strong
// signal near the centre and a weak one near the rim. The beam turns like the sonar listen sweep, one band at a time (commsModel.js); an emitter
// lights up as the beam passes its bearing and fades until the next pass.
import { el } from './util.js';
import { sim, clockText } from './sim.js';
import { cm, ESM_BANDS, ESM_DPS, bandOpen, tune, esmSetOn, esmToggleBand, esmBeam, esmCycleS } from './commsModel.js';
import { sfx } from './audio.js';

const pad3 = (v) => String(Math.round(v) % 360).padStart(3, '0');
const KIND = { ship: 'SHIP', sub: 'SUBMARINE', base: 'SHORE STATION', org: 'ORGANISATION', aircraft: 'AIRCRAFT', other: 'EMITTER' };
const COL = { ship: '#FFE066', sub: '#FFE066', base: '#87DCFF', org: '#87DCFF', aircraft: '#3DDC84', other: '#87DCFF' };
const BAND_COL = { HF: '#FFB838', VHF: '#5CD1D4', UHF: '#3DDC84' };   // the beam takes the colour of the band it is on
const st = { sel: null };   // kept while the station is closed and opened again
const fq = (r) => `${r.band} ${r.mhz.toFixed(3)} MHz`;
const shown = () => cm.esm.list;

export function mountEsm(host) {
  host.style.cssText = 'display:flex;flex-direction:column;flex:1;min-height:0;gap:6px';
  const bbtn = (text, onclick, cls = '') => el('button', { class: `bbtn ${cls}`, text, onclick });
  // ----- the display: scope and list
  const m = el('div', { class: 'bd bd-snr' }), wrap = el('div', { class: 'snr-map' }), canvas = el('canvas'); wrap.append(canvas); const ctx = canvas.getContext('2d');
  const side = el('div', { class: 'snr-side' }), head = el('div', { class: 'snr-head' }), stat = el('div', { class: 'snr-stat' }), list = el('div', { class: 'snr-list' }), info = el('div', { class: 'snr-info' });
  side.append(head, el('div', { class: 'snr-statrow' }, stat), list, info); m.append(wrap, side);
  const screen = el('div', { style: 'position:relative;flex:1;min-height:330px' }, m);
  let G = null;
  const rr = (r, R) => R * (0.12 + 0.88 * Math.max(0, Math.min(1, (46 - r.dB) / 40)));   // signal level to radius
  function draw() {
    const r0 = canvas.parentNode.getBoundingClientRect(), lw = wrap.offsetWidth, lh = wrap.offsetHeight; if (!lw || !lh) return;
    const sc = r0.width / lw, dpr = Math.min(window.devicePixelRatio || 1, 2), cw = Math.round(lw * sc * dpr), ch = Math.round(lh * sc * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; canvas.style.width = lw + 'px'; canvas.style.height = lh + 'px'; }
    ctx.setTransform(canvas.width / lw, 0, 0, canvas.height / lh, 0, 0);
    const u = Math.max(0.8, Math.min(lw, lh) / 440), cx = lw / 2, cy = lh / 2, R = Math.min(lw, lh) / 2 - 22 * u, hd = (sim.s.heading * Math.PI) / 180;
    G = { cx, cy, R, hd };
    ctx.clearRect(0, 0, lw, lh); ctx.fillStyle = '#0B0F1A'; ctx.fillRect(0, 0, lw, lh);
    ctx.font = `${12 * u}px system-ui`; ctx.textAlign = 'left'; ctx.fillStyle = '#87DCFF'; const bm = esmBeam(); ctx.fillText('TRACK UP', 8 * u, 16 * u); ctx.fillText(bm ? `BEAM ${bm.band}` : 'BEAM OFF', 8 * u, 31 * u);
    for (let i = 1; i <= 4; i++) { ctx.strokeStyle = i === 4 ? 'rgba(92, 209, 212,.7)' : 'rgba(92, 209, 212,.28)'; ctx.lineWidth = i === 4 ? 2 : 1; ctx.beginPath(); ctx.arc(cx, cy, (R * i) / 4, 0, 6.2832); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(92, 209, 212,.7)'; ctx.fillStyle = '#87DCFF'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let b = 0; b < 360; b += 10) {
      const a = (b * Math.PI) / 180 - hd, major = b % 30 === 0, r1 = R + (major ? -9 : -5) * u; ctx.lineWidth = major ? 1.6 : 1; ctx.beginPath();
      ctx.moveTo(cx + Math.sin(a) * r1, cy - Math.cos(a) * r1); ctx.lineTo(cx + Math.sin(a) * R, cy - Math.cos(a) * R); ctx.stroke();
      if (major) ctx.fillText(b === 0 ? 'N' : pad3(b), cx + Math.sin(a) * (R + 13 * u), cy - Math.cos(a) * (R + 13 * u));
    }
    if (bm) {   // the beam: a bright line with a fading wedge behind it, in the colour of the band it is on
      const a = (bm.az * Math.PI) / 180 - hd - Math.PI / 2, bc = BAND_COL[bm.band] || '#87DCFF', trail = (35 * Math.PI) / 180, g = ctx.createConicGradient ? ctx.createConicGradient(a - trail, cx, cy) : null;
      if (g) { g.addColorStop(0, 'rgba(11, 15, 26,0)'); g.addColorStop(trail / 6.2832, bc + '55'); g.addColorStop(trail / 6.2832 + 0.0001, 'rgba(11, 15, 26,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.2832); ctx.fill(); }
      ctx.strokeStyle = bc; ctx.lineWidth = 2.5 * u; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); ctx.stroke();
    }
    const cyc = esmCycleS();
    for (const r of shown()) {   // each emitter: a mark at its signal radius, a thin bearing line; both fade until the beam comes round again
      const a = (r.brg * Math.PI) / 180 - hd, k = rr(r, R), x = cx + Math.sin(a) * k, y = cy - Math.cos(a) * k, on = st.sel === r.id, col = r.distress ? '#E04358' : COL[r.kind] || '#87DCFF';
      const fade = on ? 1 : Math.max(0.25, 1 - (sim.s.clock - r.seen) / (cyc * 1.2));
      ctx.globalAlpha = fade; ctx.strokeStyle = on ? col : 'rgba(135, 220, 255,.35)'; ctx.lineWidth = (on ? 2.4 : 1) * u; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.sin(a) * R, cy - Math.cos(a) * R); ctx.stroke();
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, (on ? 8 : 6) * u, 0, 6.2832); ctx.fill();
      if (on || r.name) { ctx.textAlign = 'left'; ctx.fillStyle = '#FFFDF5'; ctx.font = `${12 * u}px system-ui`; ctx.fillText(`${r.name || 'Unidentified'}  ${r.dB} dB`, x + 11 * u, y + 4 * u); }
      ctx.globalAlpha = 1;   // only the named and the picked, so a crowd stays readable
    }
    ctx.fillStyle = '#87DCFF'; ctx.beginPath(); ctx.moveTo(cx, cy - 9 * u); ctx.lineTo(cx + 6 * u, cy + 7 * u); ctx.lineTo(cx, cy + 3 * u); ctx.lineTo(cx - 6 * u, cy + 7 * u); ctx.closePath(); ctx.fill();   // own ship, heading up
    ctx.textBaseline = 'alphabetic';
  }
  wrap.addEventListener('click', (e) => {   // tap an emitter's mark or bearing line to pick it
    if (!G) return; const b = wrap.getBoundingClientRect(), k = wrap.offsetWidth / b.width, px = (e.clientX - b.left) * k - G.cx, py = (e.clientY - b.top) * k - G.cy;
    let best = null, bd = 28;
    for (const r of shown()) { const a = (r.brg * Math.PI) / 180 - G.hd, kk = rr(r, G.R), d = Math.hypot(px - Math.sin(a) * kk, py + Math.cos(a) * kk); if (d < bd) { bd = d; best = r; } }
    st.sel = best ? (st.sel === best.id ? null : best.id) : null; update();
  });
  // ----- the controls (the same big buttons as the SONAR page)
  const sweepB = bbtn('Sweep', () => { esmSetOn(!cm.esm.on); sfx('radioSquelch', 0.3); update(); });
  const bandB = Object.fromEntries(ESM_BANDS.map((b) => [b, bbtn(b, () => { esmToggleBand(b); st.sel = null; update(); })]));
  sweepB.dataset.k = 'ESM SWEEP'; sweepB.classList.add('kv');
  for (const b of ESM_BANDS) { bandB[b].classList.add('tog'); bandB[b].dataset.band = b; }
  const r1 = el('div', { class: 'rowN' }, sweepB, ...ESM_BANDS.map((b) => bandB[b]));
  const ctl = el('div', { class: 'bc', style: 'position:relative;inset:auto;flex:none;height:120px' }, r1);
  const tuneB = bbtn('Tune radio', () => { const r = (cm.esm.list || []).find((x) => x.id === st.sel); if (r) { tune(r.band, r.mhz); sfx('radioSquelch', 0.4); update(); } });
  const clearB = bbtn('Deselect', () => { st.sel = null; update(); });
  const range = el('div', { class: 'rowN', style: 'flex:none;height:64px' }, tuneB, clearB);
  host.append(screen, el('div', { class: 'msc', style: 'flex:none;display:flex;flex-direction:column;gap:6px' }, ctl, range));
  // ----- the list and the detail box
  function update() {
    const closed = ESM_BANDS.filter((b) => !bandOpen(b)), rows = shown(), sel = rows.find((r) => r.id === st.sel) || null, e = cm.esm, bm = esmBeam();
    if (st.sel && !sel) st.sel = null;
    head.textContent = `ESM · AQUA NOVA${closed.length === ESM_BANDS.length ? ' · NO ANTENNA' : ''}`;
    stat.textContent = `${rows.length} EMITTER${rows.length === 1 ? '' : 'S'} · ${!e.on ? 'SWEEP OFF' : bm ? `${bm.band} ${pad3(bm.az)}°` : 'NOTHING TO HEAR'}`;
    sweepB.textContent = e.on ? 'On' : 'Off'; sweepB.classList.toggle('on', e.on);
    for (const b of ESM_BANDS) { const k = bandB[b]; k.classList.toggle('on', !!e.bands[b] && bandOpen(b)); k.classList.toggle('warn', !bandOpen(b)); k.disabled = !bandOpen(b); k.textContent = bandOpen(b) ? b : `${b} · NO ANTENNA`; }
    tuneB.disabled = !sel; clearB.disabled = !sel;
    list.hidden = !!sel; info.hidden = !sel;
    if (sel) {
      info.replaceChildren(el('b', { class: 'in-name', text: sel.name || 'Unidentified emitter' }), el('div', { class: 'in-type', text: `${KIND[sel.kind] || 'EMITTER'}${sel.distress ? ' · DISTRESS' : ''}` }),
        el('div', { class: 'in-rows' }, ...[['BAND', sel.band], ['FREQ', `${sel.mhz.toFixed(3)} MHz`], ['BRG', pad3(sel.brg) + '° ±' + sel.err + '°'], ['SIGNAL', sel.dB + ' dB'], ['RNG', '—'], ['AGE', Math.max(0, Math.round(sim.s.clock - sel.seen)) + ' s']]
          .map(([k, v]) => el('div', { class: 'in-r' }, el('small', { text: k }), el('b', { text: v })))));
    } else {
      list.replaceChildren(...(rows.length ? rows.map((r) => {
        const ic = el('span', { class: 'sr-ic' }, el('i', { style: `width:18px;height:18px;border-radius:50%;background:${r.distress ? '#E04358' : COL[r.kind] || '#87DCFF'};display:block` }));
        const b = el('button', { class: 'snr-row', onclick: () => { st.sel = r.id; update(); } }, ic, el('span', { class: 'sr-t' }, el('b', { text: r.name || 'Unidentified emitter' }), el('small', { text: `${fq(r)}  ·  BRG ${pad3(r.brg)}°` })), el('span', { class: 'sr-rg', text: `${r.dB} dB` }));
        b.style.setProperty('--col', r.distress ? '#E04358' : COL[r.kind] || '#87DCFF'); return b;
      }) : [el('div', { class: 'snr-empty', text: e.on ? 'NO EMITTERS YET' : 'SWEEP OFF' })]));
    }
    draw();
  }
  let raf = 0; const spin = () => { raf = requestAnimationFrame(spin); if (cm.esm.on && wrap.offsetWidth && !host.hidden && host.offsetParent) draw(); };   // the beam turns smoothly between sim steps
  raf = requestAnimationFrame(spin);
  update();
  return { update() { if (sim.s) update(); }, destroy() { cancelAnimationFrame(raf); } };
}
