// The TAC page (owner, 2026-12-03): the tactical display.
//   Left: a chamfered box with bold blue edges. The Aqua Nova sits in the middle with lines fore, aft, port and starboard and range rings round her (heading up).
//   Right: the contacts, nearest first. A tap on one (list or plot) opens its card: what it is, bearing, range, and the cells. Pick a cell, then SEND.
//   Under the card the cell table: CELL, STATUS, ROUNDS (as the concept art's torpedo page).
//   Contacts are the ship's own sonar contacts (sonar.js contactsFor).
import { sim, toward } from './sim.js';
import { traffic } from './traffic.js';
import { el } from './util.js';
import { mapZoom } from './mapZoom.js';
import { crewStatus } from './crewRescue.js';
import { contactsFor, desigOf, depthText } from './sonar.js';
import { drawContact, contactSvg, frameColour } from './contactIcons.js';
import { CELLS, KINDS, def, cellState, cellLabel, stockOf, cycleLeft, pickCell, whyNot, whyTrack, restockQuote, send, roundsAway, decoysOut, spentMarks, destructRound, disabledMarks, roundInfo, SEEKER_NM } from './defense.js';
import { tell, say } from './notify.js';
import { incomingNow, ordnanceMarks } from './arms.js';
import { openQuote, quoteItems } from './quote.js';
import { enemyDock } from './reputation.js';

const RANGES = [1, 2, 4, 8, 16, 32];
const view = { range: 8, sel: null };
const set = (node, v) => { if (node._v !== v) { node._v = v; node.textContent = v; } };
const pad3 = (v) => String(Math.round(((v % 360) + 360) % 360)).padStart(3, '0');
const zoom = (d) => { const i = Math.max(0, Math.min(RANGES.length - 1, RANGES.indexOf(view.range) + d)); view.range = RANGES[i]; sim.touch(); };
const nameOf = (c) => `${c.desig ? c.desig + ' · ' : ''}${c.pos ? c.name : 'Unknown contact'}`;
const list = () => contactsFor('ship').filter((c) => !c.lost);
const current = () => (view.sel ? list().find((c) => c.id === view.sel) || null : null);
/** Fire the picked cell at the picked contact (the card's SEND key and the desk's). */
export function sendNow() {
  const d = def(), c = current(); if (!d.cell) { tell('sensors', 'Pick a cell first, Captain.', 'error'); return false; }
  const spec = CELLS.find((t) => t.id === d.cell), r = send(d.cell, spec.kind === 'decoy' ? null : c);
  if (!r.ok) tell('sensors', `${cellLabel(spec)}: ${r.why.toLowerCase()}.`, 'error'); return r.ok;
}
const canSend = () => { const d = def(); if (!d.cell) return false; const spec = CELLS.find((t) => t.id === d.cell); return !whyNot(d.cell) && (spec.kind === 'decoy' || !whyTrack(current(), spec.kind)); };

export function createTacView({ bbtn }) {
  function make(compact) {
    const m = el('div', { class: 'bd bd-tac' + (compact ? ' compact' : '') });
    const frame = el('div', { class: 'tac-frame' }), plot = el('div', { class: 'tac-plot' }), canvas = el('canvas'); plot.append(canvas); frame.append(plot);
    const side = el('div', { class: 'tac-side' }), head = el('div', { class: 'tac-head', text: 'TACTICAL' }), stat = el('div', { class: 'tac-stat' });
    const rows = new Map(), listBox = el('div', { class: 'tac-list' }), card = el('div', { class: 'tac-card' }), listFrame = el('div', { class: 'tac-lframe' }), top = el('div', { class: 'tac-top' });
    listFrame.append(el('div', { class: 'tac-linner' }, listBox, card));
    const cellBox = el('div', { class: 'tac-cells' }), away = el('div', { class: 'tac-away' });
    const restockB = el('button', { class: 'tt-restock', text: 'PORT QUOTE', onclick: () => { openQuote({ kind: 'ship' }); } });   // alongside a friendly pier: the quote opens again (quote.js)
    top.append(head, stat, away); side.append(top, listFrame, restockB);   /* the frame joins the map's frame (owner, 2026-12-03) */   /* the cell table is gone (owner, 2026-12-03): the cells are picked on the contact card */ m.append(frame, side);
    const ctx = canvas.getContext('2d'); const hits = []; let W = 0, H = 0;
    const cellRows = new Map();
    // ---- the card: the picked contact and the SEND key ----
    const cName = el('b', { class: 'tc-name' }), cType = el('div', { class: 'tc-type' }), cVals = {}, cGrid = el('div', { class: 'tc-grid' });
    for (const [k, l] of [['brg', 'BRG'], ['rng', 'RNG'], ['spd', 'SPEED'], ['crs', 'CRS']]) { cVals[k] = el('b'); cGrid.append(el('div', { class: 'tc-r' }, el('small', { text: l }), cVals[k])); }
    const cTma = el('div', { class: 'tc-tma' });   /* TMA solution accuracy (owner, 2026-12-03) */
    const cTubes = el('div', { class: 'rk-box' }, el('div', { class: 'rk-h', text: 'ROUNDS' })), sendB = { disabled: true };   /* the rounds box: a row per cell with status, rounds left and a guarded send switch */
    const closeB = el('button', { class: 'tc-close', text: 'BACK TO LIST', onclick: () => { view.sel = null; sim.touch(); update(); } });
    card.append(cName, cType, cGrid, cTma, cTubes);
    /* Rounds box (owner, 2026-12-03): tap a row to pick a cell; ONE guarded send switch under it: first tap lifts the cover, second sends. */
    const MAXR = { ctr: 6, lrc: 4, decoy: 6 }, rk = new Map(), ROWS = CELLS.filter((t) => t.kind !== 'decoy');
    const sw = { armed: false, key: '', tm: 0, hold: 0, cover: el('span', { class: 'rk-cover' }), fill: el('span', { class: 'rk-fill' }), txt: el('span', { class: 'rk-key', text: 'SEND' }) };
    const disarm = () => { sw.armed = false; clearTimeout(sw.tm); stopHold(); };
    const SEND_HOLD_MS = 3000;   /* owner (2026-12-05): with the cover lifted, press and hold 3 seconds to send */
    const stopHold = () => { clearTimeout(sw.hold); sw.hold = 0; if (sw.btn) sw.btn.classList.remove('holding'); };
    const startHold = (e) => {
      if (!sw.armed || sw.btn.disabled || sw.hold) return;
      e.preventDefault(); clearTimeout(sw.tm); sw.btn.classList.add('holding');   /* the fill runs across the button while the press is held */
      sw.hold = setTimeout(() => { sw.hold = 0; disarm(); sendNow(); update(); }, SEND_HOLD_MS);
    };
    const endHold = () => {
      if (!sw.hold) return;   /* a release before the 3 seconds cancels; the cover stays up for a few more seconds */
      stopHold(); if (sw.armed) sw.tm = setTimeout(() => { disarm(); update(); }, 6000); update();
    };
    for (const t of ROWS) {
      const r = { lab: el('b', { class: 'rk-l', text: cellLabel(t) }), st: el('span', { class: 'rk-st' }), pips: el('span', { class: 'rk-pips' }) };
      for (let i = 0; i < MAXR[t.kind]; i++) r.pips.append(el('i', { class: 'rk-pip ' + t.kind }));
      r.row = el('button', { class: 'rk-row', 'data-cell': t.id, onclick: () => { pickCell(t.id); disarm(); update(); } }, r.lab, r.st, r.pips); rk.set(t.id, r); cTubes.append(r.row);
    }
    sw.btn = el('button', { class: 'rk-sw', 'aria-label': 'Guarded send switch', onclick: () => {
      if (sw.btn.disabled || sw.armed) return;   /* armed: the send is the press-and-hold below, not a tap */
      sw.armed = true; sw.key = def().cell + '|' + view.sel; clearTimeout(sw.tm); sw.tm = setTimeout(() => { disarm(); update(); }, 6000); update();   /* a tap: the guard cover lifts */
    } }, sw.fill, sw.cover, sw.txt);
    sw.btn.addEventListener('pointerdown', startHold);
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) sw.btn.addEventListener(ev, endHold);
    const wrap = el('div', { class: 'rk-wrap' }); cTubes.replaceWith(wrap); wrap.append(cTubes, sw.btn);   /* the big round send switch sits right of the cell box */
    card.addEventListener('click', (e) => { if (e.target.closest('.rk-wrap')) return; disarm(); view.sel = null; sim.touch(); update(); });   /* a tap outside the cell box drops the contact and goes back to the list (owner, 2026-12-03) */
    // ---- the cell table ----
    cellBox.append(el('div', { class: 'tt-h' }, el('span', { text: 'CELL' }), el('span', { text: 'STATUS' }), el('span', { text: 'ROUNDS' })));
    for (const t of CELLS) { const r = { cell: el('span', { text: cellLabel(t) }), st: el('span'), rd: el('span') }; r.row = el('button', { class: 'tt-r', onclick: () => { pickCell(t.id); update(); } }, r.cell, r.st, r.rd); cellRows.set(t.id, r); cellBox.append(r.row); }

    function draw(cons) {
      const r = canvas.parentNode.getBoundingClientRect(), lw = plot.offsetWidth, lh = plot.offsetHeight; if (!lw || !lh) return;
      const sc = r.width / lw, dpr = Math.min(window.devicePixelRatio || 1, 2), cw = Math.round(lw * sc * dpr), ch = Math.round(lh * sc * dpr);
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; canvas.style.width = lw + 'px'; canvas.style.height = lh + 'px'; }
      ctx.setTransform(canvas.width / lw, 0, 0, canvas.height / lh, 0, 0); W = lw; H = lh;
      const u = Math.max(0.8, Math.min(lw, lh) / 440), cx = lw / 2, cy = lh / 2, R = Math.min(lw, lh) / 2 - 18 * u, hd = (sim.s.heading * Math.PI) / 180, range = view.range;
      const at = (brg, nm) => { const a = (brg * Math.PI) / 180 - hd, k = (nm / range) * R; return { x: cx + Math.sin(a) * k, y: cy - Math.cos(a) * k }; };
      ctx.clearRect(0, 0, lw, lh); ctx.fillStyle = '#0B0F1A'; ctx.fillRect(0, 0, lw, lh);
      ctx.strokeStyle = '#1E5B91'; ctx.lineWidth = 1; ctx.font = `${12 * u}px system-ui`; ctx.fillStyle = '#829BB3'; ctx.textAlign = 'left';
      for (let i = 1; i <= 4; i++) { ctx.beginPath(); ctx.arc(cx, cy, (R * i) / 4, 0, 6.2832); ctx.stroke(); ctx.fillText(`${+((range * i) / 4).toFixed(2)}`, cx + 4 * u, cy - (R * i) / 4 - 3 * u); }
      ctx.strokeStyle = '#2F8EC9'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy); ctx.stroke();   // fore, aft, port, starboard
      ctx.fillStyle = '#D8E6F2'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `700 ${12 * u}px system-ui`;
      ctx.fillText('FWD', cx, cy - R - 9 * u); ctx.fillText('AFT', cx, cy + R + 9 * u); ctx.fillText('P', cx - R - 9 * u, cy); ctx.fillText('S', cx + R + 9 * u, cy); ctx.textBaseline = 'alphabetic';
      hits.length = 0;
      for (const c of cons) {
        if (!c.pos || c.range == null) {   // heard by bearing only: a line out to the outer ring, with an unknown mark at its end
          const e = at(c.bearing, range), picked = view.sel === c.id;
          ctx.strokeStyle = picked ? '#FFE066' : 'rgba(216,230,242,.45)'; ctx.lineWidth = picked ? 2.4 : 1.2; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(e.x, e.y); ctx.stroke();
          ctx.save(); ctx.translate(e.x, e.y); drawContact(ctx, 'unknown', 'unknown', 10 * u); ctx.restore();
          ctx.font = `${12 * u}px system-ui`; ctx.fillStyle = '#FFFDF5'; ctx.textAlign = 'center'; ctx.fillText(`${c.desig || ''}`, e.x, e.y + (e.y < cy ? 22 * u : -14 * u));
          hits.push({ id: c.id, x: e.x, y: e.y, r: 20 * u, x1: cx, y1: cy, x2: e.x, y2: e.y }); continue;
        }
        const inside = c.range <= range, p = inside ? at(c.bearing, c.range) : at(c.bearing, range), picked = view.sel === c.id, rad = 11 * u;
        ctx.save(); ctx.translate(p.x, p.y); ctx.globalAlpha = inside ? 1 : 0.6;
        if (picked) { ctx.strokeStyle = '#FFE066'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(0, 0, rad + 7 * u, 0, 6.2832); ctx.stroke(); }
        drawContact(ctx, c.icon.type, c.icon.aff, rad); ctx.restore();
        ctx.font = `${12 * u}px system-ui`; ctx.fillStyle = '#FFFDF5'; ctx.textBaseline = 'middle'; const left = p.x > cx + R * 0.45; ctx.textAlign = left ? 'right' : 'left';
        ctx.fillText(`${c.desig || ''} ${c.range.toFixed(1)}`, p.x + (left ? -rad - 5 * u : rad + 5 * u), p.y); ctx.textBaseline = 'alphabetic';
        hits.push({ id: c.id, x: p.x, y: p.y, r: rad + 10 * u });
      }
      const mark = (lat, lon, fn) => { const t = toward(sim.s, { lat, lon }); if (t.nm > range) return; const p = at(t.brg, t.nm); ctx.save(); ctx.translate(p.x, p.y); fn(); ctx.restore(); };
      const xs = (k, col, w) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(-k, -k); ctx.lineTo(k, k); ctx.moveTo(k, -k); ctx.lineTo(-k, k); ctx.stroke(); };
      for (const m of disabledMarks().filter((x) => x.kind !== 'aircraft')) mark(m.lat, m.lon, () => { ctx.fillStyle = '#0B0F1A'; ctx.beginPath(); ctx.arc(0, 0, 13 * u, 0, 6.2832); ctx.fill(); ctx.strokeStyle = '#FF004D'; ctx.lineWidth = 2.4; ctx.stroke(); xs(7 * u, '#FF004D', 4 * u); });   // out of action: a red circle and a bold red X
      const letter = (ch, col) => { ctx.fillStyle = col; ctx.font = `700 ${17 * u}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(ch, 0, 1 * u); ctx.textBaseline = 'alphabetic'; };   // a round is a T and a decoy a D: yellow is ours, red comes at us, orange is not known
      for (const x of decoysOut()) mark(x.lat, x.lon, () => { ctx.strokeStyle = '#FFEC27'; ctx.lineWidth = 1.4 * u; ctx.setLineDash([3 * u, 3 * u]); ctx.beginPath(); ctx.arc(0, 0, (11 + 6 * ((sim.s.clock * 2) % 1)) * u, 0, 6.2832); ctx.stroke(); ctx.setLineDash([]); ctx.translate(15 * u, -15 * u); ctx.fillStyle = '#0B0F1A'; ctx.beginPath(); ctx.arc(0, 0, 9 * u, 0, 6.2832); ctx.fill(); ctx.strokeStyle = '#FFEC27'; ctx.lineWidth = 1.8 * u; ctx.stroke(); letter('D', '#FFEC27'); });   /* the D sits in its own ring beside the ship's mark, which sits on the decoy (the pulsing ring is the decoy's reach, and no longer runs over the letter) */
      for (const r of spentMarks()) mark(r.lat, r.lon, () => xs(6 * u, '#829BB3', 2.6 * u));   // a spent round: a grey X where it sank
      for (const r of ordnanceMarks()) mark(r.dyn.lat, r.dyn.lon, () => xs(6 * u, r.rcol === 'hostile' ? '#FF004D' : '#FFA300', 2.2 * u));   // a spent round of another ship: an X where it ended
      for (const r of roundsAway()) {   // our rounds: a yellow T in a circle, a line back to where it started, and a little beam ahead showing where it is looking (owner, 2026-12-03)
        if (r.from) { const t0 = toward(sim.s, r.from), p0 = at(t0.brg, t0.nm), t1 = toward(sim.s, r), p1 = at(t1.brg, t1.nm); ctx.save(); ctx.strokeStyle = 'rgba(255,236,39,.55)'; ctx.lineWidth = 1.2 * u; ctx.setLineDash([4 * u, 3 * u]); ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke(); ctx.restore(); }
        mark(r.lat, r.lon, () => {
          const a = (r.hdg * Math.PI) / 180 - hd, L = Math.max(26 * u, (SEEKER_NM / range) * R), w = 0.35;   // the beam: the seeker's cone, at least a readable size
          ctx.fillStyle = 'rgba(255,236,39,.28)'; ctx.strokeStyle = '#FFEC27'; ctx.lineWidth = 1 * u; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 11 * u + L, a - Math.PI / 2 - w, a - Math.PI / 2 + w); ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#0B0F1A'; ctx.beginPath(); ctx.arc(0, 0, 11 * u, 0, 6.2832); ctx.fill(); ctx.strokeStyle = '#FFEC27'; ctx.lineWidth = 1.8 * u; ctx.stroke(); letter('T', '#FFEC27');
        });
      }
      ctx.save(); ctx.translate(cx, cy); ctx.fillStyle = '#5CD1D4'; ctx.beginPath(); ctx.moveTo(0, -10 * u); ctx.lineTo(7 * u, 8 * u); ctx.lineTo(0, 4 * u); ctx.lineTo(-7 * u, 8 * u); ctx.closePath(); ctx.fill(); ctx.restore();
      ctx.fillStyle = '#829BB3'; ctx.textAlign = 'left'; ctx.font = `${12 * u}px system-ui`; ctx.fillText('HEADING UP', 0.16 * lw, 0.14 * lh); ctx.fillText(`RANGE ${range} NM`, 0.16 * lw, 0.14 * lh + 14 * u);
    }
    canvas.addEventListener('click', (ev) => {
      const r = canvas.getBoundingClientRect(), x = ((ev.clientX - r.left) * W) / r.width, y = ((ev.clientY - r.top) * H) / r.height; let best = null, bd = 1e9;
      for (const h of hits) {
        const d = Math.hypot(x - h.x, y - h.y); if (d <= h.r && d < bd) { best = h; bd = d; }
        if (h.x2 != null) { const dx = h.x2 - h.x1, dy = h.y2 - h.y1, L = Math.hypot(dx, dy) || 1, t = ((x - h.x1) * dx + (y - h.y1) * dy) / (L * L), dl = Math.hypot(x - (h.x1 + dx * t), y - (h.y1 + dy * t)); if (t > 0 && t <= 1.02 && dl < 16 && dl + 8 < bd) { best = h; bd = dl + 8; } }
      }
      view.sel = best ? (view.sel === best.id ? null : best.id) : view.sel; sim.touch(); update();
    });
    const rowFor = (c) => { let r = rows.get(c.id); if (!r) { const ic = el('span', { class: 'sr-ic' }), nm = el('b'), sub = el('small'), rg = el('span', { class: 'sr-rg' }); r = { b: el('button', { class: 'snr-row', onclick: () => { view.sel = c.id; sim.touch(); update(); } }, ic, el('span', { class: 'sr-t' }, nm, sub), rg), ic, nm, sub, rg, key: '' }; rows.set(c.id, r); } return r; };

    function update() {
      const cons = list(), sel = current(), d = def(); if (view.sel && !sel) view.sel = null;
      draw(cons);
      set(stat, `${cons.length} CONTACT${cons.length === 1 ? '' : 'S'}`);
      const ra = roundsAway(), dx = decoysOut(), inc = incomingNow(); away.hidden = !ra.length && !dx.length && !inc.length;
      set(away, (ra.length ? 'ROUNDS AWAY  ' + ra.map((r) => { const i = roundInfo(r); return `${r.cell} ${Math.floor(i.left / 60)}:${String(i.left % 60).padStart(2, '0')} · ${Math.round(i.pk * 100)}%`; }).join('   ') : '') + (dx.length ? `${ra.length ? '   ' : ''}DECOY ${dx.map((x) => Math.ceil(x.left) + ' S').join(' ')}` : '') + (inc.length ? `${ra.length || dx.length ? '   ' : ''}INCOMING ${inc.length}` : ''));
      listBox.hidden = !!sel; card.hidden = !sel;
      if (sel) {
        set(cName, nameOf(sel)); cName.style.color = sel.hostile ? '#FF004D' : '';
        set(cType, [sel.type, sel.side === 'Unknown' ? '' : String(sel.side).split(' · ')[0], depthText(sel)].filter(Boolean).join(' · '));
        set(cVals.brg, pad3(sel.bearing) + '°'); set(cVals.rng, sel.range == null ? 'NO FIX' : sel.range.toFixed(1) + ' nm'); set(cVals.spd, traffic.disabled.has(sel.ref.id) ? 'OUT OF ACTION' : sel.speed); set(cVals.crs, sel.course == null ? '—' : pad3(sel.course) + '°');
      } else {
        const keep = new Set();
        for (const c of cons) {
          const r = rowFor(c); keep.add(c.id); const key = c.icon.type + c.icon.aff + (c.pos ? 'f' : 'u');
          if (r.key !== key) { r.key = key; r.ic.innerHTML = contactSvg(c.pos ? c.icon.type : 'unknown', c.pos ? c.icon.aff : 'unknown', 34); }
          set(r.nm, nameOf(c)); set(r.sub, traffic.disabled.has(c.ref.id) ? 'OUT OF ACTION' : `BRG ${pad3(c.bearing)}°`); set(r.rg, c.range != null ? c.range.toFixed(1) + ' nm' : '—'); r.b.style.setProperty('--col', frameColour(c.icon.aff));
        }
        for (const [id, r] of rows) if (!keep.has(id)) { r.b.remove(); rows.delete(id); }
        const want = cons.map((c) => rows.get(c.id).b); if (want.some((b, i) => listBox.children[i] !== b)) listBox.replaceChildren(...want);
        if (!cons.length) { if (!listBox._empty) listBox._empty = el('div', { class: 'snr-empty', text: 'NO CONTACTS' }); if (listBox.firstChild !== listBox._empty) listBox.replaceChildren(listBox._empty); }
      }
      if (sel) {
        for (const t of ROWS) {
          const r = rk.get(t.id), why = whyNot(t.id) || whyTrack(sel, t.kind), n = stockOf(t.kind);
          set(r.st, why ? (why.startsWith('RELOADING') ? 'RELOAD ' + cycleLeft(t.id) + ' S' : why.replace('ALREADY ', '').replace('COUNTER-ROUND ONLY', 'CTR ONLY').replace('OUT OF RANGE', 'RANGE')) : 'READY'); r.st.className = 'rk-st ' + (why ? 'red' : 'green');
          [...r.pips.children].forEach((p, i) => p.classList.toggle('full', i < n)); r.row.classList.toggle('on', d.cell === t.id);
        }
        const ok = canSend(); if (sw.armed && (!ok || sw.key !== d.cell + '|' + view.sel)) disarm();
        sw.btn.disabled = !ok; sw.btn.classList.toggle('open', sw.armed); set(sw.txt, !d.cell ? 'PICK A ROUND' : sw.armed ? 'HOLD 3 S' : 'SEND');
      }
      if (sel) { const cs = crewStatus(sel.ref.id), e = sel.pos && sel.pos.err != null ? sel.pos.err : null; if (cs) set(cTma, cs); else set(cTma, e == null ? 'TMA SOLUTION  NONE' : `TMA SOLUTION  ±${e.toFixed(1)} nm · ${e < 0.3 ? 'GOOD' : e < 1 ? 'FAIR' : 'POOR'}`); }
      for (const t of CELLS) { const r = cellRows.get(t.id), st = cellState(t.id); set(r.st, st.state === 'cycling' ? `RELOAD ${cycleLeft(t.id)} S` : st.state.toUpperCase()); r.st.className = 'tt-' + st.state; set(r.rd, String(stockOf(t.kind))); r.row.classList.toggle('on', d.cell === t.id); }
      { const ok = sim.s.docked && sim.s.at && !enemyDock(sim.s.at) && quoteItems('ship').some((i) => !i.locked); restockB.hidden = !ok; }
    }
    return { m, update };
  }
  const rangeTxt = el('span', { class: 'rng' });
  const rng = [bbtn('−', () => zoom(1), 'sym'), el('div', { class: 'rngbox' }, el('small', { text: 'RANGE' }), rangeTxt), bbtn('+', () => zoom(-1), 'sym')];
  /* Decoys: two normal control keys under the frame, in reach on every Tactical screen (owner, 2026-12-03) */
  const dcyK = CELLS.filter((t) => t.kind === 'decoy').map((t) => ({ t, b: bbtn(cellLabel(t), () => { const r = send(t.id, null); if (!r.ok) tell('sensors', `${cellLabel(t)}: ${r.why.toLowerCase()}.`, 'error'); sim.touch(); }, 'warn') }));
  /* Self-destruct a round (owner, 2026-12-05): two presses, the first asks. It takes the round on the picked contact, else the last one fired. */
  const dsK = bbtn('Destruct round', () => {
    if (!roundsAway().length) return;
    if (!dsK._arm) { dsK._arm = true; clearTimeout(dsK._tm); dsK._tm = setTimeout(() => { dsK._arm = false; sim.touch(); }, 4000); sim.touch(); return; }
    dsK._arm = false; clearTimeout(dsK._tm); const c = current(); destructRound(c ? c.ref.id : null); sim.touch();
  }, 'warn');
  const backK = bbtn('Deselect', () => { view.sel = null; sim.touch(); });
  const c = el('div', { class: 'bc' }, el('div', { class: 'rowN' }, ...rng));
  function side() { set(rangeTxt, view.range + ' NM'); for (const x of dcyK) { const w = whyNot(x.t.id); set(x.b, `${cellLabel(x.t)} · ${stockOf('decoy')}${w ? ' · ' + w : ''}`); x.b.disabled = !!w; } backK.disabled = !view.sel; set(dsK, dsK._arm ? 'CONFIRM' : 'Destruct round'); dsK.disabled = !roundsAway().length; if (dsK.disabled) dsK._arm = false; }
  return { make, c, v: [...dcyK.map((x) => x.b), dsK, backK], rng, expand: null, side, zoom };
}

/** The Main display's TAC page: the display with its range and send keys under it. */
export function mountTac(body) {
  const bbtn = (text, onclick, cls = '') => el('button', { class: `bbtn ${cls}`, text, onclick });
  const v = createTacView({ bbtn }), page = v.make(false);
  const screen = el('div', { style: 'position:relative;flex:1;min-height:330px' }, page.m);
  const z = mapZoom((d) => v.zoom(d)); page.m.querySelector('.tac-plot').append(z.box); z.box.classList.add('tac-zoom');   // the map's + and - in its corner, as on the SNR and AURA pages (owner, 2026-12-03)
  const keys = el('div', { class: 'rowN', style: 'flex:none;height:64px' }, ...v.v);
  body.append(screen, el('div', { class: 'msc', style: 'flex:none;display:flex;flex-direction:column;gap:6px' }, keys));
  return { update() { page.update(); v.side(); set(z.label, `${view.range} nm`); }, el: [screen, keys] };
}
