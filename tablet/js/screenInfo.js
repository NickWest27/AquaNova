// What the screen really is (B-099, owner's iPad): the numbers the browser gives for the painted area, the safe-area insets and the viewport units, for the layout (app.js fit()). On the iPad in the Home Screen app, window.innerHeight and the fixed body were both about 32 CSS px shorter than the real screen.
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

/** The numbers the layout uses, as measured now. A viewport unit the browser does not know reads 0. */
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
