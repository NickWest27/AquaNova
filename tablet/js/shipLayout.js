// The Aqua Nova's rooms (docs/SHIP_LAYOUT.md, owner 2026-12-06): one level, rough sizes, in the hull pictures' metres
// (tablet/assets/eng/hull.json: x from the stern 0 to the bow 299; top view y across, port up, centreline 47.5; side view y down, the level's
// floor at 20). Used by the ship map (stations/shipmap.js) and the hub's wall screen. tools/make_ship_map.py draws the same layout for the docs.
export const LEVEL = [12, 20];   // the one level in the side view (ceiling, floor)
// n: the number on the map (0: a passage, not numbered); side: the band in the side view, only for rooms on the centreline
export const ROOMS = [
  { id: 'bridge', n: 1, name: 'BRIDGE', box: [278, 294, 37, 58], side: LEVEL, note: 'IN THE BOW; WINDOW FORWARD' },
  { id: 'medbay', n: 2, name: 'MEDICAL', box: [249, 274, 25, 44], note: 'PORT, FORWARD; A WINDOW ON THE SEA' },
  { id: 'science', n: 3, name: 'SCIENCE LAB', box: [217, 246, 22, 44], note: 'PORT; REMORA IS FLOWN FROM HERE' },
  { id: 'engineering', n: 4, name: 'ENGINEERING', box: [168, 214, 26, 41], note: 'PORT, BY THE HUB; THE REACTOR' },
  { id: 'quarters', n: 5, name: 'QUARTERS', box: [249, 274, 51, 70], note: "STARBOARD, FORWARD; THE CAPTAIN'S" },
  { id: 'walkway2', n: 6, name: 'THE HUB', box: [166, 182, 41, 54], side: LEVEL, note: 'THE JUNCTION; YOU ARE HERE' },
  { id: 'launchbay', n: 7, name: 'LAUNCH BAY', box: [138, 166, 35, 60], side: [6, 26], note: 'MIDSHIPS; TERN UP, REMORA DOWN' },
  { id: 'aurabay', n: 8, name: 'AURA BAY', box: [112, 128, 41, 54], side: [9, 23], note: 'TAIL BOOM; FOUR RADIAL TUBES' },
  { id: 'walkway', n: 0, name: 'MAIN CORRIDOR', box: [182, 278, 46, 49], side: LEVEL, note: 'BRIDGE TO THE HUB' },
  { id: 'aft', n: 0, name: 'AFT PASSAGE', box: [128, 138, 46, 49], side: LEVEL, note: 'THE BAY TO THE AURA BAY' },
  { id: 'spare1', n: 0, name: 'UNUSED', box: [217, 246, 51, 74], unused: true, note: 'STARBOARD: NOT FITTED OUT' },
  { id: 'spare2', n: 0, name: 'UNUSED', box: [168, 214, 51, 70], unused: true, note: 'STARBOARD: NOT FITTED OUT' },
];
export const HATCH = { x: 152 };          // the launch bay's hatches: the Tern goes up, Remora down
export const AURA_RING = { x: 120 };      // the AURA tubes point out radially from here
