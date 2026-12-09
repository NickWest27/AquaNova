// One place for "is it bad?" (owner, 2026-12-09). Before this each screen had its own cut-off (hull 40, 50, 60 or 80 depending on the file).
// caution: amber, check it. critical: red, act now. stop: the ship holds or a course ends (sleep and course checks), a working level, not a display one.
export const LEVELS = {
  hull: { caution: 80, critical: 40, stop: 60 },
  battery: { caution: 30, critical: 15, stop: 20 },
  oxygen: { caution: 30, critical: 15, stop: 30 },
};
/** 'ok' | 'caution' | 'critical' for a reading (percent) of 'hull', 'battery' or 'oxygen'. */
export function level(kind, v) { const L = LEVELS[kind]; return v < L.critical ? 'critical' : v < L.caution ? 'caution' : 'ok'; }
export const isCritical = (kind, v) => level(kind, v) === 'critical';
export const isLow = (kind, v) => level(kind, v) !== 'ok';
