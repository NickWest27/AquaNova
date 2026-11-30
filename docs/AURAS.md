# AURAs — design and status

Last updated: 2026-11-24. Part of the document set listed in `DEVELOPMENT.md`. Code: `tablet/js/sim.js` (model), `stations/aura.js` (page), `nd.js` (chart), `craftview.js` (craft page and corner readouts), `contacts.js` (contact list and selection), `stations/sensors.js` (Sensors console tabs), `stations/crew.js` (orders), `science.js` (battery research), `searchPattern.js` and `searchDialog.js` (search patterns). Tests: `tools/aura_page_test.py` (page layout, select, deselect, commands), `aura_orders_test.py`, `aura_chase_test.py` (speed, battery draw, link loss, readouts, selection), `searchpattern_test.py`, `science_test.py`, `notices_test.py`, `cruise_test.py`, `status_course_test.py`.

## What they are
Autonomous remote sensors, up to 4, launched from the Sensors console or the Launch Bay. Fixed names and small edges: **Scout** (charts +0.6 nm further out), **Lantern** (holds the lead, ahead of the ship), **Drifter** (swings wide, drifting in and out of the loose formation), **Sprat** (19 kt, finishes a site in 70 s). They scan and mark sites; they cannot take samples. Routed round land (floor at least 3 m). Scan (chart) ring radius 3 nm (`AURA_CHART_NM`). On the nav display they are labelled **Sc, La, Dr, Sp**.

## The AURA status page (owner, 2026-11-19; built from the concept art)
Sensors → **AURAs** tab (`stations/aura.js`). Three areas:
- **Left half: navigation chart** (`nd.js` options `trackUp`, `bigAura`, `focus`, `onAura`). **Aqua Nova track up**: the ship points up and the contours turn with her heading. AURAs show as diamonds with their two-letter code; the selected one has a ring. Zoom − and + (1 to 16 nm). Tapping a diamond selects that AURA.
- **Right half: tiles.** Nothing selected: one tile per slot (four), each with the diamond, `AURA #n: NAME`, position, order, battery % and time left, link state. A racked AURA shows its charge in the bay and time to full. **Tap a tile to select.**
- **Selected:** the chart **centres on that AURA** (Aqua Nova still track up, shown where she is) and the right side becomes **one big tile**: perk text, the AURA's synthetic view with the two readouts, then position, bearing and range from Aqua Nova, order, depth, speed, heading, link, battery, when it recalls itself, cell life, and a note (out of range, relay, task). **Tap the big tile again to deselect.**
- **Bottom: commands.** Nothing selected = **ALL AURAS**: Deploy all (launches every racked AURA, one a minute), Recall all, Hold formation, Search pattern, **Pattern…**, Set up a relay, formation Loose/Tight, depth Auto/Shallow/Deep. One selected = **that AURA**: Hold formation, Manual control (adds Turn left, Turn right, Slower, Faster, Stop, Super cruise), Search pattern, **Pattern…**, Relay, **Investigate <selected contact>** (`sim.taskAura(poi, n)`), Recall. A racked slot shows Launch. Orders need the research "AURA formations and orders" when gates are on (Recall and Launch always work).
- Not built here: dragging the chart, tapping contacts on this chart.

## Speed and battery (owner, 2026-11-19)
- **Base speed 16 kt** (`AURA_KT`; Sprat 19). **Recall boosts it 1.25 times (20 kt, Sprat 24)** (`AURA_BOOST`). An escorting or relaying AURA that falls more than 0.3 nm behind a ship going faster than (base − 3) kt boosts too, up to ship speed + 4 and never above the boost speed. `w.kt` holds the speed now; `auraCraft().kt` reports it.
- **Battery draw rises with the square of speed** against the craft's own base speed: 20 kt on a 16 kt craft draws 1.56 times. Other draws: relay 0.6, holding station 0.8, moving 1.0, manual 0.7 to 1.3 with throttle, super speed x2.2 (`auraDraw(w)`).
- **Super cruise:** **120 kt** (`AURA_SUPER_KT`, times the craft's speed edge). An AURA goes to super speed when the ship is in super cruise or its goal is more than 6 nm away (`AURA_FAR_NM`). Manual control has a **Super cruise** toggle. The ship's own super cruise (100 kt) is in `TIME_CRUISE_AND_START.md`.
- **Battery life: 6 hours** at normal draw to start. **Research raises it: AURA long-life cells (3 points) gives 12 h; AURA deep-cycle cells (5 points, needs the 12 h research) gives 24 h** (`science.js` topics `aura-battery-12`, `aura-battery-24`; `sim.batteryHours()`; `auraBatteryHours()`). Draw and minutes-left use the researched figure. At **15%** the AURA is recalled on its own; at 0% it is **adrift** (`dead`) and is recovered when the ship comes within 0.15 nm. **A racked AURA recharges in 2 h for a full charge**, in proportion to what was used (`LAUNCH_BAY_AND_SHUTTLE.md`). Battery is saved.
- **Battery time left:** each tile reads `BAT 78% · 4 h 41 min left`; the big tile adds when it comes home by itself. `auraMinutes(w)` gives game minutes to empty and to the 15% recall at the **current** draw.

## Control link, losing it, surfacing (owner, 2026-11-19)
- The link reaches **10 nm** from the ship or a relay AURA (`AURA_LINK_NM`). `sim.auraLink(w)` returns `{ nm, max, raw, ok, surfaced }` (`raw` = in range).
- **Lost-link protocol (owner, 2026-11-30; replaces the 2026-11-19 surfacing rule).** Quiet ways first, noisy as fallback. `sim.auraLink(w)` now returns `{ nm, max, raw, lpi, ok, surfaced, via }` with `via` = 'link' | 'lpi' | 'surface' | null; `w.lost` holds the step.
  1. `lpi`: beyond 10 nm but within `AURA_LPI_NM` (25) of the ship: link ok, keeps its order; manual control needs `raw`.
  2. `return`: no LPI: leaves its order (`homing` in `stepAuras`) and runs toward `shipPredicted(w)` (the ship's position, course and speed at `w.lostFrom`, run forward, at most 2 h).
  3. `surface`: after `AURA_LOST_MIN` (10) minutes: `w.surfaced`, depth 1 m. Link ok (`via: 'surface'`) only while the ship is at periscope depth or a relay is up; then it keeps its order.
  4. `ping`: after 20 minutes: dives, emits `aura-ping` once every 10 minutes. app.js: Alex gives bearing and range if the sonar is on and within `AURA_PING_NM` (40). traffic.js treats it as a ping from the AURA's position at half range.
  - What the ship knows (owner, 2026-11-30): `w.dark` = no link of any kind. `sim.auraSeen(w)` gives the last known position (`w.known`, updated while a link is up, or by a heard ping); maps (nd.js, quarters, phone) draw a grey '?' diamond there. A dark AURA ignores orders and recalls, does not chart, shows no camera picture. `w.loss` records what it was doing (`mode`, `target`), the steps reached and pings. Comms reports through `aura-comms` events (app.js `auraComms`): `lpi` (checked in on LPI), `lost`, `overdue-surface` (10 min), `overdue-ping` (20 min), `relinked` (via, what it was doing, what it did, what it does now). Saved with the game.
  - Back inside the raw link: `w.lost` clears, `aura-link-back`, the order resumes. Events: `aura-link-lost`, `aura-lost-step`, `aura-ping`, `aura-link-back`. Test: `tools/aura_lost_test.py`.
- A **relay** extends the range only if it is near the far AURA. A relay follows the ship, so today it adds almost nothing.

## Craft view readouts and contact selection (owner, 2026-11-19)
- **Readouts** over the AURA synthetic view (`craftview.js`, option `readouts`; option `only:'synth'` shows just the synthetic view, used on the AURA page), each stacked **arrow, name, BRG, RNG**: bottom left **AQUA NOVA** (green arrow), bottom right the **selected contact** (yellow arrow, "NO CONTACT" when none). Arrows are relative to the AURA's heading (up = dead ahead). Remora does not use them yet.
- **Contact selection** (`contacts.js`): `contactList()` builds one list from all sources, each entry `{ id, tag, name, label, lat, lon, source, type }`. Today the only source is sonar (charted points of interest), tagged **S1, S2, …** in chart order, label like `S1 Canyon Head`. Later sources (radar, comms, AURAs) add their own tags to the same list. `selectContact(id)` toggles; the selection lives in `sim.s.selContact` and is saved as `navigation.selContact`. On **Sensors → Sonar and contacts** every row has a **Select** button. The AURA readout and the **Investigate** command follow the selection.

## Owner's rules (earlier 2026-11-19)
- **Manual control** is low priority ("probably will not get used"). Touch buttons on the AURA page.
- **Relay**: for when Aqua Nova is very deep. The AURA **follows the ship**, just under the surface (4 m), and relays messages and gives a GPS fix. `sim.relayUp()` makes the comms antennas behave as if at the surface; `sim.hasGps()` is true at 15 m or shallower, or with a relay up. Nothing else consumes the GPS fix yet.
- **Depth** (fleet setting, AURAs staggered, relays excluded): **Auto** = equal layers from surface to floor; **Shallow** = surface down to just below Aqua Nova (+10 m); **Deep** = just above Aqua Nova (−10 m) down to the floor. Always at least 3 m above the floor. `auraDepthFor(w)`.
- **Formation** (fleet setting, **measured against Aqua Nova's scan ring**): each AURA holds where its scan ring overlaps the ship's by **5% (Loose)** or **50% (Tight)** of the smaller ring's area. The ship's ring is its sonar radius (`sim.fineNm`: 4 nm sonar on, 0.8 off, 8 sweep); an AURA's ring is 3 nm (+0.6 Scout). They space themselves evenly round the ship; Lantern leads. Code: `ringDistance`, `formationRadius`, `AURA_OVERLAP`. (Superseded for placement by `AURA_SCREEN.md`.)
- With `?locked=1` the tab needs the `aura` station.
- **Communicator**: Sensors officer orders **"Set up a relay"**, **"Stand down the relay"** and **"Status report"** (`crew.js` `EXTRA`; `HELM_AND_ORDERS.md`).

## Other orders
**Hold formation** (`escort`), **Search pattern** (`search`), **Task** (sent to a contact, now from the AURA page or Sensors; can target one AURA), **Recall**. Crew speech events in `app.js`: `aura-found`, `aura-recovered`, `aura-low`, `aura-dead`, `aura-search-done`, `aura-link-lost`, `aura-surfaced`, `aura-link-back`.

## Search patterns (rebuilt 2026-11-24)
- The **Search pattern** button is unchanged: an expanding square about the AURA's position, 0.45 nm legs, 14 legs, then it rejoins.
- **Pattern…** opens the shared planner (`searchDialog.js`): expanding square, sector search, parallel track or creeping line, from a datum (here, lat/long, or a place and bearing). For **All AURAs** the work is shared: squares and sectors start 360/n degrees apart, tracks share the width.
- `sim.orderAura(n, 'search', { spec, datum })`. `w.pat = { lat, lon, k, t, spec }`; `patternPoints(pat)` builds the waypoints once. Next waypoint on arrival or after 30 game minutes; `aura-search-done` at the end. Same generator as the Aqua Nova and the Tern: `SEARCH_PATTERNS.md`.

## Saved state
`navigation.auras[]` (lat, lon, n, name, mode, target, bat, dead, heading, pat with its `spec`), `navigation.auraForm`, `navigation.auraDepth`, `navigation.selContact`, `navigation.rack`.

## Still wanted
A relay that can hold a position apart from the ship; relay carrying real link strength; extra battery draw when chasing a fast ship; using the GPS fix (position drift when none); more orders by communicator (search ahead, go deep); a communicator warning when an AURA drifts out of link range; more contact sources (radar, comms) and selecting contacts on the AURA chart; AURA view on the bridge VIEW screen; a lesson for AURAs; readouts on the Remora page; AURA search patterns drawn on the chart.
