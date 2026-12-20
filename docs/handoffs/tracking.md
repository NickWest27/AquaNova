# tracking
Branch: tracking (from tablet)   Parent: integration session   Written 2026-12-10

## FINAL STATE (2026-12-10; read this first, the sections below are the history)
- **Branch `tracking` is pushed and merged with `origin/tablet`; nothing is half done.** Rules and numbers: `docs/CONTACT_TRACKING.md` sections 8 to 22. The backlog and its status: `docs/TRACKING_BACKLOG.md`.
- **Done:** B-003, B-007, B-010, B-011, B-012; stale tracks with dead reckoning (5 min); AIS fade; association; ghost fixes narrowed by sound type and signal strength; eyes by mast height and light; the AURA camera; AURA data stored while unlinked and delivered late (everything, camera, sonar, AIS, ESM); one contact record `rec`; the waterfall data layer for `ui` (`btr.js`, `sound.js`, `sound.json`); T-01, T-02, T-03, T-04, T-05 (as a consistency fix), T-07, T-08, T-09, T-10, T-13, T-17, T-18, T-19, T-20.
- **T-06 is done** (section 23: the layer, the ambient noise, the weather in detection, the why-lost line and the waterfall floor, from `mapping`'s `ocean.js`). **Gameplay note for the owner:** the game opens in August, when the layer is shallow and strong: a ship below it hears surface ships at about a fifth of the range. Tune `envFactor` if it is too hard.
- **Left (not mine to start):** T-14 test helper (`bugs`), T-15 display work (`ui`), T-16 the manual diagram (assets). The owner's pending questions are all answered.
- **Needs from other sessions:** `ui`: taps for mark, link and split; the why-lost line; draw `rec.probable`, `rec.nature`, `rec.mismatch`, `rec.active`, `rec.mark`, `rec.srcBy`, stale marks with their error ring, and the ghost marks (`ghostsFor()`). `story`: Alex's new lines and the `natureNotes` pool (sections 18, 19, 21).
- **Tests:** `python3 tools/tracking_test.py` (about 100 checks, 5 minutes of sim time each run) plus `python3 tools/run_all.py contact sonar esm traffic track aura nav tac comms`. The full suite was last run on 2026-12-10 before groups A to C; the integration session runs it on the merged build.
- **Things to know:** the traffic step now runs before the sonar step (`sim.afterStep.unshift`); tests fix the world seed (a random seed made runs differ); eyes and cameras depend on the time of day, so a test that needs them sets the clock; `rec.stored` is null (not an empty list) when nothing is held, because `pxTrace.undelivered` reads it as a flag.


## UPDATE 2026-12-10 (late): detection levels, AURA layer cover, tight formation (details: `docs/CONTACT_TRACKING.md` section 24)
- **Standard uses:** `range` 1.35 (ship and AURAs hear 35 percent further), `layer_k` 0.5 (10 dB across the layer instead of 20), `noise_k` 0.5, `ear_k` 0.7 (hostiles hear you at 70 percent). **Expert** is everything as it was (all 1). All in one place: `data/world/traffic.json` `detection_levels`.
- **Saved** as `settings.detection`. A new game is Standard; a save that has a world and no setting stays Expert. API in `traffic.js`: `getDetection()`, `setDetection(k)`, `detectionLevels()`, `resolveDetection()`. Tests set `traffic.level = 'expert'` (a session override, not saved); `detlab.det()` does it too.
- **For `ui`:** the PED control is already done (Settings > General, card "Sonar: detection level", two buttons, in `stations/ped.js`). Nothing else is needed unless you want to restyle it. The why-lost "BELOW THE LAYER" now uses the level's loss (3 dB or more).
- **Formation depths now:** `auraDepthFor` (sim.js) still spreads escorts evenly from 2 m to 3 m above the floor (the shallow and deep modes narrow it). **New** `layerScout`: when the layer is known (`sim.layerAt`) and no escort is across it from the ship, the escort nearest the needed depth goes across: ship above the layer, to `min(floor - 3, layer + 10)`; ship below it, to `max(2, layer - 6)`. No layer data, or a floor too shallow: nothing changes.
- **Tight formation** is 1.5 nm (`AURA_TIGHT_NM` in sim.js; was 3.4). Loose is 6.7 nm as before.
- **Tests:** `tools/tracking_test.py` has 7 new checks (levels, saved and default rules, layer cover with the ship above and below, formation radius). `T-01` in that file flaked once in 6 runs (a ship at 3 nm and a first check that missed); it passes on a re-run and did the same at the time of writing without the new code being involved in its numbers (level is Expert there).

## UPDATE 2026-12-12: owner notes B-013 to B-033 (details: `docs/CONTACT_TRACKING.md` section 25)
- Done: B-013 (generator collision, now unique names), B-014 (shared record), B-015 (relay between), B-016 (turn and acceleration limits), B-027/B-028 (super cruise held while the screen closes, no flip-flop, no immediate ping, lost-link clock fixed), B-030 (rule below), B-031 (text), B-032/B-012 (`rec.lines`), B-033 (ID hold).
- **For `ui` (NAV):** a contact with `rec.fix === 'bearing'` has no `rec.pos`: draw `rec.lines` (from, brg) on NAV and TAC; use `rec.icon` for the mark at the end of the line. A contact with a `pos` is drawn at `pos` with `rec.icon` and `rec.vec`.
- **For `story` (the LPI rule, B-030):** LPI is a fictitious sub-sea protocol: no depth limit. Its range is 25 nm in normal running and a quarter of that (6 nm; half with both fast-ears researches) while the ship or the AURA is in super cruise. No manual flying on LPI, orders only. The lost-link steps run only when there is neither the control link nor LPI: return quietly, surface after 10 minutes, ping after 20. The "got through only after surfacing" line is dropped when the link came back via LPI (app.js `relinked`).
- **Helm line for `story`:** `cruise-hold` ("Holding the drive at the jets while the AURAs close up... a minute or two at most") is used again.
- **Tests:** `tracking_test` has 11 new checks (B-013 to B-033). Changed on purpose: T-05 now expects the identified track gone after 15 minutes, not 5; two association tests wait 700 s; `aura_chase_test` sets `deadAt`; `aura_lost_test` sets `cruiseAt` so no screen hold.

## UPDATE 2026-12-13: B-039, B-044, B-045 (details: `docs/CONTACT_TRACKING.md` section 26)
- **B-039 answer for the owner:** depth was already rate-limited on a leg (0.8 to 1.5 m/s) but jumped at the floor clamp, when a reacting sub went back to its leg, and after a time skip; speed on a leg is constant by design, but a reacting vessel went to flank at once. Both now change at believable rates (`sub_motion` in traffic.json: depth at the dive rate, speed 0.25 kt/s).
- **B-044:** a track that had a real fix is carried forward (dead reckoning) when its fix goes; the estimate replaces it only when better. `pos.worst` is the outer limit (flank at once): `ui` can draw the growing area as a ring of radius `err` (most probable) and an outer ring of `worst`. Icon dashed means "not a fresh fix", by design.
- **B-045:** `rec.sound` (and `c.notes[0]`) is the one sound line. `ui`: show `rec.sound` in the info box; do not add "WITH WINCH" for a natural sound (`rec.nature`). The box layout is `ui`'s.
- **Tests:** `tracking_test` B-039, B-044, B-045 checks.

## UPDATE 2026-12-13 (later): no drive hold, robust intercept, AURA ELT (section 27)
- **Super cruise engages at once** (hold removed, as the owner decided). `shipIntercept` is more robust (real chase speed with a 10 percent margin, battery limit, nearest-approach fallback). `playtest_1203_test` is back to "engages at once, no hold".
- **B-046 design: the ELT.** One mechanism: an AURA under 5 percent, or adrift, has `w.elt`; it surfaces and stops. `sim.eltBeacon` makes the place the AURA's last-known place (`w.known.beacon === true`) as soon as the ship can hear (link, LPI, or its own comms), and sends `aura-elt` (`via: 'ship'` at once, `via: 'uoa'` when late, Nicole's held line with bearing and range). **For `ui`:** draw an AURA with `w.elt` (or `w.known.beacon`) as a recovery marker (a beacon symbol at `w.known`), also on NAV and the AURA page; `w.dead` ones are adrift with the same beacon.
- **Tests:** `tracking_test` has the new B-028 check (engages at once) and the B-046 check.

## UPDATE 2026-12-19: AURA formation shapes built (B-068; `docs/FORMATIONS_PLAN.md`)
- Shapes screen, line abreast, trail, arrow; `s.auraShape` (saved in `navigation.auraShape`); research `aura-shapes` "Advanced AURA control" unlocks them. The shape box is at the bottom left of the AURA page's chart (tap to change shape; LOCKED until researched). `ui`: restyle freely (hit id `shape`); Story: the research text and Alex's one-line confirmation ("Formation: arrow") are mine, rewrite if wanted.
- Tests: `tracking_test` has 6 shape checks (research topic, locked state, cycle and save, trail layouts, abreast and arrow geometry, link cap, a dynamic trail run).
- **iPad test:** AURA page: tap the box (LOCKED, a line says why); in Science start "Advanced AURA control" (or set `mission.science.done` to include `aura-shapes` in the debug panel), then tap the box to cycle the four shapes while under way with 3 or 4 AURAs out; they take their places over a minute; stop the ship: they go to the picket.

## UPDATE 2026-12-20: distress call built (B-092 to B-094; `docs/DISTRESS_PLAN.md`, "Built")
- Nicole: *Send a distress call* (warning), then *for repairs* / *for defence* / *cancel*; *Release the helper*. `distress.js` holds the rules and her lines (`LINES`: Story to rewrite). One responder, comes alongside under 6 kt, one extra repair team (repairs only), 30 min, costs supplies on leaving, 60 min cooldown, the call alerts hostile ships.
- **For `ui`:** NAV tags the helper (`rec.assist`; done in `pxNav.js`, restyle freely); the Engineering page counts `teamCount()` teams (3 while alongside). A distress call/ helper status line on the Comms page is optional.
- **iPad test:** at periscope depth near a friendly ship (a CGC or a research ship) open Nicole's orders, Send a distress call, answer for repairs: she names the ship, bearing, range and ETA; slow below 6 kt; when it is alongside Engineering shows three team squares and a repair goes to its team; tell Nicole to release it: she reports the supplies it cost. Try with the masts down (she says so), and deep in the water (LPI: only submarines answer).

## How a contact becomes a track today (`traffic.js` `step()`)
1. **Who listens:** the ship, and each AURA the control link reaches. Each has a 50% range `R50 = base × size × loudness × gains × flow` (12 nm ship, 6 nm AURA). Gains: scan ×2, active ×2 (directed ×3), focused beam ×1.6 in / ×0.6 out, listen sweep ×2, decoys (`mask`) and a ship's own decoy (`hide`).
2. **Chance, not a wall:** `P = 1/(1+(d/R50)^6)`, nothing beyond 2×R50. A check every 5 s per ship and listener; heard until 2 checks in a row miss (`hears()`). An AURA within 0.5 nm (`AURA_CLOSE_NM`) always hears. Land between listener and contact hides it (sound, sight, AIS).
3. **Other senses:** AIS (`ais_nm`, needs the VHF mast; held 10 min after the mast goes under), eyes (`visual_nm` by size, ship shallower than 15 m), AURA camera within 2 nm.
4. **A fix:** AIS, a scan, a camera or eyes give a position at once (error 0, 0.1, 0.03, 0.05 nm). Two bearings at 20° or more give a triangulated fix (error grows with range / sin(angle)). One bearing gives no position; the ship's own TMA (`sonar.js tmaFix`) makes an estimate from the movement across the bearing.
5. **Identity** (`v.ident`): AIS, within 4 nm, AURA camera within 2 nm, hail, sensor sweep or scan. After 120 s unheard the name is only a "probable match" (`matchP`, falls with the time and with same-size ships near). The ship's file is saved in `world.known`.
6. **The contact list** (`sonar.js`): one memory per listener, each contact kept `LOST_S` = 120 s after it was last heard (marked `lost`, drawn grey). Sierra numbers (S1..) are given when a contact first appears, reused when it is dropped. The chart has its own 60 s memory (`chartShips`).

## What keeps or drops a track
- Kept while any listener, AIS, sight or a held ESM carrier has it. Dropped from the live list when nobody has it, from the list memory 120 s later, from the chart 60 s later. The Sierra number is freed with the list entry. The identity and "on file" stay with the ship, not the list.

## How position error grows
- **Heard live:** it does not grow with time. Bearing noise is fixed (about 1.5° bias plus a ±0.8° wobble), independent of own speed; a triangulated fix gets worse with range and with a shallow crossing angle; TMA gets better with cross-bearing movement and time (q 0.5 shows a position, 0.8 gives course and speed), and a lost TMA restarts after 5 min.
- **Lost (new, this session):** with a known course the last fix is carried forward at the ship's speed and the error grows at 0.3 × speed; otherwise the last place stays and the error grows at 1.2 × speed (see `docs/CONTACT_TRACKING.md` §8).

## B-007 (stationary at the surface: good ID and positions; at speed all lost)
Not one bug; three by-design effects add up, and one real gap:
1. **Own flow noise (by design, `docs/CONTACT_TRACKING.md` §1):** 1.0 up to 15 kt (so ordinary speeds up to 14 kt lose nothing; tested), falling to 0.4 at 100 kt. In super cruise a 12 nm ear is 4.8 nm, so everything beyond about 5 nm is lost (50 kt: 0.75, so 9 nm).
2. **The mast is pulled in above 8 kt** (`commsModel.js` `ANTS.mast.kt`), which closes the VHF gate: AIS ("good ID and positions") is held 10 minutes, then the contact must be heard by sonar (a bearing and no position, unless two listeners).
3. **Eyes need the ship shallower than 15 m** and super cruise goes deeper.
4. **Gap, fixed here:** a lost contact vanished from the chart after 60 s with a fixed-error position. It now keeps its place and a growing error (see above). Names are still kept 120 s (list) as before.
Position accuracy does **not** deteriorate with own speed while a contact is heard: the contact is dropped or kept by the detection chance.

## B-003 (ESM sweep order): done
Findings now appear as the arm passes their band (HF, VHF, UHF in turn) and true bearing. See `docs/CONTACT_TRACKING.md` §8.

## Where the code differs from `docs/CONTACT_TRACKING.md`
- Doc §1 says `flow` 0.4 at 100 kt for an AURA in super cruise: the code uses `flow_min` (same); both can be raised to 0.7 by the research items `ship-fast-ears` / `aura-fast-ears` (not in the doc).
- Doc says "a heard ship stays heard until 2 misses": true, but a miss beyond the 2×R50 cut-off drops at once.
- Doc §2 says the track is lost after 120 s "the same as the contact list's LOST time": true (`LOST_S` = `track_hold_s` = 120), but the CHART keeps 60 s (§ "On the charts"), so on the main display a contact is gone before its name is.
- `v.ident` is not cleared when the track is lost; it is only turned into "probable" when the ship is heard again after 120 s (`traffic.js` line ~299). A ship that is never heard again keeps `ident` in memory (harmless: it is not shown).
- Number reuse: doc §6 says the lowest free number; code agrees.
- TMA is not saved over a reload, and runs only for the Aqua Nova's own ears, not the AURAs'.
- `nd.js`/`pxNav.js` use `chartShips()`, `sonar.js` lists use `contactsFor()`: two memories (60 s and 120 s) of the same thing.

## Done (pushed to `tracking`)
Dead reckoning (owner decision of 2026-12-10): `traffic.js` `stalePos` (carries a fix forward on its course and speed; `DR_GROW`), `lostArea`, `matchP` and the re-hear gate use the same area; `tools/tracking_test.py` (a faded contact keeps moving on its last course and speed with growing error; a hit inside the area is the same track; a hit outside is a stranger).
`esmScan`/`esmFile` and progressive sweep (`commsModel.js`, `esmView.js`; MANUAL "ESM"); `staleGrowNm`/`stalePos`, used by `chartShips()` and `contactsFor()`; `tools/tracking_test.py` (stationary vs 14 kt vs super cruise, stale error, ESM order); `esm_test.py` made independent of real emitters; `docs/CONTACT_TRACKING.md` §8; MANUAL "A lost contact becomes a stale track".
Touched outside the owned files: `docs/MANUAL.md` (two small hunks), `tools/esm_test.py`.

## Needs the owner
**Answered 2026-12-10 and built (see `docs/CONTACT_TRACKING.md` §9):** 1 five minutes; 2 AIS fades; 3 association by dead reckoning, nearest wins; 4 the was-manoeuvring flag; 5 flow noise kept. Still open: 5 (UI) below, and widening the error near a leg's end (not asked).
1. **How long does a stale track live?** Now 120 s (list) and 60 s (chart). Proposal: both 5 minutes (with the name kept 120 s then "probable"), the stale mark drawn with its error ring. Real crews hold a track for minutes. It changes how crowded the chart gets.
2. **Should the mast be pulled in at 8 kt?** That is what ends AIS at speed. Option: AIS stays held for as long as the contact is inside AIS range after the mast is down (the ship still "knows" the last AIS fix as a stale track).
3. ~~Dead reckoning~~ **Decided by the owner (via the integration session, 2026-12-10) and built:** a faded contact is carried on its last course and speed, the error grows, a sensor hit inside the area re-acquires the same track, outside it is a stranger. Rule in `docs/CONTACT_TRACKING.md` §8. Open point: the stale mark should look different from a live one (`ui`: faded, with the error ring).
4. **Own flow noise at 15 to 100 kt.** Straight line to 0.4. Keep?
5. **UI (ui session):** draw the error ring for stale marks on `pxNav.js` (the old `nd.js` draws it already); show "STALE n s" on the contact card (`pxSnr.js`, `pxTac.js`).

## Known limits of the dead reckoning (asked by the owner, 2026-12-10)
- **Manoeuvring:** a ship that reacts to us (`v.dyn`) is not carried forward (the circle grows at 1.2 x speed). A ship on a leg that turns at the leg's end while unheard can be outside the area: a hit on it is then a stranger. Also `stalePos` reads `v.dyn` now, not as it was when the contact was lost (it uses the ship's true state). Proposal: capture course, speed and "was manoeuvring" at the moment of loss; widen the error near a leg end.
- **Several contacts close together:** tracks are keyed by the ship's true id, so tracks never swap; `matchP` only lowers the match chance for same-size ships heard inside the area ("others"; lost tracks are not counted). Real crews can mis-associate. Proposal (changes play, owner): when two same-class hits fall inside one area, the nearer to the carried-forward place keeps the track, the other is a stranger.
- No tests for either yet.

## Eyes, cameras, stores (owner, 2026-12-10): done, how I set it
- **Store everything:** `w.store` holds `cam:` and `brg:` records per ship (the AURA's own sonar bearings too); delivered over the existing AURA link (`sim.auraLink(w).ok`). See `docs/CONTACT_TRACKING.md` section 10. AURAs have no ESM/AIS in the game.
- **Ship's eyes:** `eyeHeightM` (mast ext minus depth, or the hull's 3 m minus depth) and `eyeNm` = clear-day range by size x `lightFactor` (0.25 night .. 1 noon), capped by the optical horizon of the eyes plus the target's height. Replaces the 15 m rule. I kept `visual_nm` (small craft 0: not seen by eye) as the clear-day range.
- **Mast sensors by height:** the VHF mast (AIS, VHF ESM) is limited to line of sight `vhfNm` (about 11 nm at 0.5 m up, 17 nm at 12 m). HF and UHF are not height-limited; not modelled: laser head, hails (`commsModel` `rangeOf`).
- **AURA camera:** surfaced = (clear-day range by size - 1 nm, floor 0.2) x light; underwater = water visibility (25 m lamps + up to 20 m x daylight at depth) x size, in 3D; no land. An AURA trailing a contact takes its depth and closes to 0.7 x camera range (`sim.trailDepth`, `sim.camStandoff`). "Reduce surface ranges by 1": I took it as 1 nm off the camera's surface range; the surfaced link has no range, so nothing else changed. Tell me if you meant something else.
- **Tests changed:** `sonar_test`, `sonar_modes_test`, `traffic_test` used the old 2 nm camera (AURAs placed 0.2 to 1 nm from a contact): they now put the AURA alongside. The "optical only (O)" track beside an AURA no longer happens: a camera sees tens of metres, inside the AURA's 0.5 nm close hearing.
- Time of day now matters for eyes and cameras: tests that depend on it set the clock.

## Needs the owner: bearing-line correlation (the gap I saw)
Every bearing line is tied to the ship's true id, so lines from the Aqua Nova and the AURAs always associate perfectly. With two or more contacts, real triangulation gives **ghost fixes** where lines from different listeners cross by accident, and the crew has to decide which lines belong together (from signal level, time, motion). **Question:** do you want the game to model this (lines are kept as lines until the crew, or the player, correlates them; wrong crossings give ghost marks that go away as the lines move), or keep today's perfect association? If yes, I would make a fix a separate step: a "correlate" test by bearing rate and signal strength (`sig`) with a chance of a wrong pairing when two contacts are near the same bearing.

## B-012: one contact record (done) and the field list for `ui`
Read `rec` (on a `contactsFor()` contact, `c.rec`; on a `chartShips()` entry, `a.rec`; built in `tablet/js/contactRecord.js`). Fields: `id`, `kind`, `src[]` (S sonar, A AIS, V visual, E ESM, C camera, R radar), `letter` (S, A, V, E, C, R, or M for more than one), `hasSonar` (use it for the SNR/AURA lists: show only contacts with `hasSonar`: S, or M with S), `ident`, `prob`, `icon {type: 'unknown'|'surface'|'sub'|'round'|'decoy', aff, faint}` (map `unknown` to the "?" mark; `faint` = dashed), `fix` ('bearing'|'fix'|'tma'), `pos {lat, lon, err}`|null, `vec {hdg, kt, kind}`|null (draw the vector line only when it is not null), `sig`, `stale`, `ageS`. Page-specific values stay on the contact (range, bearing from the page's centre).
- What I changed in `ui` files: `pxNav.js` one line (the mark now comes from `a.rec.icon`). `pxSnr.js` / `pxTac.js` already use `c.icon` (now `unknown` until identified; their `KIND` map falls back to the unknown mark): please check they draw it and add the `hasSonar` filter. `nd.js` (the old chart) still uses its own decision.
- **The owner's question (when is there a vector?):** only when a source gives a course (AIS, sight, camera, scan), TMA at q 0.8, or a track of fixes (3 minutes, moved 2.5 x the error). At 7.5 nm with three listeners the contact has a place (best crossing pair), no vector at first; a vector once it has moved for a few minutes. Also in the manual.
- The `O` letter is gone (V visual, C camera).

## Ghost fixes (owner answer, 2026-12-10): done; for `ui` and what changes in play
- **Rule:** `docs/CONTACT_TRACKING.md` section 13 (and the manual): lines from different listeners do not associate perfectly; ambiguous crossings are unconfirmed, the contact is bearing-only until a third bearing, an ID source or movement over time (TMA, a steady track of fixes) settles it.
- **For `ui` (how a ghost is flagged):** `ghostsFor()` in `sonar.js` returns the unconfirmed fixes, each a record `{ id: 'fix?:...', kind: 'unconfirmed', unconfirmed: true, icon: { type: 'unknown', aff: 'unknown', faint: true }, fix: 'unconfirmed', pos: { lat, lon, err }, vec: null, src: ['S'], letter: 'S', hasSonar: true, sig, by: [listener ids] }`. Draw them as a faint unknown mark with an error ring; never as a contact (no list row, not pickable). The game does not say which are real (the real crossing is among them while unconfirmed). On a contact, `rec.ambiguous === true` means its place is withheld (`rec.pos` null, `rec.fix` 'bearing'): draw its bearing line only. Stale marks and everything else are unchanged.
- **What changes how the game plays (owner to know):** with two or more contacts and two listeners, contacts have no place at first, until a third listener hears them, an AIS/sight/camera/scan identifies them, or TMA/track resolves them (a minute or two with some movement). The AURA auto-intercept (needs a place) and weapons (hit chance uses the place's error) wait for that. A lone contact or contacts only one listener hears are unchanged. TMA now matters more: moving across the bearings is the way to resolve.
- Not done: the ghosts are not saved (rebuilt every frame); the ghost between a contact and a listener's stored report (delivered late) is not modelled.

## Sound type and signal strength (owner suggestion, 2026-12-10): done
Section 14 of `docs/CONTACT_TRACKING.md`. Crossings of lines with different sound types (`soundType`: kind and size) or a signal strength that does not fit the crossing's range (`strengthFits`, tolerance `ghost_strength_tol`) are not ghosts and do not make a contact ambiguous, so most pairs of different contacts keep their places; only look-alike contacts stay in doubt. Effect on play: ghost fixes are rarer than section 13 alone suggests (the previous gameplay note, contacts losing their places, now applies mainly to similar ships). Test: `tools/tracking_test.py` ("sound type"). `ui` has nothing new to draw.

## Backlog work (docs/TRACKING_BACKLOG.md), 2026-12-10
- **Done:** T-01, T-04, T-17, T-18 (section 15), T-08 and the waterfall data layer (section 16: `sound.json`, `sound.js`, `btr.js`, `v.det`, `btrRows`, `btrTracks`, `lofarRow`, `tonalsHeard`).
- **For `ui`/`assets` (the waterfall pages):** read section 16 of `docs/CONTACT_TRACKING.md`. Tell me the bin counts, the row cadence and the frequency band you want (the concept art decides) and I will change `BTR` and `sound.json`. `ghostsFor()`, `rec` and the stale marks are as in the earlier sections.
- **Not started (waiting for owner decisions or the order):** T-02, T-03, T-05, T-07, T-09, T-10, T-13; T-06 (the layer and weather: only the ambient floor is in); T-19, T-20; T-14 is `bugs`'; T-15 `ui`'; T-16 waits.

## Backlog groups A, B and C (2026-12-10): all pushed
See `docs/CONTACT_TRACKING.md` sections 17 (T-02, T-03, T-05), 18 (T-07, T-10) and 19 (T-09, T-13). Left: T-19 (late bearings that triangulate), T-20 (an AURA with ESM or AIS: a decision), T-06's layer and weather (waits for `mapping`), the display work (`ui`), T-14 (`bugs`), T-16 (assets). **Needs from `ui`:** taps for mark, link, split and the why-lost line; `rec.mismatch`, `rec.active`, `rec.probable`, `rec.nature`, `rec.mark`, `rec.why`, `ownNoise()` to display. **Needs from story:** the Alex lines and mission hooks listed in sections 18 and 19.

## Answers to `ui` (WTRFL page), 2026-12-10: done
See section 20 of `docs/CONTACT_TRACKING.md`. Field names: `btrRows(id, n, step).hdgs`; `lofarRows(listener, bearing, n, width)`; `desc` in `sound.json` and `descOf(v)`; installations are in `btrRows` and `lofarRow`; `rec.stored`, `rec.delivered`, `rec.late` (also on the contact and the chart entry) and `auraStores()`. A coarser row for long spans: use `step`.

## For story and for the integration session (2026-12-10)
- **Story's wording is in:** 'TRACKS SPLIT', 'NO VISUAL: MAST DOWN'. **`natureNotes`** in `data/gen/phrases.json` (keys `whale`, `rain squall`, `ice`, `seabed`; a string or a list) appended to Alex's natural-sound line.
- **The waterfall requests from `ui` are done** (heading per BTR row `hdgs`, `lofarRows`, memory and `step`, `desc` per kind, installations, `stored`/`delivered`/`late`): see section 20 of `docs/CONTACT_TRACKING.md`. T-19 is done (section 21). T-20 (AURA ESM and AIS at the surface) is next.

## T-20 (AURA AIS and ESM at the surface): done
Section 22 of `docs/CONTACT_TRACKING.md`. For `ui`: an AURA's AIS or ESM source is flagged on the record: `rec.src` has `A` or `E`; `rec.srcBy` (`{ A: [aura n], E: [aura n], ... }`) says who holds it; show it as coming from the AURA.

## Test
`python3 tools/run_all.py contact sonar esm traffic track` (6 tests, 42 s: all ok). Full `python3 tools/run_all.py` before pushing: see below.

## B-010 and B-011 (from the integration session, 2026-12-10): done
- **B-010:** see `docs/CONTACT_TRACKING.md` section 10. Link used: `sim.auraLink(w)`: `raw` (10 nm or a relay) is the live feed; stored reports are sent when `.ok` (raw, LPI 25 nm, or surfaced). Reports are stored on the AURA (`w.store`, saved) with their time; on delivery `traffic.deliverReport` carries the position forward by dead reckoning, ignores it if the track has newer data, drops it past 5 minutes, and the identity always carries over. The cap on traffic now keeps ships nearest any listener. Test: `tools/tracking_test.py` (no link, a minute passes, link back: delay about 60 s shown in `report.delayS` and the `aura-report` event; an older report does not move the track).
- **B-011 (for `ui`):** the field is **`sig`** (0..1). On a contact from `contactsFor()` (`c.sig`), on each active ship (`traffic.active[i].sig`, `chartShips()[i].sig`) and on each bearing line (`lines[i].sig`). Suggested: line brightness and length = `sig`, fading with `c.age`/`ageS` once the contact is lost. 0.5 means "heard at its 50% range".
- **Not done:** sonar bearings from an unlinked AURA are not stored (only camera sightings). The UI for `report` ("4 MIN OLD") is for `ui`.
