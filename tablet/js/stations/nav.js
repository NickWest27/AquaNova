import { sim, toward } from '../sim.js';
import { createND } from '../nd.js';
import { el, pad } from '../util.js';
import { openPlotDialog } from '../plot.js';
import { openSearchDialog } from '../searchDialog.js';
import { mapZoom } from '../mapZoom.js';

export function mount(body) {
  body.classList.add('nav-st');
  const wrap = el('div', { class: 'nd-wrap' }, el('div', { class: 'nd-hint', text: 'Tap a marker to pick a destination' }));
  const rPos = el('div', { class: 'num' }), rHdg = el('div', { class: 'num' }), rSpd = el('div', { class: 'num' }), rDep = el('div', { class: 'num' });
  const rc = (l, n, w) => el('div', { class: `card ${w || ''}` }, el('div', { class: 'lbl', text: l }), n);
  const rangeTxt = el('div', { class: 'num', text: '2 nm' });
  const plotAny = el('button', { class: 'btn primary', text: 'Plot a course', onclick: () => openPlotDialog({ preselect: sel, onPlotted: renderPick }) });
  const searchBtn = el('button', { class: 'btn', text: 'Search pattern', onclick: () => openSearchDialog({ craft: 'ship' }) });
  const pick = el('div', { class: 'card wpt-card' });
  const side = el('div', { class: 'nav-side' },
    el('div', { class: 'readouts' }, rc('Heading', rHdg), rc('Speed', rSpd), rc('Depth', rDep), rc('Range', rangeTxt)),
    pick, searchBtn);
  body.append(wrap, side);
  let nd, sel = null;

  const renderPick = () => {
    pick.replaceChildren();
    if (!sel) { pick.append(el('div', { class: 'lbl', text: 'Destination' }), el('p', { class: 'empty', text: sim.s.wpt ? 'Course set: ' + sim.s.wpt.name + ' (NAV on)' : sim.s.plotted && sim.s.fixes.length ? 'Plotted: ' + sim.s.fixes[sim.s.fixes.length - 1].name + ' (NAV off: press NAV on the helm panel, or tell Marcus)' : 'None selected' }), plotAny, ...(sim.s.wpt ? [el('button', { class: 'btn warn', text: 'Cancel course', onclick: () => { sim.cancelCourse(); renderPick(); } })] : [])); return; }
    const t = toward(sim.s, sel);
    pick.append(
      el('div', { class: 'lbl', text: sel.type }), el('div', { class: 'num wpt', text: sel.name }),
      el('p', { text: sel.text, style: 'margin:0.5rem 0;color:var(--dim)' }),
      el('div', { class: 'num' }, t.nm.toFixed(2), el('small', { text: `nm  brg ${pad(t.brg)}°` })),
      el('div', { class: 'row', style: 'margin-top:0.7rem' },
        el('button', { class: 'btn primary grow', text: 'Plot a course', onclick: () => openPlotDialog({ preselect: sel, onPlotted: renderPick }) }),
        el('button', { class: 'btn', text: 'Clear', onclick: () => { sel = null; nd.sel = null; nd.draw(); renderPick(); } })));
  };
  const zc = mapZoom((d) => { if (!nd) return; const r = nd.zoom(d) + ' nm'; rangeTxt.textContent = r; zc.label.textContent = r; });
  zc.label.textContent = rangeTxt.textContent; wrap.append(zc.box);

  requestAnimationFrame(() => { nd = createND(wrap, { onPick: (p) => { sel = p; renderPick(); } }); renderPick(); update(); });
  function update() {
    const s = sim.s;
    rHdg.textContent = pad(s.heading) + '°'; rSpd.innerHTML = `${s.speed.toFixed(1)}<small>kt</small>`; rDep.innerHTML = `${Math.round(s.depth)}<small>m</small>`;
    nd && nd.redraw();
  }
  return { update, destroy() { nd && nd.destroy(); } };
}
