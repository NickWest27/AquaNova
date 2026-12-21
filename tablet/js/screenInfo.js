// What the screen really is (B-099, owner's iPad): the numbers the browser gives for the painted area, the safe-area insets and the viewport units, for the layout (app.js fit())
// and for PED > Settings > Developer > Screen (read-only, with Copy). On the iPad in the Home Screen app, window.innerHeight and the fixed body were both about 32 CSS px shorter than the real screen.
import { dlog } from '../../utils/log.js';

let probes = null;
function ensure() {
  if (probes || !document.body) return probes;
  const mk = (css) => { const d = document.createElement('div'); d.style.cssText = `position:fixed;left:0;top:0;width:1px;visibility:hidden;pointer-events:none;height:${css};`; document.body.append(d); return d; };
  const safe = document.createElement('div'); safe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'; document.body.append(safe);
  probes = { vh: mk('100vh'), svh: mk('100svh'), lvh: mk('100lvh'), dvh: mk('100dvh'), full: mk('100%'), safe };
  return probes;
}
const px = (v) => Math.round(v * 10) / 10;
export const isStandalone = () => { try { return navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches; } catch (e) { return false; } };

/** Every number, as measured now. A viewport unit the browser does not know reads 0. */
export function measure() {
  const p = ensure(), vv = window.visualViewport, cs = p ? getComputedStyle(p.safe) : null, b = document.body, d = document.documentElement;
  const h = (k) => (p ? p[k].getBoundingClientRect().height : 0);
  return {
    innerW: window.innerWidth, innerH: window.innerHeight, bodyW: b.clientWidth, bodyH: b.clientHeight, docW: d.clientWidth, docH: d.clientHeight,
    vvW: vv ? px(vv.width) : null, vvH: vv ? px(vv.height) : null, vvTop: vv ? px(vv.offsetTop) : null, vvScale: vv ? vv.scale : null,
    scrW: screen.width, scrH: screen.height, availH: screen.availHeight, dpr: window.devicePixelRatio || 1, standalone: isStandalone(),
    ...(window.__safeOverride || { T: cs ? parseFloat(cs.paddingTop) || 0 : 0, R: cs ? parseFloat(cs.paddingRight) || 0 : 0, B: cs ? parseFloat(cs.paddingBottom) || 0 : 0, L: cs ? parseFloat(cs.paddingLeft) || 0 : 0 }),   // window.__safeOverride: tests only
    vh: h('vh'), svh: h('svh'), lvh: h('lvh'), dvh: h('dvh'), fixed100: h('full'),
  };
}

/** The size of the area the game paints in: the largest of the window, 100vh and 100lvh; in the Home Screen app also the screen itself in this orientation (when it is within 120 px of
 *  what the browser reports, so a desktop window never grows to the monitor). */
export function fullSize() {
  const m = measure();
  let w = Math.max(m.innerW, m.docW), h = Math.max(m.innerH, m.vh, m.lvh);
  if (m.standalone) {
    const land = m.innerW > m.innerH, sameShape = land === (m.scrW > m.scrH), sw = sameShape ? m.scrW : m.scrH, sh = sameShape ? m.scrH : m.scrW;
    if (sh >= h && sh <= h + 120) h = sh;
    if (sw >= w && sw <= w + 120) w = sw;
  }
  return { w, h };
}

const r = (e) => { const x = e && e.getBoundingClientRect(); return x ? `${px(x.left)}, ${px(x.top)}  ${px(x.width)} x ${px(x.height)}` : 'none'; };
/** The text for the Developer card. */
export function report() {
  const m = measure(), f = fullSize(), wrap = document.getElementById('scene-wrap'), bez = document.getElementById('bezel');
  const lines = [
    `window inner      ${m.innerW} x ${m.innerH}`, `body client      ${m.bodyW} x ${m.bodyH}`, `html client      ${m.docW} x ${m.docH}`,
    `visualViewport   ${m.vvW} x ${m.vvH}  top ${m.vvTop}  scale ${m.vvScale}`, `screen           ${m.scrW} x ${m.scrH}  avail height ${m.availH}`,
    `pixel ratio      ${m.dpr}   standalone ${m.standalone ? 'yes' : 'no'}`, `safe area        top ${m.T}  right ${m.R}  bottom ${m.B}  left ${m.L}`,
    `100vh ${m.vh}   100svh ${m.svh}   100lvh ${m.lvh}   100dvh ${m.dvh}   fixed 100% ${m.fixed100}`,
    `painted area     ${f.w} x ${f.h}`, `picture (wrap)   ${r(wrap)}`, `bezel            ${r(bez)}`,
  ];
  return lines.join('\n');
}
export const logReport = () => { const t = report(); dlog('screen', '\n' + t); return t; };
