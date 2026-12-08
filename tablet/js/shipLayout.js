// The Aqua Nova's rooms (docs/SHIP_LAYOUT.md, owner 2026-12-06): one level. Each room fills its share of the pressure hull: a stretch along
// the hull (x, metres from the stern 0 to the bow 299, as in tablet/assets/eng/hull.json) and a side; its outer wall follows the pressure
// hull and keeps clear of the wings and the two conformal engines. The hub and the main corridor are one width down the centreline; the hub
// runs from the launch bay to the forward end of Engineering. Used by the ship map (stations/shipmap.js) and tools/make_ship_map.py.
export const LEVEL = [12, 20];        // the one level in the side view (ceiling, floor)
export const WALK = [46, 49];          // the hub and the main corridor: across the hull (top view y)
const PORT_IN = WALK[0] - 2, STBD_IN = WALK[1] + 2;   // a room's inner wall: one pixel of wall beside the walkway
// side: 'port' | 'stbd' | 'full' (hull side to hull side) | 'walk' (the centreline walkway); band: the side view (centreline rooms only)
export const ROOMS = [
  { id: 'bridge', n: 1, name: 'BRIDGE', x: [281, 296], side: 'full', band: LEVEL, note: 'IN THE BOW; WINDOW FORWARD' },
  { id: 'medbay', n: 2, name: 'MEDICAL', x: [252, 279], side: 'port', note: 'PORT, FORWARD; A WINDOW ON THE SEA' },
  { id: 'science', n: 3, name: 'SCIENCE LAB', x: [220, 250], side: 'port', note: 'PORT; REMORA IS FLOWN FROM HERE' },
  { id: 'engineering', n: 4, name: 'ENGINEERING', x: [168, 218], side: 'port', note: 'PORT, BY THE HUB; THE REACTOR' },
  { id: 'quarters', n: 5, name: 'QUARTERS', x: [252, 279], side: 'stbd', note: "STARBOARD, FORWARD; THE CAPTAIN'S" },
  { id: 'walkway2', n: 6, name: 'THE HUB', x: [168, 218], side: 'walk', band: LEVEL, note: 'BAY TO SCIENCE; YOU ARE HERE' },
  { id: 'launchbay', n: 7, name: 'LAUNCH BAY', x: [138, 166], side: 'full', band: [6, 26], note: 'MIDSHIPS; TERN UP, REMORA DOWN' },
  { id: 'aurabay', n: 8, name: 'AURA BAY', x: [108, 128], side: 'full', band: [9, 23], note: 'TAIL BOOM; FOUR RADIAL TUBES' },
  { id: 'walkway', n: 0, name: 'MAIN CORRIDOR', x: [220, 279], side: 'walk', band: LEVEL, note: 'THE HUB TO THE BRIDGE' },
  { id: 'aft', n: 0, name: 'AFT PASSAGE', x: [130, 136], side: 'walk', band: LEVEL, note: 'THE BAY TO THE AURA BAY' },
  { id: 'spare1', n: 0, name: 'UNUSED', x: [220, 250], side: 'stbd', unused: true, note: 'STARBOARD: NOT FITTED OUT' },
  { id: 'spare2', n: 0, name: 'UNUSED', x: [168, 218], side: 'stbd', unused: true, note: 'STARBOARD: NOT FITTED OUT' },
];
export const HATCH = { x: 152 };          // the launch bay's hatches: the Tern goes up, Remora down
export const AURA_RING = { x: 118 };      // the AURA tubes point out radially from here
// the engines' axes in the top view (engShip.js ENGINE.port / .stbd): intake at x 200, exhaust at 133; rooms keep 3 m clear of the axis
const ENG = { x0: 133, x1: 202 }, engPort = (x) => 25 + (200 - Math.min(x, 200)) * 10 / 67, engStbd = (x) => 70 - (200 - Math.min(x, 200)) * 10 / 67;
/** The room's floor, column by column: [[x, y0, y1], ...] in top-view pixels. core(x) gives the pressure hull's [top, bottom] at x. */
export function rows(room, core) {
  const out = [];
  for (let x = room.x[0]; x <= room.x[1]; x++) {
    let [a, b] = core(x); if (a < 0) continue; a += 2; b -= 2;   // inside the hull with a pixel of space
    if (x >= ENG.x0 && x <= ENG.x1) { a = Math.max(a, Math.floor(engPort(x) + 3) + 1); b = Math.min(b, Math.ceil(engStbd(x) - 3) - 1); }
    const [y0, y1] = room.side === 'walk' ? WALK : room.side === 'port' ? [a, PORT_IN] : room.side === 'stbd' ? [STBD_IN, b] : [a, b];
    if (y0 <= y1) out.push([x, y0, y1]);
  }
  return out;
}
