// Daylight in one place: the displays (snow.js) and the sensors (traffic.js) both need it, and the sensors must not import a renderer.
/** 0 (night) to 1 (midday), from the ship's clock (game seconds since Day 1 00:00, local time). */
export function daylight(clock) {
  const h = (clock / 3600) % 24, ramp = (a, b) => Math.max(0, Math.min(1, (h - a) / (b - a)));
  return 0.03 + 0.97 * Math.min(ramp(5, 7.5), 1 - ramp(17.5, 20));   // a little moonlight at night
}
