# Ship layout: a basic general arrangement (2026-12-06)

Picture: `docs/ship_map.png`, drawn by `python3 tools/make_ship_map.py` (room boxes are in `ROOMS` at the top of the script: edit and re-run).

## How it was worked out
- **Hull:** the owner's blueprint, as `tablet/assets/eng/hull.json` (the engineering computer uses the same file). One pixel is about one metre:
  307 m long, 57 m beam on the forward body, 98 m over the wings, 23 m deep forward, 8-15 m wide and about 8 m deep along the tail boom.
- **Room sizes:** read off each room's picture, using doors (about 2.1 m) and people (about 1.8 m) for scale.
- **Placement:** from how the scenes connect (`scene.js`) and the manual. In the main corridor you face forward (the bridge is at the end),
  so left is port. Walking to the hub you turn round and face aft, so the hub's "near right" door (Engineering) is on the port side.

| Room | Size (m) | Where |
|---|---|---|
| Bridge | 14 x 12 | In the bow, main deck. The dark band on the blueprint's nose is its forward window |
| Main corridor | 24 x 3 | Centreline, aft from the bridge |
| Medical | 8 x 8 | Port, forward end of the corridor (far left) |
| Science lab | 11 x 12 | Port, aft end of the corridor (near left) |
| Quarters | 5 x 5 | Starboard, aft end of the corridor (near right) |
| Spare door | | Starboard, forward end (far right): not used yet |
| The hub | 24 x 5 | Centreline, aft of the main corridor; round junction with the ladder (a trunk through every deck) |
| Engineering | 13 x 14, two decks high | Port side of the hub, by the junction (near right, facing aft) |
| Spare door | | Starboard side of the hub (near left): not used yet |
| Launch bay | 18 x 17, two decks high | Aft end of the hub, just aft of the forward bulkhead |
| Docking ports 1-6 | | Deck 5, under the launch bay, in the blueprint's belly bulge |

Decks in the forward body: five of about 4 m (deck 1 at the top, deck 3 the main deck, deck 5 the belly).

## What it shows
- Every room in the game today fits in the **forward 80 m** of a 307 m ship. The midships (wing roots: the two engines and, on the engineering
  schematic, the reactor) and the 150 m tail boom have no rooms yet.

## To decide (owner)
1. **Engineering and the reactor.** The Engineering room shows the two power cores, but the engineering schematic puts the fusion drive in the
   wing roots, about 90 m aft of where the room sits. Either move the reactor on the schematic forward under Engineering, or move Engineering
   (and the hub) aft to the reactor.
2. **Outer-hull rooms.** Medical has a window on the sea and Quarters has a curved hull wall: both rooms would run outboard to the ship's side,
   so they are deeper than their doors suggest.
3. **The rest of the ship:** galley and mess, crew berths, stores, hydroponics, the water and air plant, ballast tanks, the tail machinery.
