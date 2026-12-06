# Ship layout: rough general arrangement (owner, 2026-12-06)

Picture: `docs/ship_map.png`, drawn by `python3 tools/make_ship_map.py` (room boxes are in `ROOMS` at the top of the script: edit and re-run).
Hull: the owner's blueprint (`tablet/assets/eng/hull.json`), about 1 px = 1 m: 307 m long, 98 m over the wings.

**Sizes are symbolic (owner, 2026-12-06): each room fills its share of the pressure hull, with its outer wall following the hull and keeping
clear of the wings and the two engines.** The hub and the main corridor are one width; the hub runs from the launch bay to the forward end of
Engineering, where the corridor takes over (between Engineering and the Science lab). Stretches along the hull (m from the stern): AURA bay
108-128, aft passage 130-136, launch bay 138-166, hub / Engineering / unused 168-218, corridor 220-279 (Science / unused 220-250,
Medical / Quarters 252-279), bridge 281-296. **The pattern is the rule:**
- **One level** for the whole ship (about 7 m floor to ceiling). There are no decks or ladders.
- **Bridge** in the bow. A **main corridor** runs aft down the centreline to **the hub**.
- **Port:** Medical (forward), Science lab, Engineering (aft, by the hub). Engineering holds the reactor with its twin cores, over the port engine.
- **Starboard:** Quarters (forward), then unused rooms (room to grow).
- **Launch bay, midships** (aft of the hub, the full depth of the hull): the **Tern** goes out through a **top** hatch and the **Remora** through a **bottom** hatch.
- **AURA bay** at the base of the tail boom, through a short aft passage from the bay. The four AURAs launch from **radial** tubes (up, down, port, starboard).
- The two conformal engines sit under the wing roots, below the level.
- Medical (sea window) and Quarters (curved wall) reach the outer hull.

## In the game (2026-12-06)
- Room list: `tablet/js/shipLayout.js` (keep it and `ROOMS` in `tools/make_ship_map.py` the same).
- Ship map: the wall screen aft of the Engineering door in the hub (a 16 x 18 pixel ship with a blinking dot) opens `stations/shipmap.js`,
  a 320 x 240 pixel plan with the rooms in white outlines.
- Engineering computer: the reactor is in Engineering; bulkheads in the walls between rooms, across the pressure hull: midship (Engineering | Science, x 219) and forward (Medical, Quarters | bridge, x 280). The rooms are drawn under every page; floods and fires fill rooms. Engines drawn only on Propulsion and Reactor, bulkheads only on Fire, Bulkheads and in a casualty.
- Launch bay computer: the port diagram turned so the bow points right (Tern port 2 on top, Remora port 5 at the bottom), drawn at 320 x 240.

## Follow-ups
- The launch bay art and its six docking ports are still the old idea (the AURAs leave from the launch bay's ports in the game rules). The
  layout puts the AURA tubes in the tail boom; the rules and the diagram can follow when the owner wants.
- The hub art shows a ladder by the far door: decoration only (one level).
