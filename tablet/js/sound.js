// Sound specs (owner backlog T-08): what a vessel sounds like. Data: data/world/sound.json (by kind). Used by the LOFAR waterfall (btr.js) and the speed estimate from tonals.
//   shaft rate (Hz) = rpm / 60, and rpm rises with speed (rpm_ref at kt_ref); blade rate = shaft rate x blades; machinery lines are fixed.
//   A vessel's own `quiet` (0..1) scales every level; a screw above cav_kt cavitates: the broadband and the blade lines rise.
export const sound = { cfg: null };
export async function loadSound() { if (!sound.cfg) sound.cfg = await (await fetch(new URL('../../data/world/sound.json', import.meta.url))).json(); return sound.cfg; }
export const specOf = (v) => (sound.cfg ? sound.cfg.kinds[v.kind] || sound.cfg.default : null);
const RPM_IDLE = 20;
/** Shaft rate in Hz at speed kt (0 for a vessel with no screw). */
export function shaftHz(v, kt = v.kt) { const sp = specOf(v); return !sp || !sp.rpm_ref ? 0 : Math.max(RPM_IDLE, (sp.rpm_ref * Math.max(0, kt)) / sp.kt_ref) / 60; }
/** The lines a vessel makes at speed kt: [{ hz, lvl 0..1, kind: 'shaft' | 'blade' | 'mach', h: harmonic }], within the band. */
export function tonalsOf(v, kt = v.kt) {
  const sp = specOf(v), cfg = sound.cfg; if (!sp) return [];
  const q = v.quiet != null ? v.quiet : 1, cav = kt > sp.cav_kt ? 1.5 : 1, out = [];
  const sh = shaftHz(v, kt), fmax = cfg.freq_max_hz;
  if (sh > 0) {
    if (sh <= fmax) out.push({ hz: sh, lvl: Math.min(1, 0.35 * q), kind: 'shaft', h: 1 });
    for (let h = 1; h <= 3 && sp.blades > 0; h++) { const hz = sh * sp.blades * h; if (hz <= fmax) out.push({ hz, lvl: Math.min(1, (0.7 / h) * q * cav * (sp.screws > 1 ? 1.1 : 1)), kind: 'blade', h }); }
  }
  for (const [hz, l] of sp.mach) if (hz <= fmax) out.push({ hz, lvl: Math.min(1, l * q), kind: 'mach', h: 1 });
  return out;
}
/** The broadband hump: { hz, width, lvl }, rising with speed and again above the cavitation speed. */
export function broadbandOf(v, kt = v.kt) {
  const sp = specOf(v); if (!sp) return null; const q = v.quiet != null ? v.quiet : 1;
  return { hz: sp.broad[0], width: sp.broad[1], lvl: Math.min(1, sp.broad[2] * q * (0.5 + 0.5 * Math.min(1, kt / sp.kt_ref)) * (kt > sp.cav_kt ? 1.5 : 1)) };
}
/** Speed in knots from a shaft line, for this vessel's sound type (the crew class it by its sound). */
export function speedFromShaft(v, shaft) { const sp = specOf(v); return !sp || !sp.rpm_ref ? null : ((shaft * 60) / sp.rpm_ref) * sp.kt_ref; }
/** A line of words for what she sounds like (the displays build their descriptions from it). */
export const descOf = (v) => { const sp = specOf(v); return sp ? sp.desc || '' : ''; };
