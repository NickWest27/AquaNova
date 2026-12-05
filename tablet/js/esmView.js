// ESM page of the Sensors station (owner, 2026-12-05: the ESM detector is Alex's, not Nicole's). One sweep listens on every radio band the antennas
// can hear and lists what is transmitting: vessels, bases, beacons, anything. A bearing and a signal level, never a range.
import { el } from './util.js';
import { sim, clockText } from './sim.js';
import { cm, esmSweep, ESM_BANDS, bandOpen, bandWhy, tune } from './commsModel.js';
import { sfx } from './audio.js';

const KIND = { ship: 'Ship', sub: 'Submarine', base: 'Shore station', org: 'Organisation', aircraft: 'Aircraft', other: 'Emitter' };
const fq = (r) => `${r.band} ${r.mhz.toFixed(3)} MHz`;

export function mountEsm(host) {
  host.style.cssText = 'display:flex;flex-direction:column;flex:1;min-height:0;gap:0.6rem';
  const status = el('div', { class: 'cl-k' }), note = el('p', { class: 'cp-msg' }), list = el('div', { class: 'cp-list', style: 'flex:1;min-height:0;overflow-y:auto' });
  const sweepBtn = el('button', { class: 'btn primary', text: 'Sweep', onclick: () => { esmSweep(); sfx('radioSquelch', 0.4); note.textContent = ''; draw(); } });
  host.append(el('div', { class: 'lbl', text: 'ESM: radio emitters' }),
    el('p', { class: 'cl-k', text: 'Listens on every radio band the antennas can hear. It finds ships, shore stations, beacons and anything else that is transmitting, and gives a bearing and a signal level. A ship it finds becomes an E track on the sonar plot. Move the ship and sweep again for a second bearing.' }),
    el('div', { class: 'cp-btns' }, sweepBtn), status, note, list);
  function draw() {
    const e = cm.esm, down = ESM_BANDS.filter((b) => !bandOpen(b));
    status.textContent = `${down.length ? `Not listening: ${down.join(', ')} (${[...new Set(down.map((b) => (bandWhy(b) || '').replace(/\.$/, '')))].join('; ')}). ` : 'All bands listening. '}${e ? `Last sweep ${clockText(e.at)}.` : 'No sweep yet.'}`;
    list.replaceChildren(...(e ? (e.list.length ? e.list.map((r) => el('div', { class: 'cp-contact' + (r.distress ? ' sos' : '') },
      el('b', { text: `${r.name || 'Unidentified emitter'}  ·  ${KIND[r.kind] || 'Emitter'}` }),
      el('span', { class: 'cl-k', text: `${fq(r)}  ·  ${r.dB} dB  ·  bearing ${String(r.brg).padStart(3, '0')}°${r.distress ? '  ·  DISTRESS SIGNAL' : ''}` }),
      el('button', { class: 'btn chip', text: 'Tune the radio', onclick: () => { tune(r.band, r.mhz); note.textContent = `Radio tuned to ${fq(r)}. Nicole can hail from the Comms station.`; } }))) : [el('div', { class: 'cl-k', text: 'Nothing transmitting in range.' })]) : []));
  }
  draw();
  return { update() { if (sim.s) draw(); }, destroy() {} };
}
