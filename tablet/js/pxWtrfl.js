// The WTRFL page of the Sensors station: the sonar waterfall (owner, 2026-12-10, from his concept art "Forward sonar sweep"), a 320 x 240 pixel screen.
//   Header "FORWARD PASSIVE" (AFT PASSIVE for the aft hemisphere). Most of the page is the WATERFALL in a bold chamfered box: bearing across, -90 to +90 from the bow
//   (or the stern), time down (now at the top, 5, 30 or 60 minutes back), brightness = how strong the sound was. Right of it a thinner chamfered box, the AUDIO PROFILE
//   of the picked bearing: frequency across, time down, the tonals as lines. Bottom left the Aqua Nova from above with a FWD / AFT toggle (the comms ACCEPT style). Below the
//   waterfall, in the centre, the sound information of what is heard on the picked bearing (blank when nothing is). A tap on the waterfall picks a bearing (it snaps to a track near it).
//   Keys (one row): 5 MIN, 30 MIN, 60 MIN, CLEAR.
// Data: btr.js (btrRows: energy per 2 degree bin of true bearing, a row every 5 game seconds; btrTracks in sonar.js; lofarRow and tonalsHeard for the audio profile), sound.js for the sound text.
import { sim } from './sim.js';
import { source, btrRows, btrTracks, lofarRows, tonalsHeard, BTR, snr, select } from './sonar.js';
import { traffic, ownNoise } from './traffic.js';
import { specOf, descOf } from './sound.js';
import { keyBank } from './pxKeys.js';
import { cbox } from './pxTac.js';
import { drawAquaNova } from './craftIcons.js';

BTR.rows = 720;   // an hour of rows at one every 5 s (the display's longest span); set here so the record is kept whether or not this page is open

const C = { bg: '#0B0F1A', panel: '#12161F', line: '#2F8EC9', lbl: '#87DCFF', txt: '#A6BCCF', white: '#D8E6F2', dim: '#4A6582', amber: '#FFB838', yel: '#FFE066',
  teal: '#5CD1D4', ink: '#071324', mark: '#E8B894', key: '#1D2B53', ring: '#1C7082' };
const RAMP = ['#0B0F1A', '#071324', '#0C213D', '#113259', '#174575', '#1E5B91', '#2673AD', '#2F8EC9', '#3DA8E3', '#59C3F7', '#87DCFF', '#D8E6F2', '#FFEC27', '#FFA300'];   // quiet dark blue to loud amber
const colOf = (e) => RAMP[Math.max(0, Math.min(RAMP.length - 1, Math.floor(e * RAMP.length)))];
const pad3 = (n) => String(((Math.round(n) % 360) + 360) % 360).padStart(3, '0');
const wrap360 = (d) => ((d % 360) + 360) % 360;

export const WF = { x: 4, y: 37, w: 214, h: 116 }, AP = { x: 222, y: 37, w: 94, h: 116 }, SIDE = { x: 4, y: 157, w: 74, h: 37 }, TXT = { x: 84, y: 158, w: 232 };
const SPANS = [300, 1800, 3600];
export const ui = { side: 'fwd', span: 300, brg: null, cid: null, seen: null };   // brg: the picked bearing (true); cid: the track number's contact it snapped to
const prof = { rows: [], times: [] };   // the picked bearing's spectrum history (btr.js lofarRows)

export const wtrAct = {
  tapped() {},   // the lesson listens for a tap on a contact's line (commission.js, B-116)
  side(s) { ui.side = s; ui.brg = null; ui.cid = null; sim.touch(); },
  span(sec) { ui.span = sec; sim.touch(); },
  clear() { ui.brg = null; ui.cid = null; if (snr().sel) select(snr().sel); ui.seen = null; sim.touch(); },
};

/** How loud the Aqua Nova is (owner backlog T-07, traffic.js ownNoise: 0.15 at rest, 0.65 at 14 kt, up to 2 in super cruise): a small bar, right edge at x. Hostiles hear her in proportion. */
export function noiseMeter(scr, x, y) {
  const lv = ownNoise().level, w = 44, f = Math.max(1, Math.round((Math.min(2, lv) / 2) * (w - 2))), col = lv < 0.4 ? C.teal : lv < 1 ? C.amber : '#E04358';
  scr.text('NOISE', x - w - 4, y, C.dim, 'right'); scr.box(x - w + 1, y, w, 7, C.dim); scr.rect(x - w + 2, y + 1, f, 5, col);
}

/** a chamfered frame, bold (3 px): the concept art's boxes */
const bold = (scr, x, y, w, h, cut) => cbox(scr, x, y, w, h, cut, 3, C.line, C.bg);

/** The Aqua Nova from above, as on the owner's blueprint (the traced outline, craftIcons.js), bow to the right, framed by the two hemispheres: AFT round the stern, FWD round the bow (owner, B-026).
 *  The picked hemisphere's frame is lit in the comms ACCEPT style (beige label, bright edge); a tap on either frame picks it. */
function shipPicture(scr, x, y, w, h) {
  const cw = (w >> 1) - 1, lh = 10, bh = h - lh;   // a cell: the body above, its label strip under
  const cells = [['aft', 'AFT', x, [0, 0, 0, 7]], ['fwd', 'FWD', x + cw + 2, [0, 7, 0, 0]]];
  for (const [side, label, cx, cut] of cells) {
    const on = ui.side === side;
    cbox(scr, cx, y, cw, h, cut, 1, on ? C.mark : C.amber, on ? '#12303F' : C.panel);
    scr.rect(cx + 1, y + bh, cw - 2, lh - 1, on ? C.mark : '#1D2330');
    scr.text(label, cx + (cw >> 1), y + bh + 1, on ? C.ink : C.amber, 'center');
    scr.hit(cx, y, cw, h, () => wtrAct.side(side), false, 'wtr.' + side);
  }
  drawAquaNova(scr.g, x + (w >> 1), y + (bh >> 1) + 1, 50, 90);   // the whole ship across both frames, nose to the right
  scr.rect(x + (w >> 1), y + 2, 1, bh - 3, '#3DA8E3');   // the line where the hemispheres meet (amidships)
}

/** what the sound on a bearing says about the contact, from its sound spec (sound.json) and the lines picked out: SLOW TURNING, HEAVY SCREW WITH WINCH */
export function soundText(listener, brg) {
  const heard = tonalsHeard(listener, brg, 10); if (!heard.length) return [];
  const vid = heard[0].vid, a = traffic.active.find((x) => x.v.id === vid); if (!a) return [];
  const v = a.v, sp = specOf(v), kt = a.v.dyn ? v.kt * 1.2 : v.kt, shaft = heard.find((t) => t.kind === 'shaft' && t.vid === vid);
  const turn = kt < 5 ? 'SLOW' : kt < 12 ? 'STEADY' : 'FAST', cav = sp && kt >= sp.cav_kt;
  const heavy = (v.size || 2) >= 3 || (sp && sp.rpm_ref < 110), winch = sp && sp.mach.some(([hz]) => hz <= 12);
  const d = descOf(v) ? String(descOf(v)).toUpperCase() : '', l1 = `${turn} TURNING, ${heavy ? 'HEAVY' : 'LIGHT'} ${sp && sp.screws > 1 ? 'TWIN SCREW' : 'SCREW'}${winch && !/WINCH/.test(d) ? ' WITH WINCH' : ''}${cav ? ', CAVITATING' : ''}`;   // the screw from the spec, then the machinery in tracking's words (sound.json desc)
  const bits = [sp ? `${sp.blades} BLADES` : null, shaft ? `SHAFT ${shaft.hz.toFixed(1)} HZ` : null, shaft && shaft.kt != null ? `EST ${Math.round(shaft.kt)} KT` : null].filter(Boolean);
  return [l1, d, bits.join('  ')].filter(Boolean);
}

export function drawWtrfl(scr, { keys = true } = {}) {
  const s = sim.s, now = s.clock, src = source(), id = src.id, hd = src.heading == null ? s.heading : src.heading;
  // the shared selection (owner B-101): a contact picked anywhere is picked here too, on the side of the ship it is on, and the picked bearing follows it
  const sel = snr().sel, held = sel ? btrTracks(id).find((t) => t.id === sel) : null, at = held && held.samples[held.samples.length - 1];
  if (sel !== ui.seen && (!sel || at)) { ui.seen = sel; prof.key = ''; if (sel) { ui.cid = sel; ui.side = Math.abs(((at[1] - hd + 540) % 360) - 180) > 90 ? 'aft' : 'fwd'; } else if (ui.cid) { ui.cid = null; ui.brg = null; } }
  if (ui.cid && ui.cid === sel && at) ui.brg = at[1];
  const centre = wrap360(hd + (ui.side === 'aft' ? 180 : 0));
  scr.rect(0, 17, 320, 223, C.bg);
  // ---- header ----
  scr.text(ui.side === 'fwd' ? 'FORWARD PASSIVE' : 'AFT PASSIVE', 6, 19, C.lbl, 'left', 2);
  scr.rect(6, 35, 184, 1, C.yel);
  scr.text(`SPAN ${ui.span / 60} MIN`, 314, 19, C.teal, 'right'); if (id === 'ship') noiseMeter(scr, 314, 28); else scr.text(String(src.name || '').toUpperCase().slice(0, 10), 314, 28, C.dim, 'right');
  // ---- the waterfall: boxes, bearing scale, the picture ----
  bold(scr, WF.x, WF.y, WF.w, WF.h, [0, 10, 0, 0]);
  const PX = WF.x + 5, PY = WF.y + 12, PW = WF.w - 10, PH = WF.h - 17;   // the plot inside the frame; the top strip carries the bearing numbers
  const brgOfX = (x) => wrap360(centre + ((x - PX) / PW) * 180 - 90), xOfRel = (r) => PX + ((r + 90) / 180) * PW;
  const step = Math.max(1, Math.round(ui.span / BTR.dt / PH)), data = btrRows(id, Math.ceil(ui.span / (BTR.dt * step)) + 2, step), out = new Float32Array(PW * PH).fill(-1);   // long spans: coarser rows (the strongest energy per bin), so an hour is cheap
  for (let i = 0; i < data.rows.length; i++) {
    const age = now - data.times[i]; if (age < 0 || age > ui.span) continue;
    const rowCentre = wrap360((data.hdgs[i] == null ? hd : data.hdgs[i]) + (ui.side === 'aft' ? 180 : 0));   // each row is drawn relative to the heading it was taken on: a turn shifts the track
    const j = Math.min(PH - 1, Math.floor((age / ui.span) * PH)), row = data.rows[i], o = j * PW;
    for (let x = 0; x < PW; x++) { const bn = Math.floor(wrap360(rowCentre + ((x + 0.5) / PW) * 180 - 90) / (360 / BTR.bins)) % BTR.bins, v = row[bn]; if (v > out[o + x]) out[o + x] = v; }
  }
  for (let j = 1; j < PH; j++) { const o = j * PW; let any = false; for (let x = 0; x < PW; x++) if (out[o + x] >= 0) { any = true; break; } if (!any && out[o - PW] >= 0 && j * (ui.span / PH) <= (data.times.length ? now - data.times[0] : 0)) out.copyWithin(o, o - PW, o); }   // rows between two samples repeat the one above
  scr.rect(PX, PY, PW, PH, '#071324');
  for (let j = 0; j < PH; j++) {
    const o = j * PW; let x = 0;
    while (x < PW) { const v = out[o + x]; if (v < 0) { x++; continue; } const col = colOf(v); let e = x + 1; while (e < PW && out[o + e] >= 0 && colOf(out[o + e]) === col) e++; scr.rect(PX + x, PY + j, e - x, 1, col); x = e; }
  }
  // bearing numbers in the top strip (relative to the bow or stern), a tick for every 30 degrees; time ticks down the left edge
  for (let r = -90; r <= 90; r += 15) { const x = Math.round(xOfRel(r)); scr.rect(x, PY - (r % 45 ? 2 : 3), 1, r % 45 ? 2 : 3, C.lbl); if (r % 45 === 0) scr.text(r === 0 ? '0' : (r > 0 ? '+' : '-') + Math.abs(r), Math.max(PX + 9, Math.min(PX + PW - 9, x)), WF.y + 3, r === 0 ? C.yel : C.lbl, 'center'); }
  for (let k = 1; k < 4; k++) scr.rect(PX, PY + Math.round((PH * k) / 4), 3, 1, C.lbl);
  // the tracks the sonar holds: a tag at the head of each line where it is now
  const tr = btrTracks(id), tags = [];
  for (const t of tr) {
    const last = t.samples[t.samples.length - 1]; if (!last || now - last[0] > 30) continue;
    const rel = ((last[1] - centre + 540) % 360) - 180; if (Math.abs(rel) > 90) continue;
    tags.push({ t, x: xOfRel(rel), brg: last[1] });
  }
  for (const g of tags) { const x = Math.round(g.x), label = g.t.desig || g.t.letter || '?', tx = Math.max(PX + 6, Math.min(PX + PW - 6, x)), on = g.t.id === sel; scr.rect(x, PY, 1, 4, C.yel);
    if (on) { const w = scr.textW(label) + 6; scr.rect(tx - (w >> 1), PY + 3, w, 11, C.yel); } scr.text(label, tx, PY + 5, on ? C.ink : C.yel, 'center'); }   // the selected contact: its number on a yellow tab
  // the picked bearing: a vertical line, and the tap that picks it
  const pr = ui.brg == null ? null : ((ui.brg - centre + 540) % 360) - 180;
  if (pr != null && Math.abs(pr) <= 90) { const x = Math.round(xOfRel(pr)); scr.rect(x, PY, 1, PH, C.amber); scr.rect(x - 2, PY, 5, 2, C.amber); }
  scr.hit(PX, PY, PW, PH, (tx) => {
    let b = brgOfX(tx), near = null, nd = (10 / PW) * 180;   // a finger: 10 art pixels either side of the track
    for (const g of tags) { const d = Math.abs(((g.brg - b + 540) % 360) - 180); if (d < nd) { nd = d; near = g; } }   // a tap near a track picks the track
    ui.brg = near ? near.brg : b; ui.cid = near ? near.t.id : null; prof.key = ''; if (near) { if (snr().sel !== near.t.id) select(near.t.id); ui.seen = near.t.id; wtrAct.tapped(near.t.id); } sim.touch();
  }, false, 'wtr.plot');
  // ---- the audio profile of the picked bearing: frequency across, time down ----
  bold(scr, AP.x, AP.y, AP.w, AP.h, [10, 0, 0, 0]);
  const QX = AP.x + 4, QY = AP.y + 12, QW = AP.w - 8, QH = AP.h - 17;
  scr.text('TONALS', AP.x + 6, AP.y + 3, C.lbl); scr.text(ui.brg == null ? '---' : pad3(ui.brg), AP.x + AP.w - 5, AP.y + 3, C.yel, 'right');
  scr.rect(QX, QY, QW, QH, '#071324');
  if (ui.brg != null) {
    const lf = lofarRows(id, ui.brg, Math.ceil(ui.span / BTR.dt) + 2, 10, now);   // tracking keeps the beam's spectrum while it is asked for (from the first ask)
    prof.rows = lf.rows; prof.times = lf.times;
    const outp = new Float32Array(QW * QH).fill(-1);
    for (let i = 0; i < prof.rows.length; i++) { const age = now - prof.times[i], j = Math.min(QH - 1, Math.floor((age / ui.span) * QH)), row = prof.rows[i]; for (let x = 0; x < QW; x++) { const v = row[Math.floor((x / QW) * row.length)]; if (v > outp[j * QW + x]) outp[j * QW + x] = v; } }
    for (let j = 1; j < QH; j++) { let any = false; for (let x = 0; x < QW; x++) if (outp[j * QW + x] >= 0) { any = true; break; } if (!any && outp[(j - 1) * QW] >= 0) outp.copyWithin(j * QW, (j - 1) * QW, j * QW); }
    for (let j = 0; j < QH; j++) for (let x = 0; x < QW; x++) { const v = outp[j * QW + x]; if (v >= 0) scr.rect(QX + x, QY + j, 1, 1, colOf(v)); }
    scr.text('0', QX + 1, AP.y + AP.h - 12, C.dim); scr.text('500HZ', QX + QW - 1, AP.y + AP.h - 12, C.dim, 'right');
  } else scr.text('TAP A BEARING', AP.x + (AP.w >> 1), AP.y + (AP.h >> 1), C.dim, 'center');
  // ---- the Aqua Nova and the toggle ----
  shipPicture(scr, SIDE.x, SIDE.y, SIDE.w, SIDE.h);
  // ---- the sound information, below the waterfall in the centre (blank when nothing is heard on the bearing) ----
  if (ui.brg != null) soundText(id, ui.brg).forEach((l, i) => scr.text(scr.fit(l, TXT.w), TXT.x, TXT.y + 2 + i * 10, i === 0 ? C.white : i === 1 ? C.lbl : C.txt));
  if (keys) keyBank(scr, [[
    { l: '5 MIN', fn: () => wtrAct.span(SPANS[0]), on: () => ui.span === SPANS[0] }, { l: '30 MIN', fn: () => wtrAct.span(SPANS[1]), on: () => ui.span === SPANS[1] },
    { l: '60 MIN', fn: () => wtrAct.span(SPANS[2]), on: () => ui.span === SPANS[2] }, { l: 'CLEAR', fn: wtrAct.clear, off: () => ui.brg == null }], []], 196);
}
