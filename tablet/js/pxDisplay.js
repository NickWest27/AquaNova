// The bridge's small centre display (owner, 2026-12-14): 296 x 92 CSS px, too small for the 240-row pages. It has its own coarse grid (about 2.2 CSS px an art pixel, roughly 135 x 42 art) and
// a compact layout of the essentials for each page; text cells are 6 x 8 art px (about 13 x 18 CSS px). The main screen (the big one) shows everything.
import { sim, toward, sonarMode } from './sim.js';
import { list } from './tacView.js';
import { drawNav } from './pxNav.js';
import { drawVw } from './pxVw.js';

const C = { bg: '#0B0F1A', lbl: '#87DCFF', val: '#FFE066', ord: '#FFA300', ok: '#5CD1D4', bad: '#FF004D', dim: '#4A6582', txt: '#A6BCCF', white: '#D8E6F2', strip: '#0C213D' };
const pad3 = (n) => String(Math.round(((n % 360) + 360) % 360)).padStart(3, '0');
const eta = (h) => (h == null || !isFinite(h) ? '--:--' : `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h * 60) % 60)).padStart(2, '0')}`);
/** destination bearing, range and ETA when there is one: [bearing, nm, eta] or null */
function dest() {
  const s = sim.s, fixes = s.fixes || [], d = fixes.length ? fixes[fixes.length - 1] : s.wpt || null; if (!d) return null;
  const t = toward(s, d); return [t.brg, t.nm, s.speed > 0.3 ? t.nm / s.speed : null, d];
}
const edge = 6;   // the frame hides a little of the box all round
/** the whole display: tab is the page it shows; nav is pxPage's NAV state */
export function drawDisplay(scr, { tab, nav }) {
  const W = scr.w, H = scr.h, s = sim.s, g = scr.g;
  if (tab === 'nav' && nav) {   // the chart behind, the essentials on a strip along the foot
    drawNav(scr, nav.st, nav.act, { x: 0, y: 0, w: W, h: H }, { keys: false, chrome: false });   // no orientation, range or scale labels: the strip says what matters
    const d = dest(), rows = d ? 2 : 1, h = rows * 9 + 3, y = H - h - edge + 2;
    scr.rect(edge, y, W - 2 * edge, h, C.strip);
    scr.text(`HDG ${pad3(s.heading)} ${s.speed.toFixed(1)}KT ${Math.round(s.depth)}M`, edge + 2, y + 2, C.val);
    if (d) scr.text(scr.fit(`TO ${pad3(d[0])} ${d[1].toFixed(1)}NM ${eta(d[2])}`, W - 2 * edge - 4), edge + 2, y + 11, C.ord);
    return;
  }
  if (tab === 'vw') { drawVw(scr, { x: 0, y: 0, w: W, h: H }); return; }
  const mid = (W >> 1);
  if (tab === 'hlm') {   // speed, depth, heading: label over a big value; the ordered value under it when it differs
    const oSpd = s.throttle * sim.maxKt(), cols = [['SPD', s.speed.toFixed(1), Math.abs(s.speed - oSpd) > 0.3 ? oSpd.toFixed(1) : null], ['DEP', String(Math.round(s.depth)), Math.abs(s.depth - s.targetDepth) > 2 ? String(Math.round(s.targetDepth)) : null], ['HDG', pad3(s.heading), Math.abs(s.targetHeading - s.heading) > 1 ? pad3(s.targetHeading) : null]];
    const cw = Math.floor((W - 2 * edge) / 3);
    cols.forEach(([k, v, o], i) => { const x = edge + i * cw + (cw >> 1); scr.text(k, x, edge, C.lbl, 'center'); scr.text(v, x, edge + 10, C.val, 'center', 2); if (o) scr.text('>' + o, x, edge + 28, C.ord, 'center'); });
    return;
  }
  if (tab === 'tac' || tab === 'snr') {   // the count, and the nearest contact
    const cons = list().filter((c) => tab === 'tac' || (c.rec ? c.rec.hasSonar : c.sonar)), near = cons.filter((c) => c.pos && c.range != null).sort((a, b) => a.range - b.range)[0];
    const head = tab === 'tac' ? 'TACTICAL' : { off: 'SONAR OFF', passive: 'PASSIVE', active: 'ACTIVE' }[sonarMode(s)];
    scr.text(head, edge, 3, tab === 'snr' && sonarMode(s) === 'off' ? C.dim : C.lbl);
    scr.text(String(cons.length), edge + 4, 12, cons.length ? C.val : C.dim, 'left', 2); scr.text(cons.length === 1 ? 'CONTACT' : 'CONTACTS', edge + 4 + 12 * String(cons.length).length + 4, 20, C.txt);
    scr.text(near ? `NEAR ${pad3(near.bearing)} ${near.range.toFixed(1)}NM` : 'NONE IN RANGE', edge, 30, near ? C.white : C.dim);
    return;
  }
  if (tab === 'sys') {   // the verdict and the three that matter
    const bad = (s.hull < 50) || (s.battery < 15) || (s.oxygen < 20);
    scr.text(bad ? 'CHECK SYSTEMS' : 'SYSTEMS NOMINAL', mid, edge, bad ? C.bad : C.ok, 'center');
    [['BATT', Math.round(s.battery) + '%'], ['O2', Math.round(s.oxygen) + '%'], ['HULL', Math.round(s.hull) + '%']].forEach(([k, v], i) => { const x = edge + Math.floor(((W - 2 * edge) / 3) * (i + 0.5)); scr.text(k, x, edge + 12, C.dim, 'center'); scr.text(v, x, edge + 22, C.white, 'center'); });
  }
}
