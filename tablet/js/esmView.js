// The ESM page's controller (owner, 2026-12-05; one 320 x 240 layout, 2026-12-08). The picture is pxEsm.js, on Alex's Sensors station.
// This file holds what the page does: the picked emitter, the band filter, the sweep and its auto mode, and Tune radio.
// An emitter is anything transmitting on HF, VHF or UHF. ESM gives a bearing and a signal level, never a range, so the scope puts a strong
// signal near the centre and a weak one near the rim. No instructions here: how it works is in the Captain's Manual (Sensors, ESM).
import { sim } from './sim.js';
import { cm, esmSweep, ESM_BANDS, bandOpen, tune } from './commsModel.js';
import { sfx } from './audio.js';

export const BANDS = ['ALL', ...ESM_BANDS], AUTO_S = 30;   // game seconds between automatic sweeps
export const esmState = { sel: null, auto: false, band: 'ALL' };   // kept while the station is closed and opened again
export const emitters = () => ((cm.esm && cm.esm.list) || []).filter((r) => esmState.band === 'ALL' || r.band === esmState.band);
export const sweepAt = () => (cm.esm ? cm.esm.at : null);
export const closedBands = () => ESM_BANDS.filter((b) => !bandOpen(b));
export const listening = () => ESM_BANDS.filter((b) => bandOpen(b));
export const picked = () => emitters().find((r) => r.id === esmState.sel) || null;

/** the page's actions: the keys and the taps on the scope and the list all call these */
export const esmAct = {
  sweep() { esmSweep(); sfx('radioSquelch', 0.3); sim.touch(); },
  auto() { esmState.auto = !esmState.auto; sim.touch(); },
  band() { esmState.band = BANDS[(BANDS.indexOf(esmState.band) + 1) % BANDS.length]; esmState.sel = null; sim.touch(); },
  pick(id) { esmState.sel = esmState.sel === id ? null : id; sim.touch(); },
  deselect() { esmState.sel = null; sim.touch(); },
  tune() { const r = picked(); if (r) { tune(r.band, r.mhz); sfx('radioSquelch', 0.4); sim.touch(); } },
  /** called as the page draws: drop a pick that is gone, and sweep on its own when Auto is on */
  tick() {
    if (esmState.sel && !picked()) esmState.sel = null;
    const at = sweepAt();
    if (esmState.auto && sim.s && sim.s.clock - (at == null ? -1e9 : at) >= AUTO_S) esmSweep();
  },
};
