// The keys along the bottom of a pixel page (owner, 2026-12-08): two rows of five, every key the same size (64 x 21 art px).
// A row with fewer keys gets placeholders (dark, no label, no tap) so the keys stay where they are.
// Top row: actions (the things you do). Bottom row: the view or the display (what you look at).
// A key: { l: label, v: value line or null, fn: tap action, hold: { down, up } instead of fn for a press-and-hold key, on: lit (bool or fn), off: dark, unusable (bool or fn), warn: amber when lit, stop: red }
import { W } from './pxcanvas.js';

export const KEY_W = 64, KEY_H = 21, KEY_GAP = 22, KEY_N = 5;
const K = { panel: '#12161F', key: '#1D2B53', keyHi: '#263B59', white: '#D8E6F2', dim: '#4A6582', lbl: '#87DCFF', ink: '#071324',
  ok: '#5CD1D4', yel: '#FFE066', amber: '#FFB838', stop: '#5C1622', stopHi: '#8A1F31' };
const flag = (f) => (typeof f === 'function' ? !!f() : !!f);

/** a solid arrow, 11 px across, pointing up, down, left or right, centred on (cx, cy) */
function arrowGlyph(scr, cx, cy, dir, c) {
  for (let i = 0; i < 6; i++) {   // the head: rows of 1, 3, 5, 7, 9, 11 px
    const n = 1 + 2 * i, a = i - 5;
    if (dir === 'up') scr.rect(cx - i, cy + a - 1, n, 1, c); else if (dir === 'down') scr.rect(cx - i, cy - a + 1, n, 1, c);
    else if (dir === 'left') scr.rect(cx + a - 1, cy - i, 1, n, c); else scr.rect(cx - a + 1, cy - i, 1, n, c);
  }
  if (dir === 'up') scr.rect(cx - 1, cy + 1, 3, 5, c); else if (dir === 'down') scr.rect(cx - 1, cy - 5, 3, 5, c); else if (dir === 'left') scr.rect(cx + 1, cy - 1, 5, 3, c); else scr.rect(cx - 5, cy - 1, 5, 3, c);
}
/** draw the banks: rows = [top, bottom], each an array of up to five keys; y0 = the top row's y */
export function keyBank(scr, rows, y0) {
  rows.forEach((row, r) => {
    const y = y0 + r * KEY_GAP;
    for (let i = 0; i < KEY_N; i++) {
      const x = i * KEY_W, w = i === KEY_N - 1 ? W - x : KEY_W - 1, k = row[i];
      if (!k) { scr.rect(x, y, w, KEY_H, K.panel); continue; }   // a placeholder
      const dark = flag(k.off) || flag(k.unusable), on = !dark && flag(k.on);
      const fill = dark ? K.panel : on ? (k.warn ? K.amber : K.ok) : k.stop ? K.stop : K.key;
      const top = dark ? K.panel : on ? K.yel : k.stop ? K.stopHi : K.keyHi;
      const tc = dark ? K.dim : on ? K.ink : k.stop ? K.amber : K.white, lc = dark ? K.dim : on ? K.ink : K.lbl;
      scr.rect(x, y, w, KEY_H, fill); scr.rect(x, y, w, 1, top);
      if (k.arrow) arrowGlyph(scr, x + (w >> 1), y + (KEY_H >> 1), k.arrow, tc);   // an arrow key (PAN): a drawn arrow, not a word
      else if (k.v == null) scr.text(k.l, x + (w >> 1), y + 7, tc, 'center');
      else { scr.text(k.l, x + (w >> 1), y + 3, lc, 'center'); scr.text(scr.fit(k.v, w - 2), x + (w >> 1), y + 12, tc, 'center'); }
      if (!dark) { const id = 'key.' + (k.id || k.l.replace(/ /g, '')); if (k.hold) scr.holdHit(x, y, w, KEY_H, k.hold, id); else scr.hit(x, y, w, KEY_H, k.fn, false, id); }
    }
  });
}
