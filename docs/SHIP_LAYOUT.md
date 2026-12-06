# Ship layout: rough general arrangement (owner, 2026-12-06)

Picture: `docs/ship_map.png`, drawn by `python3 tools/make_ship_map.py` (room boxes are in `ROOMS` at the top of the script: edit and re-run).
Hull: the owner's blueprint (`tablet/assets/eng/hull.json`), about 1 px = 1 m: 307 m long, 98 m over the wings.

**Sizes and places are rough on purpose. The pattern is the rule:**
- **One level** for the whole ship (about 7 m floor to ceiling). There are no decks or ladders.
- **Bridge** in the bow. A **main corridor** runs aft down the centreline to **the hub**.
- **Port:** Medical (forward), Science lab, Engineering (aft, by the hub). Engineering holds the reactor with its twin cores, over the port engine.
- **Starboard:** Quarters (forward), then unused rooms (room to grow).
- **Launch bay, midships** (aft of the hub, the full depth of the hull): the **Tern** goes out through a **top** hatch and the **Remora** through a **bottom** hatch.
- **AURA bay** at the base of the tail boom, through a short aft passage from the bay. The four AURAs launch from **radial** tubes (up, down, port, starboard).
- The two conformal engines sit under the wing roots, below the level.
- Medical (sea window) and Quarters (curved wall) reach the outer hull.

## Follow-ups
- The engineering screen (`tablet/js/engShip.js`) still draws the reactor on the centreline at x 139-161, which is now inside the launch bay. Move it into Engineering (port, x about 168-214).
- The game still talks about docking ports 1-6 under the launch bay, and the hub's ladder. Check the scenes and `docs/MANUAL.md` against this layout when those rooms are next worked on.
