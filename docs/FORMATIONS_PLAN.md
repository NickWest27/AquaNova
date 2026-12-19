# AURA formation shapes: line abreast, trail, arrow (B-068; plan 2026-12-19, BUILT the same day, see the end)
Owner idea: "Advanced AURA formation can be: line abreast, trail, and arrow."

## Where it lives now
- `sim.s.auraForm` is `'loose'` or `'tight'`: only the **spacing** (`formationRadius`: loose about 6.7 nm, tight 1.5 nm from the ship; in super cruise at most 0.7 of the cruise link).
- The **shape** is one fixed pattern, the screen: `screenSlot(i, n, form, underway)` in `sim.js` puts up to three AURAs on an arc ahead of the bow (centre, and left and right at `SCREEN_ARC`), the rest on rings further out; at rest they picket all round. An escort's goal is `ship + ring x slot` rotated by the ship's heading, with a small weave ("buzz").
- The AURA page (`auraView.js`) has a FORMATION key that toggles loose and tight, and the orders row (DEPLOY ALL, RECALL ALL, FORMATION, SEARCH, RELAY).
- Depth is separate (`auraDepthFor`, one fleet setting, staggered, with a layer scout so one escort is across the layer).

## The shapes (all relative to the ship's heading, or, if there is a plotted course, to the course over the next few miles so a turn is anticipated)
Let n be the escorts, S the spacing (loose or tight), and "ahead" the ship's heading.
- **Screen** (today's): unchanged, the default.
- **Line abreast:** the escorts on a line across the bow, `L` ahead of the ship (L = 0.7 x the loose or tight ring), evenly spaced `S` apart, centred on the ship's track. Widest swath across the track: best for sweeping a lane or a patrol line. At rest: a line across the stern-to-bow axis is meaningless, so at rest it reverts to the picket.
- **Trail** (column): the escorts in single file along the track, ahead and astern: first one `L` ahead, then `S` behind the previous, the last astern of the ship if n is large. Narrowest swath, but each AURA is within link range of its neighbour, so it is the best chain for a relay and for keeping the link when the ship is in super cruise. The astern AURAs cover the ship's own noisy stern arc (the ship's flow and own-noise blind spot), which no other shape does.
- **Arrow** (vee, a wedge): one AURA at the point `L` ahead on the track and the others on two arms swept back at 45 degrees, `S` apart. Wide, with one deep forward point: a compromise of the two.
With one or two AURAs: line abreast and arrow both put them either side of the track; trail puts them ahead and astern.

## Effect on the game
- **Sensing:** the ring overlap (`AURA_OVERLAP`) still sets S, so coverage is the same total area; the shape decides where: abreast = broad forward swath, trail = deep narrow swath plus the stern arc, arrow = wedge. Bearing geometry for triangulation (two bearings at 20 degrees or more) is best for abreast (a wide baseline), poorest for trail (the AURAs are nearly in line with the contact ahead).
- **Link:** trail keeps all within `AURA_LINK_NM` x lpiFactor of a neighbour (best in super cruise); abreast with a loose S may exceed the link at the ends.
- **Battery:** the draw rises with the square of speed; in a turn the outer AURAs of an abreast line or an arrow arm travel further and need to boost (up to ship speed + 4 kt), so those drain faster; trail drains least. No new battery rule is needed: it follows from the speeds.
- **Layer cover and depth:** unchanged (`layerScout` works on the escorts whatever the shape).
- **Tight and loose** stay as the spacing, as a second choice.
- **Contact handling:** auto-intercept, investigate, relay (between ship and investigator), search and recall are unaffected: the shape applies only to escorts.

## What it needs
- `sim.js`: `s.auraShape` (`'screen' | 'abreast' | 'trail' | 'arrow'`, saved in `persist.js`), `sim.setAuraShape(k)`, and `screenSlot` taking the shape (a new `shapeSlot(i, n, shape, S, L)` returning the goal offset in nm rather than an arc). About 60 lines.
- The AURA page: a second FORMATION key (SHAPE: SCREEN, ABREAST, TRAIL, ARROW) beside LOOSE/TIGHT, and a small drawing of the shape in the formation box (4 dots in the pattern). `ui`'s work: 1 key and 1 drawing.
- NAV: optionally draw the four slots as faint marks while a shape is chosen (a "formation" overlay).
- Crew: Alex confirms the order in one line ("Line abreast, Captain"); the helm needs no change.
- Manual: a paragraph in the AURAs chapter with a diagram of each shape (`[Diagram: ...]` placeholder).
- Tests: a slot-geometry test for each shape (offsets, symmetry, at-rest fall-back), a persistence test, and the existing formation tests unchanged (the screen is the default).

## Questions for the owner
1. "Track" means the ship's heading, or the plotted course ahead (anticipating a turn)? (Proposed: the course ahead when there is one.)
2. At rest, all shapes fall back to the picket all round. Right?
3. Should the trail put one AURA astern of the ship, to cover her stern arc (the ship's own blind spot)? (Proposed: yes for n >= 3.)
4. Should a shape be a research (like `aura-fast-ears`) or available from the start?

## Built (2026-12-19), with the owner's answers
1. Orientation: the ship's heading (the plotted course ahead is the heading anyway).
2. At rest all shapes fall back to the picket; investigate and intercept orders are unchanged (the AURA leaves its slot and returns; slots are kept for every formation member, so the others do not shuffle).
3. Trail: 1 AURA: one behind; 2: one in front, one behind; 3: one in front, two behind; 4: one in front, three behind.
4. Unlocked by the research `aura-shapes` ("Advanced AURA control": 10 research hours, $150,000, installs at the dock in 12 h). Locked: the order is refused (`sim.setAuraShape` returns `{ ok: false, why: 'locked' }`), the shape in force is the screen (`auraShapeNow()`), and the shape box on the AURA page says LOCKED.
Code: `sim.js` (`AURA_SHAPES`, `shapeOffsets`, `shapeSlot`, `auraShapeNow`, `sim.setAuraShape`, the escort goal), `persist.js` (`navigation.auraShape`), `science.js` (the topic), `auraView.js` (`shapeInfo`, `cycleShape`), `pxAura.js` (the shape box, hit id `shape`). Spacing is still WIDE/NARROW (R, the formation radius); the whole shape is scaled to stay inside 0.85 of the control link.
