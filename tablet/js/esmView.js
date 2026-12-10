// The ESM page's controller (owner, 2026-12-05; one 320 x 240 layout, 2026-12-08). The picture is pxEsm.js, on Alex's Sensors station.
// This file holds what the page does: the picked emitter, the band filter, the sweep and its auto mode, and Tune radio.
// An emitter is anything transmitting on HF, VHF or UHF. ESM gives a bearing and a signal level, never a range, so the scope puts a strong
// signal near the centre and a weak one near the rim. No instructions here: how it works is in the Captain's Manual (Sensors, ESM).
import { sim } from './sim.js';
import { cm, esmScan, esmFile, ESM_BANDS, bandOpen, tune } from './commsModel.js';
import { sfx } from './audio.js';

export const BANDS = ['ALL', ...ESM_BANDS], AUTO_S = 30;   // game seconds between automatic sweeps
export const SWEEP_ALL_S = 30, SWEEP_BAND_S = 12;   // a sweep takes time (owner, 2026-12-09: all bands came back at once): the whole spectrum longer than one band
export const FADE_S = 180;   // game seconds: a sweep's emitters dim, then drop off the scope (the picture is stale; sweep again)
export const esmState = { sel: null, auto: false, band: 'ALL', sweeping: null, lines: false };   // lines: the bearing lines on the scope (off until asked: they clutter; owner, 2026-12-09)   // sweeping: { from, dur } while a sweep runs   // kept while the station is closed and opened again
/** how stale the last sweep is, 0 (just now) to 1 (gone) */
export const staleness = () => (cm.esm && sim.s ? Math.min(1, Math.max(0, (sim.s.clock - cm.esm.at) / FADE_S)) : 1);
/** how stale one emitter is, 0 to 1: each band is swept on its own, so each finding has its own age */
export const fade = (r) => (sim.s ? Math.min(1, Math.max(0, (sim.s.clock - (r.at != null ? r.at : cm.esm ? cm.esm.at : 0)) / FADE_S)) : 1);
export const emitters = () => ((cm.esm && cm.esm.list) || []).filter((r) => fade(r) < 1 && (esmState.band === 'ALL' || r.band === esmState.band));
/** progress of a sweep in 0..1, or null when none runs */
export const sweepProgress = () => (esmState.sweeping && sim.s ? Math.min(1, (sim.s.clock - esmState.sweeping.from) / esmState.sweeping.dur) : null);
/** a sweep listens only on the chosen band (bands), or on all of them. What it will find is worked out at the start; each finding gets the time the arm reaches it
 *  (owner, 2026-12-10, B-003): the arm turns once per band, band after band, so an emitter appears when the arm is on its band and its true bearing. */
function startEsmSweep() {
  if (esmState.sweeping || !sim.s) return;
  const bands = esmState.band === 'ALL' ? ESM_BANDS : [esmState.band], dur = esmState.band === 'ALL' ? SWEEP_ALL_S : SWEEP_BAND_S, from = sim.s.clock, { found, closed } = esmScan(bands);
  esmState.sweeping = { from, dur, bands, closed, found: found.map((f) => ({ ...f, due: from + dur * (bands.indexOf(f.band) + (((f.brg % 360) + 360) % 360) / 360) / bands.length })), filed: 0 };
  sfx('radioSquelch', 0.3);
}
export const sweepAt = () => (cm.esm ? cm.esm.at : null);
export const closedBands = () => ESM_BANDS.filter((b) => !bandOpen(b));
export const listening = () => ESM_BANDS.filter((b) => bandOpen(b));
export const picked = () => emitters().find((r) => r.id === esmState.sel) || null;

/** the page's actions: the keys and the taps on the scope and the list all call these */
export const esmAct = {
  sweep() { startEsmSweep(); sim.touch(); },
  auto() { esmState.auto = !esmState.auto; sim.touch(); },
  band() { esmState.band = BANDS[(BANDS.indexOf(esmState.band) + 1) % BANDS.length]; esmState.sel = null; sim.touch(); },
  pick(id) { esmState.sel = esmState.sel === id ? null : id; sim.touch(); },
  lines() { esmState.lines = !esmState.lines; sim.touch(); },
  deselect() { esmState.sel = null; sim.touch(); },
  tune() { const r = picked(); if (r) { tune(r.band, r.mhz); sfx('radioSquelch', 0.4); sim.touch(); } },
  /** called as the page draws: drop a pick that is gone, and sweep on its own when Auto is on */
  tick() {
    if (esmState.sel && !picked()) esmState.sel = null;
    const at = sweepAt();
    const sw = esmState.sweeping;
    if (sw) {   // file what the arm has passed; at the end, the rest, and drop what these bands held before and did not find again
      const done = sim.s.clock - sw.from >= sw.dur, due = sw.found.filter((f) => !f.filed && (done || f.due <= sim.s.clock));
      if (due.length || done) { for (const f of due) f.filed = true; esmFile(sw.bands, due, sw.closed, done, sw.found); if (done) esmState.sweeping = null; sim.touch(); }
    }
    else if (esmState.auto && sim.s && sim.s.clock - (at == null ? -1e9 : at) >= AUTO_S) startEsmSweep();
  },
};

sim.on((type) => { if (type === 'tick' && esmState.sweeping) esmAct.tick(); });   // a sweep finishes even with the page closed
