# Contact tracking: detection chance, tracks and signatures

Decided by the owner on 2026-11-25. The code is in `tablet/js/traffic.js` (detection, tracks), `tablet/js/sonar.js` (contact list, auto-intercept) and `data/world/traffic.json` (`sensing`, the numbers). This applies to ships. Fixed installations are unchanged.

## Why
Before this change, sonar had a hard edge: a ship was heard inside its range and never outside it. Once a ship was identified, its name stayed with it for good, so a ship that came back after hours out of contact still had its name. The owner called this magic. Now a name belongs to a **track**, and keeping a track depends on chance and time.

## 1. Detection is a chance, not a wall
Each listener (the Aqua Nova, each AURA) has a **50% range** for each ship:

```
R50 = base × size × loudness × sweep × flow
```
- `base`: 12 nm for the Aqua Nova (1 nm with the sonar off), 6 nm for an AURA.
- `size`: 0.6, 0.8, 1.0 or 1.2 by size class (small boat to large ship).
- `loudness`: 0.8 + (ship speed, up to 20 kt) / 50, so 0.8 to 1.2.
- `sweep`: 2 during an SNR sweep or scan on that listener, else 1.
- `flow`: the listener's own flow noise. The Aqua Nova is quiet at normal speeds: **1.0 up to 15 kt** (its top normal speed is 14 kt). Above 15 kt, which means super cruise, it falls in a straight line to **0.4 at 100 kt**. Sample values: 50 kt is about 0.75, 100 kt is 0.4. An AURA in super cruise uses 0.4.

The chance of hearing the ship on one check:

```
P = 1 / (1 + (d / R50)^6)        d = distance to the ship
```
| d / R50 | 0.5 | 0.7 | 0.85 | 1.0 | 1.2 | 1.4 | 2.0 or more |
|---|---|---|---|---|---|---|---|
| P | 98% | 90% | 73% | 50% | 25% | 12% | 0 (cut off) |

- A check runs every **5 game seconds** for each ship and listener (`check_s`).
- A heard ship stays heard until **2 checks in a row** miss (`drop_misses`), so a contact at the edge fades in and out, without flicker.
- AIS and sight are unchanged: certain inside their ranges.

## 2. The name belongs to the track
- A **track** is held while any listener hears the ship (or AIS or sight has it). While the track is held, its identity stays.
- When nothing has heard the ship for **120 s** (`track_hold_s`, the same as the contact list's LOST time), the track is lost. The game remembers where and when it was last heard.

## 3. Picking a track up again: a match chance, not a certainty
If a ship that was identified is heard again after its track was lost, the crew compares it with what they remember:

```
R     = 0.5 nm + (ship top speed × hours since last heard)      the circle it could be in by now
Pmatch = previous × 1 / (1 + (R / 5 nm)^2) / (1 + others)
```
- `others`: other ships of the same size class that are heard inside that circle. Each one makes the match less sure.
- `previous`: 1 for an identified track, or the match chance it already had if it was only probable (uncertainty adds up).
- The top speed is 1.2 × the ship's speed (the speed of a ship that reacts).
- Examples for a 10 kt ship with no other ships nearby: after 5 min about 92%, after 15 min about 67%, after 30 min about 37%, after 1 h about 14%, after 2 h about 4%.

What the player sees:
- **Pmatch 25% or more:** "Probable: MV Sea Hawk (73%)". The icon and the side stay *unknown* until it is confirmed.
- **Below 25%:** "Unidentified contact".
- A probable match **is not an identification**. Mission objectives do not count it, and the hostile warnings do not name it.

A confirmed identification (see below) clears "Probable".

## 4. Certain identification (unchanged)
- AIS (it says who it is).
- ~~Within 4 nm of the Aqua Nova~~ (changed 2026-12-10, T-01: see section 15).
- An AURA camera within 2 nm.
- A ship that answers a hail.
- A sensor sweep (Sensors station, 20 s) or a scan (SNR page).

## 5. Signature on file
Once a ship has been identified, its acoustic **signature is on file** for the rest of the game, and it is saved.
- A sensor sweep reaches **12 nm** instead of 8 nm for a ship on file (`sweep_nm_known`).
- The AURA auto-intercept does not chase a ship on file. Sweep it, or send an AURA by hand.
- The contact card says "Signature on file".

## Saving and reloading
The traffic is rebuilt from the world seed on each load. `world.known` holds, for each ship on file: the time it was last heard, where it was, and whether its track was identified (1) or probable (the match chance). After a reload the track picks up where it was: if it is heard again within 120 s of that time, it keeps its name; if not, section 3 applies. Old saves (a plain list of ids) load as "on file" with no live track.

## Tests
`traffic_test.py`: the detection curve, flow noise in super cruise, a held track keeping its name, the match chance after time out of contact, signature-on-file sweep range, and the reload. Tests that need the old fixed edges set `traffic.rand = () => 0.5` (so a ship is heard exactly when P > 50%, which is inside R50), `check_s = 0` and `drop_misses = 1`.

## On the charts (2026-11-26)
- **One bearing line per unfixed contact**: the ship's own bearing when it hears it, else the first AURA's. The yellow "?" marker sits **on** the line (where it crosses 80% of the chart radius, kept inside the chart) with the bearing beside it.
- **Chart memory**: a contact heard in the last 60 game seconds (`CHART_HOLD_S`, `traffic.chartShips()`) stays on the chart, faded, at its last bearing or fix, so contacts at the edge of range do not blink. The contact lists (SONAR page) keep their own 120 s memory as before.
- Test: `sonar_test.py` ("chart memory").

## 6. Track designations (owner, 2026-11-29)
Real crews give each new contact a designation by sensor: **Sierra** for sonar (S1, S2, ...), Victor for visual, and Master once sensors agree; numbers are not reused on a patrol, and each track keeps its history (bearings over time, classification, a solution). The game does the Sierra part (`sonar.js`: `assignTrack`, `noteTrack`, `desigOf`, `trackLog`; saved in `progress.tracks`):
- **One shared file, letter by sensor (owner, 2026-12-03):** the ship and every AURA share the file (keyed by contact id; inside, `T.cur[id]` holds 'S' + number). `sensorLetter(id)` gives the letter shown (`sensorsOf(a)` lists the sensors): S sonar, O optical (traffic.js `a.opt`: the AURA whose camera sees it, or 'ship' for eyes near the surface), A AIS, E ESM (a carrier found by a comms Scan: commsModel `scan()` calls `esmFound`, which sets `v.esmUntil` 600 s ahead; such a ship is `shown`), R radar (`a.radar`, not built), M two or more. AIS-, ESM- and radar-held ships enter the file through the ship as listener (owner, 2026-12-03). Numbers are reused on purpose (lowest free), so a contact going in and out of range does not spam new numbers. `desigOf` and `trackLog` show the letter; the number never changes with it. A contact seen only by a camera now enters the file (sonar.js step: a line from the viewer). Charted places in contacts.js have no letter any more.
- Every new sonar contact gets the lowest number no contact on the screen holds. A number comes free when its contact is dropped (owner, 2026-11-30).
- A contact regained while its identity holds (identified, or a probable match from section 3) keeps its number ("S7 REGAINED"); a stranger gets a new one.
- Notices: "NEW CONTACT S7" / "S7 FADED" / "S7 REGAINED", the bearing on a second line (bridge only). The contact list, the info box and Alex's reports show the number.
- The **track log** (TRACK LOG on the SNR page) keeps the last 40 tracks: first and last heard, last bearing, range fixed or bearing only, and a bearing a minute (last 12).
- **Target Motion Analysis** (owner, 2026-11-29; `sonar.js` `tmaFix`, `tmaFor`): a game model driven by the real geometry. For a bearing-only ship heard by the Aqua Nova, the ship's own movement across the line of bearing is summed (`base`, nm). Quality q = min(0.95, max(1 − e^(−base / (0.25 × range)), 0.35 × min(1, t/600 s)) × (0.5 + 0.5 × min(1, t/120 s))). From q 0.5 a position along the bearing at range × (1 + 0.6 × bias × (1 − q) / 0.5), bias fixed per contact in −1..1, error ring range × 0.5 × (1 − q) (at least 0.15 nm); course and speed from q 0.8. Lost 5 minutes: the solution starts again. A real fix replaces it. Event `tma-solution` (notice "S7 SOLUTION / RANGE ABOUT N NM"). Not saved over a reload.

## 7. Sonar modes (owner, 2026-11-29)
`sim.js` (`s.beam`, `s.listen`, `s.mapping`, `sim.inBeam`, `sim.setBeam`, `sim.startListen`, `sim.setMapping`), `traffic.js` (gains, ping reactions), `sonarView.js` (controls, wedge, tap to aim).
- Passive focused beam (40° wide): ×1.6 inside, ×0.6 outside (`FOCUS_IN`, `FOCUS_OUT`).
- Listen sweep: a beam turning from north at 10°/s; a bearing it has passed is heard ×2 until the sweep ends.
- Active all round: ×2 once the ripple has passed (`ACTIVE_GAIN`). Directed ping (active with a beam): ×3 inside the beam (`DIRECTED_GAIN`); only ships inside the beam hear it, out to 1.25× the usual reaction ranges.
- Mapping sonar: charts 4 nm while the sonar is on and `s.mapping` is on (+2 power). Full map sweep: 8 nm, +30 power, and loud (`map-sweep` event: the same reactions as an all-round ping).

## 8. Stale tracks and the ESM sweep (tracking session, 2026-12-10)
- **Dead reckoning (owner, 2026-12-10, B-007): the rule.** A contact that fades is **carried forward** on its **last known course and speed**, and the **uncertainty around it grows with time**. If any sensor picks the contact up **inside that area**, the hit **updates the same track** (same designation, a probable match, the identity back once confirmed); a hit **outside** the area is a **stranger** (a new track). Details: the course is known only if the last fix had one (AIS, a scan, a camera, sight: `pos.hdg`); then the position moves along it at the ship's speed and the error grows at `DR_GROW` = 0.3 × speed. With no course (bearing fixes, a ship that was reacting to us, `v.dyn`) the last place stays and the error grows at the top speed, 1.2 × speed. The same area is the match circle of section 3 (`traffic.js` `lostArea`, `matchP`, the gate in `step()`). Not carried over a reload (`world.known` has no course). Dead reckoning ignores land and a turn at the end of the leg: the error ring is what covers them.
- **A lost ship is a stale track** (B-007). Its last place stays (lists: `LOST_S` 120 s; chart: `CHART_HOLD_S` 60 s) and the error around it grows at the ship's top speed, 1.2 × its speed (`traffic.js` `staleGrowNm`, `stalePos`; used by `chartShips()` and `sonar.js` `contactsFor`). The stale entry carries `ageS` (chart) and `pos.stale`. Bearing-only tracks keep their last bearing and line.
- **ESM sweep order** (B-003). `commsModel.js` `esmScan(bands)` works out what a sweep finds; `esmFile(bands, entries, closed, final, all)` files some of it. `esmView.js` stamps each finding with the time the arm reaches it: the arm turns once per band (HF, VHF, UHF), at true bearing = 360 × progress, so a finding is filed at `from + dur × (band index + bearing / 360) / bands`. At the end, what the swept bands held before and did not find again is dropped. `esmSweep(bands)` is the all-at-once version (kept).
- Test: `tools/tracking_test.py`.

## 9. Owner decisions, 2026-12-10 (built)
1. **A stale track lives 5 minutes**, on the lists and on the chart (`sensing.stale_hold_s` = 300; `LOST_S`, `CHART_HOLD_S`). The name still drops to "probable" after `track_hold_s` = 120 s.
2. **A lost AIS position fades like any lost sensor source:** AIS is held `sensing.ais_hold_s` = 30 s after the mast goes under (a grace, so a wave does not blink it), then the contact is a stale, dead-reckoned track (AIS gave its course and speed). It was 10 minutes of certainty.
3. **Association by dead reckoning:** when a ship is heard again after `track_hold_s`, its old track fits it only if it is inside the carried-forward area, and only if no other ship of the same size class (already heard, this frame or the last) is nearer to the carried-forward place and also inside the area. The nearer ship keeps the track; the other is a stranger. A track still belongs to its own ship (tracks never swap); the first ship heard may take it before a nearer one is heard (not modelled).
4. **"Was manoeuvring":** the contact records whether the ship was reacting to us (`v.dyn`) when it was last held (`man`). Such a ship is not carried forward: its last place stays and the error grows at 1.2 x its speed.
5. **Own flow noise:** unchanged. The ship's profile is a straight line from 1.0 at 15 kt to 0.4 at 100 kt; an AURA in super cruise has a flat 0.4 (and 1 otherwise). The research items `ship-fast-ears` and `aura-fast-ears` raise the floor to 0.7.

## 10. What an AURA gathers: pooled only over a link (owner, 2026-12-10, B-010) and signal strength (B-011)
**Rule.** What an AURA senses reaches the Aqua Nova's picture (the one track list every page reads: NAV, SNR, AURA pages) only while there is a link between them. Without a link the AURA **stores** what it learned, each report with the time it was gathered, and **sends it when the link is back**. A report is never a fresh sighting at the time of delivery:
- The **identity carries over** (`v.ident`, the track gets its Sierra number and a "NEW CONTACT" notice if it had none).
- The **position is a fix from then**: it becomes the track's last known place at its own time (`heardAt` = when it was gathered) and is carried forward to now by dead reckoning (§8) with the error growing. It shows as a stale track (grey on the lists, faded on the charts) until a live sensor hears it.
- It is **ignored** (identity only) if the track already has newer data (`heardAt` is later than the report), and it is **not drawn** if it is older than the stale memory (5 minutes).
- The contact carries `report: { by, at, delayS }` and the event `aura-report { aura, id, desig, name, delayS, applied: 'carried' | 'older' | 'expired' }` is sent, so the page can say how old it is.

**The link used** is the game's existing AURA link, `sim.auraLink(w)` (sim.js): the control link (`raw`) is the live feed (the AURA's ears and camera feed the track in real time); stored reports are sent when `auraLink(w).ok`, which also counts LPI (the quiet acoustic link, 25 nm) and an AURA that has surfaced with the ship listening. Range and relays are the existing model (`AURA_LINK_NM` 10 nm, a relay AURA extends it).

**What is stored (owner, 2026-12-10: everything an AURA collects while unlinked):** `w.store` (saved with the AURA) holds, per ship and kind, the newest record with its time: camera sightings (`cam:<id>`: identity, position, course, speed) and the sonar bearings the AURA's own sonar hears (`brg:<id>`: its position then, the bearing, the signal strength). A delivered bearing is a bearing-only stale contact at its own time (a line from where the AURA was, with its age); it carries no identity, no position, and it is not shown if the ship already holds anything newer. AURAs have no ESM or AIS in the game today; the store is by kind, so those would be added the same way.

**Where it was dropped before:** (1) a camera identification made without a link was applied only to a ship in the current active list when the AURA relinked, with no position at all; (2) the ship cap (16) kept the ships nearest the *Aqua Nova*, so a contact an AURA was looking at far out could be cut in a busy sea (the cap now keeps the ships nearest any listener).

**Signal strength (B-011).** Each contact carries `sig`, 0 to 1: the chance that the listener hears it on a check (`detectP`: about 0.5 at its 50% range, near 1 close in, 0 beyond twice the range); AIS, sight and a camera count as 1. `a.sig` is the strongest of the listeners; each bearing line has its own `sig` (`a.lines[i].sig`); the contact list entries (`contactsFor`) carry `sig` of the line they were last heard on. A lost contact keeps its last `sig`; the display should dim it with the age (`age` or `ageS`).

## 11. Eyes, cameras and the radio horizon (owner, 2026-12-10)
Numbers in `data/world/traffic.json` `sensing`; code in `traffic.js` (`eyeNm`, `camNm`, `vhfNm`, `lightFactor`); daylight in `daylight.js` (shared with `snow.js`).
- **Light:** `lightFactor` = 0.25 at night (nav lights only) up to 1 at midday (`night_floor`, `daylight(clock)`).
- **The Aqua Nova's eyes** (replace the plain "ship shallower than 15 m" rule): the height of her eyes above the water is the raised mast (`ants.mast.ext` less the depth of her keel) or the hull at the surface (`hull_eye_m` = 3 m less depth), nothing once both are under (`eyeHeightM`). Range by size = the clear-day range (`visual_nm`: 0, 2.5, 3.5, 5 nm; small craft are not seen by eye) x the light, never beyond the optical horizon of her eyes plus the target's height (`target_h_m`; horizon 2.07 x sqrt(h) nm). A submarine below 15 m is still not seen.
- **The VHF mast** (AIS and VHF emitters on the ESM): line of sight from the mast to a ship's antenna (`ais_antenna_m` 15 m): 2.2 x (sqrt(mast height above water, at least 0.5 m) + sqrt(15)) nm, at most `ais_nm`: about 11 nm with the mast just out, 17 nm with 12 m. HF (skywave) and UHF (the buoy, a satellite) are not height-limited; the laser head and the other mast sensors are not modelled yet.
- **An AURA's camera** (`camNm`, `camSees`): not a telescope, and it cannot see through land (`landBetween`). **Surfaced** (low in the water, not made for it): the clear-day range by size (`aura_cam_air_nm`: 1.0, 1.5, 2.0, 2.5 nm) **less `aura_surface_cut_nm` = 1 nm** (not below `aura_cam_min_nm` = 0.2 nm) x the light. **Underwater:** the water's visibility, `aura_cam_water_m` 25 m (its lamps) plus `aura_cam_water_day_m` 20 m x the daylight that reaches its depth (e^(-depth/60)), x the hull-size factor (`aura_cam_size`), measured in 3D: its depth against the contact's (a surface ship's draught / 2). About 20 to 70 m.
- **Chasing:** an AURA investigating a contact takes the contact's depth (`sim.trailDepth`) and closes to 0.7 x its camera range, at most 1 nm (`sim.camStandoff`), so it can identify.
- **Surface ranges changed:** the only AURA range that applies at the surface is the camera (reduced by 1 nm as above). The link of a surfaced AURA has no range limit (it needs the ship at periscope depth, `shipHearsSurface`), so there was nothing to reduce there.

## 12. One contact record (owner, 2026-12-10, B-012)
The pages used to build their own picture of a contact: the SNR and AURA pages from `sonar.js` `contactsFor()` (an unidentified contact was drawn as a **surface ship**), the NAV chart from `traffic.js` `chartShips()` (an unidentified contact with a fix was drawn as **unknown**, and a TMA estimate existed only on the SNR page). The owner saw the same contact as an orange circle with a dot on SNR and a dashed orange "?" on NAV.

Now there is one record, built in one place (`tablet/js/contactRecord.js`), carried as `rec` on every `contactsFor()` contact and every `chartShips()` entry:
`src[]` (S sonar, A AIS, V visual = the Aqua Nova's eyes, E ESM, C camera = an AURA's, R radar), `letter` (the one source, or M for more than one), `hasSonar` (S, or M containing S: the SNR page lists only these), `ident`, `prob`, `icon { type: 'unknown' | 'surface' | 'sub' | 'round' | 'decoy', aff, faint }` (type is `unknown` until identified), `fix` (`bearing` | `fix` | `tma`), `pos { lat, lon, err }` or null, `vec { hdg, kt, kind: 'sensor' | 'tma' | 'track' }` or null, `sig`, `stale`, `ageS`. `contactsFor` takes the live identity from the track, not from the moment it was last heard, and a live contact's place from the traffic entry; the NAV chart takes the TMA estimate (`traffic.tmaOf`) and the track vector (`traffic.trackOf`) from `sonar.js`. The letters V and C replace O.

**When is there a vector?** (answer to the owner) Only when something gives a course: AIS, sight or a camera or a scan (a course at once), TMA at q 0.8 (course and speed), or a track of fixes (`sonar.js` `trackOf`: the average of the first and last three fixes, at least 3 minutes apart, the contact moved at least 2.5 x the mean fix error). A bearing alone, or a fix from two bearings, has none. A contact heard by three listeners at 7.5 nm has a place (the best crossing pair) but no vector until it has moved or TMA has solved.

## 13. Ghost fixes: bearing lines do not associate perfectly (owner, 2026-12-10)
**Rule.** Lines from different listeners (the Aqua Nova and each AURA) do not know which contact they belong to. With two or more contacts and two listeners, every pair of lines from different listeners crosses somewhere, and only some of the crossings are real; the others are **ghost fixes**. The game never says which crossing is which. Playable by design: a ghost is only ever a faint, unconfirmed fix, never a contact.
- **Unconfirmed contact.** A contact whose place is only a crossing of bearings, and which has a line that could also cross another unconfirmed contact's line, has **no place** (it is a bearing only, `rec.ambiguous`, `rec.fix` 'bearing') until it is resolved. A contact held by AIS, sight, a camera or a scan has its place from that source and is never ambiguous.
- **Unconfirmed fixes** (`traffic.ghosts`, `sonar.js` `ghostsFor()`): every crossing of lines from different listeners that could be a contact, the real one included, listed with `unconfirmed: true`, `fix: 'unconfirmed'`, `icon { type: 'unknown', aff: 'unknown', faint: true }`, `pos`, `by` (the two listeners), `sig`. They are not contacts: they cannot be picked, scanned or sent to. At most 8.
- **How it is resolved** (all of these also drop the ghosts): (1) **a third bearing** through the crossing (three lines of one contact concur: `ghost_confirm_deg` 4 degrees or the fix's error, whichever is larger); (2) **an ID source**: AIS, sight, a camera or a scan gives the place directly; (3) **movement over time**: the contact's TMA estimate agrees with the crossing (within 1.5 x the larger error), or its track of fixes is steady (a vector at most `ghost_max_kt` 35 kt: a ghost's crossing jumps about, a ship's does not). A confirmed contact stays confirmed for `ghost_hold_s` 60 s.
- **How a ghost is dropped:** a line of it is explained by a confirmed fix (a confirmed contact cannot make a ghost with its own line, and settling one contact can settle the other); a third listener that should hear something there (within half its range) has no line through it (`ghost_confirm_deg` x 2); the eyes see nothing there (at the surface, inside eyes range); it moves faster than `ghost_max_kt`. Crossings farther than `ghost_max_nm` 18 are ignored.
- **What changes in play** (handoff): with two contacts and two listeners no contact has a place at first. A lone contact, or contacts only one listener hears, are unchanged. The AURA auto-intercept (needs a place) and a weapon's hit chance (the place's error) wait for the contact to be resolved. A third AURA or the ship's own movement (TMA) resolves it within a minute or two.
- Test: `tools/tracking_test.py` ("ghost fixes").

## 14. Sound type and signal strength narrow the ghosts (owner, 2026-12-10)
The crew classes each line by its **sound type** (screw ID: the contact's kind and size, `traffic.js` `soundType`) and knows its **signal strength** (`sig`). A crossing of two lines is **not** a possible ghost when (1) the lines have **different sound types** (a cargo ship's screw and a trawler's are not one contact), or (2) the **signal strength does not fit** one contact at that crossing (`strengthFits`: each line's `sig` should be within `ghost_strength_tol` = 0.35 of the detection chance predicted from its distance to the crossing and the listener's range for that size). Such crossings are never listed and do not make a contact ambiguous. Only contacts with the **same sound type and similar strengths** stay ambiguous (two cargo ships of one size), and are settled as in section 13. A real crossing is never rejected by these tests (only the false ones are), so a contact's own lines are never discarded.

## 15. Backlog group 1 (2026-12-10): T-01, T-04, T-17, T-18
- **T-01 identification is no longer "being near".** A ship is identified by AIS, a camera (`camSees`), sight (the Aqua Nova's eyes, inside `ident_nm` = 4 nm), or **by ear**: a listener within `ident_nm` of it that hears its screw clearly (`sig` at least `ident_min_sig` = 0.5) classes its sound type. At night, submerged, with the sonar off, a ship 3 nm away is not identified. A hail answered, a scan and a sensor sweep are unchanged.
- **T-04 bearing error follows the signal.** The bearing noise is scaled by `bearing_floor` (0.5) + `bearing_span` (1.5) x (1 - `sig`), so a strong, close contact is about 3 times better than a weak, far one; an AURA's small array is `bearing_aura_k` = 1.5 times worse than the ship's. The triangulated fix's error follows the lines' noise (`nf`).
- **T-17 detection is reproducible.** The chance of a check is seeded from the world seed, the vessel, the listener and the time slot (`traffic.js` `seededU`): reloading gives the same sea and the same chance. Tests that set `traffic.rand` keep working.
- **T-18 height on the mast.** The VHF hail range follows the mast height like AIS and the VHF ESM (`vhfNm`). The laser head is a link to a relay, not a range, so it is unchanged; HF and UHF are not height-limited.
- **For the waterfall (T-11):** `v.det[listener]` now holds `{ P, d, R, snr, brg }` for every vessel in the bubble, heard or not (`snr` in dB, 0 at the 50% range; `brg` the noisy bearing).

## 16. Sound specs and the waterfall data layer (backlog T-08, T-11/T-12 data; 2026-12-10)
No display yet (the `ui` and `assets` sessions design it from the owner's concept art); this is the data they read. Nothing here changes how the game plays.
- **`data/world/sound.json` and `tablet/js/sound.js` (T-08).** One spec per vessel kind: screws, blades, shaft rpm at a reference speed (`rpm_ref` at `kt_ref`; the shaft rate is rpm / 60 and rises with speed), the cavitation speed `cav_kt`, fixed machinery lines `[Hz, level]`, and a broadband hump `[Hz, width, level]`. `tonalsOf(v, kt)` gives the lines (shaft, blade harmonics 1 to 3, machinery) scaled by the vessel's `quiet`; `broadbandOf`; `shaftHz`; `speedFromShaft` (a speed estimate from a shaft line, for a vessel's sound type). A MAKO and a decoy have their own specs.
- **`v.det[listener]` (traffic.js)**: `{ P, d, R, snr, brg }` for every vessel in the bubble, every step, heard or not: the chance of hearing it, the distance, the listener's 50% range, the signal-to-noise in dB (0 at the 50% range; `30 log10(R / d)`) and the noisy bearing.
- **`tablet/js/btr.js`** (fed from `sonar.js` `step()`, `sampleBtr`):
  - `btrRows(listener, n)` gives `{ bins: 180, dt: 5, rows: [Float32Array(180)], times, gaps }`, oldest first: 2 degrees a bin over true bearing (north up), a row every 5 game seconds, 120 rows (`BTR`). A row is the ambient floor (`ambientFloor`: the sea state, and the listener's own flow noise: the ship at speed, an AURA in super cruise) plus a Gaussian lump at each vessel's bearing (width 2.5 bins for the ship, 4 for an AURA) with height from its signal-to-noise (`energyOf`: 0 dB is a third, 30 dB full); vessels below the threshold still show, faintly. A time skip is flagged in `gaps`, not interpolated. Not saved.
  - `btrTracks(listener)` (in `sonar.js`) gives `[{ id, desig, letter, samples: [[t, brg, sig], ...] }]`: a bearing every 5 s for each contact with a good chance of being heard, 120 samples.
  - `lofarRow(listener, bearing, width)` gives `{ row: Float32Array(256) over 0 to 500 Hz, fmax, tonals }` for one beam now: the floor, the broadband hump and the tonals of each vessel inside the beam (shifted a little by its radial speed), and the own ship's flow noise and mains hum. `tonalsHeard(listener, bearing, width)` lists the lines picked out (strongest first) with a speed estimate from a shaft line (about 10 percent off).
- Installations (mines, platforms, colonies) are not in the waterfall yet. The bin counts and cadence are in `BTR` and `sound.json` so the display can ask for other values.

## 17. Backlog group A: T-02, T-03, T-05 (2026-12-10; the owner said yes to all four decisions)
- **T-02 an active ping gives a range.** When a listener's sonar is active and the ripple has passed a vessel it hears, the echo gives the range as well as the bearing: a **single-listener fix** (`traffic.js`: `activeFix`, `ear.ping`), error about `0.01 x range + 0.02 x range x the line's noise` (at least 0.04 nm), taken when it is better than a crossing of bearings. It is a place from its own source: never ambiguous (ghost fixes), `rec.active`. The price is unchanged: everyone who hears the ping learns you are there (the ping reactions). Passive, a lone listener still gives a bearing only.
- **T-03 TMA is more real.** (1) It breaks when the target turns more than 20 degrees or changes speed by 30 percent (`TMA_TURN_DEG`, `TMA_SPEED_FRAC`): three quarters of the built baseline and time are lost, the solution starts to build again, and the event `tma-broken` is sent. (2) A weak signal slows it (quality x 0.5 to 1 by `sig`) and widens the range error. (3) Any listener builds its own TMA from its own movement across the line (an AURA too, not only the ship): the contact shows the best of them (`tmaFor`, `traffic.tmaOf`).
- **T-05 one picture of a contact.** The three structures stay (the traffic entry, the per-listener memory that says who heard what, the chart memory), but they now agree: the same stale place and error (dead reckoning, section 8), the same five-minute lifetime, one shared record `rec` (section 12). The fix for what disagreed: the sonar step ran **before** the traffic step in every frame (a module-load order accident), so the lists were one frame behind the chart; the traffic step now runs first (`sim.afterStep.unshift`). A consistency test guards it. A full merge into one store was not done: the per-listener memory is needed for who heard it and from where, and merging it would risk every page for no player gain.

## 18. Backlog group B: T-07 and T-10 (2026-12-10)
- **T-07 you are audible too.** (A part existed: `cruise-noise`, a noisy super cruise over 30 kt, and the ping reactions, `traffic.js`.) Now every hostile vessel listens for the Aqua Nova all the time. Her radiated noise (`ownNoise`, 0 to 2) is `own_noise_base` 0.15 at rest (the hotel load), rising with the square of her speed to 0.65 at 14 kt, and from 0.65 to 2.0 across super cruise (15 to 100 kt; halved by the quiet-cruise research). A hostile hears her out to `ear_nm` by its kind (navy submarine 14, navy 12, patrol 8, raider 7, poacher 5, other 6) x her noise; the chance falls with the same curve as everything else (`detectP`), checked once a time slot (seeded). A hostile that hears her reacts as to a ping: a poacher runs, another turns to look, and Alex says so when she is identified and on the sonar ("WE ARE HEARD"). Quiet and slow, nobody hears her at a few miles; at 14 kt a navy ship 6 nm off does; in super cruise far further. Neutral ships do not react. `ownNoise()` is exported for a display of the ship's own noise.
- **T-10 AIS can lie.** Some dark vessels (raider, smuggler, dredger: half of them, decided by a hash, so the world and its random draws do not change) broadcast the AIS of an honest merchant or trawler (`ais_spoof` in `traffic.json`, `v.aisFake`). While only AIS has told us who she is she shows as that ship (name, class, a neutral side) on every page (`declaredAs`, `idName`; the shared record's class). When her screw is heard clearly within 10 nm and nothing real has identified her, Alex says her AIS does not match what he hears (`ais-mismatch`, `rec.mismatch`, "AIS DOES NOT MATCH"). A **real** source reveals her (`v.identReal`: sight inside 4 nm, an AURA's camera, her screw classed at a clear signal within 4 nm, a scan or a sensor sweep): then she is who she is, hostile, with her own name. A hail answered still gives the spoofed name.
- Test: `tools/tracking_test.py` ("T-07", "T-10"). The test now fixes the world seed, so real traffic near the dock no longer differs run to run.
- **For story (wording and missions, to route):** Alex's two new lines (`WE ARE HEARD`, `AIS DOES NOT MATCH`) are mine, in `traffic.js` (`reactToNoise`, the mismatch notice); the spoofed names come from the honest kinds' name lists; missions could use a spoofed AIS (a "ghost ship" or an "honest merchant who is not" mission).

## 19. Backlog group C: T-09 and T-13 (2026-12-10)
- **T-09 the crew can be wrong, rarely.**
  - **Natural sounds** (`traffic.js` `falseContacts`; data `false_contacts` in `traffic.json`, sound specs in `sound.json`): a whale, a rain squall, ice, noise from the seabed; at most one a cell, 30 percent of cells, decided by a hash of the world seed (the generator's draws and the world do not change). They are heard like a ship (a bearing, a track number, an unclassified contact). The crew grow surer as they listen: from 25 percent of `listen_s` (240 s) it shows "Probable: whale (48%)" (`rec.probable`); after a full listen, or at once with a real source (sight, a camera, her sound at a clear signal within 4 nm, a scan), it is identified as a natural sound (`rec.nature`, the contact's type "Natural sound", never a ship's mark) and Alex says it is not a ship. They are not hailable, do not collide and are not hostile.
  - **Misclassification:** rarely (`misclass_share` 10 percent, by a hash of the vessel), a screw heard clearly within 4 nm is taken for a similar sort of ship (cargo and tanker, trawler and poacher, patrol and navy; `misclass`): the contact shows "Probable: tanker (60%)" and is not identified. A longer listen (half of `listen_s`) corrects it, and a better source (sight, a camera, a scan) at once; Alex says it is a correction ("CLASS CORRECTED"). AIS identifies her truthfully as before.
  - The record has `rec.probable { text, p }` and `rec.nature`.
- **T-13 the player's hands** (`sonar.js`; saved in `progress.marks` and `progress.tracks`): `markContact(id, side)` (hostile, friendly, unfriendly, neutral; null clears) puts the player's own label on an unclassified contact (`rec.icon.aff`, `rec.icon.marked`, `rec.mark.player`); when a real source identifies her the truth is shown (`rec.mark.truth`, `.right`) and Alex says so if the mark was wrong ("MARK CORRECTED"). `linkTracks(id, 'S3')` links a current track to an older, lost track: if it really is the same ship the tracks are merged (the older number is kept); if it is another ship the link is shown as the player's belief until both are identified and found to differ, and is then undone ("TRACKS SPLIT"). `splitTrack(id)` undoes a link or gives the contact a fresh number. `contactsFor` carries `why` (also `rec.why`) for a lost contact: `OUR OWN NOISE: 100 KT`, `MAST DOWN: AIS LOST`, `OUR SONAR IS OFF`, an AURA out of touch, `NO VISUAL: MAST DOWN`, `TOO DARK TO SEE`, `BEYOND EAR RANGE: 40 NM, WE HEAR 12`, else `FADED: SIGNAL TOO WEAK`.
- **For `ui`:** the pages need the taps: a mark (four sides and clear), a link (pick an older lost track), a split, and the `why` line on the lost contact's card. The functions are exported from `sonar.js`. **For story (to route):** Alex's lines `NOT A SHIP`, `CLASS CORRECTED`, `MARK CORRECTED`, `TRACKS SPLIT` are mine (`traffic.js`, `sonar.js`); the natural sounds could carry mission and log text (a whale song, a squall front); the mislabels and the spoofed AIS could feed a "who is she really" mission.
- Test: `tools/tracking_test.py` ("T-09", "T-13"); `traffic_test.py` now leaves natural sounds out of its picks.

## 20. For the WTRFL page (asked by `ui`, 2026-12-10)
- **Heading per row:** `btrRows(id, n, step)` returns `hdgs`, the listener's heading when each row was taken (draw a row relative to its own heading and a turn shifts the picture). **Memory and a coarser span:** `BTR.rows` is settable (ui uses 720: an hour at 5 s, about 0.5 MB a listener); `step` > 1 groups rows (the strongest energy per bin, the last time and heading, a gap if any was gap), so a long span can be drawn from fewer rows (`dt` is then `BTR.dt x step`).
- **LOFAR history:** `lofarRows(listener, bearing, n, width)` returns `{ bins, fmax, dt, rows, times }`. Asking for a beam starts keeping its spectrum every `BTR.dt`; the ring is reset when the bearing (2 degrees) or width changes, and a beam nobody has asked about for ten minutes is dropped. History from before the page asked is not kept (the first call returns one row).
- **A description per kind:** `desc` in `sound.json` for every kind (and the installations); `descOf(v)` in `sound.js`. The text is the old one-line noise note ("Slow single screw, heavy thrum"); the page can build longer lines from the spec (screws, blades, `cav_kt`, machinery) as it does.
- **Installations are in the waterfall** (mines, platforms, colonies): a lump in the BTR at each one's bearing (the signal-to-noise from its reach) and steady machinery tonals and a broadband hump in a LOFAR beam over it (`sound.json` kinds `mine`, `platform`, `colony`).
- **For the AURA no-link display:** on every contact record (`rec`, the contact itself, and the chart entry's `rec`): `stored` = `[{ by, name, kinds, at }]` or null: what AURAs with no link hold on this contact, not yet sent (null when nothing is held: `pxTrace.undelivered` reads it as a flag); `delivered` = `{ by, at, delayS }` when what we know came late over the link; `late` = that delay in seconds (0 if none). `auraStores()` in `sonar.js` lists every AURA holding unsent data: `[{ n, name, count, oldest, kinds }]`.

## 21. T-19 late bearings, and story's wording (2026-12-10)
- **T-19 a late bearing can triangulate.** The waterfall keeps each listener's bearing history per vessel, now with the listener's position (`btr.js` `bearingAt`). When an AURA's stored bearing is delivered (it arrived late over the link) and the ship held a bearing on the same vessel within 10 s of the time the AURA's was taken, the two lines make a **fix from then** (a place with an error, no course: `traffic.js` `deliverBearing`), at the time of the older bearing: it shows as a stale track with its delay (`rec.late`), never as a live sighting. If the ship holds newer data on that vessel (more than 2 s newer) the late bearing is ignored. In the contact list a place now beats a bearing among entries that are not live (`contactsFor`), so a late AURA fix shows over the ship's old bearing.
- **Story's wording:** the notice 'LINK UNDONE' is now 'TRACKS SPLIT'; the lost-contact reason 'EYES UNDER WATER: MAST DOWN' is now 'NO VISUAL: MAST DOWN'.
- **`natureNotes` (for `story`):** when the crew identify a natural sound, Alex's line ends with a note from the pool `natureNotes` in `data/gen/phrases.json`, keyed by kind: `whale`, `rain squall`, `ice`, `seabed`. The value is a string or a list of strings (one is picked by a hash of the contact). With no key, or an empty pool, nothing is added. (`traffic.js` `natureNote`; the file is read once with the traffic data.)

## 22. T-20 AURAs hear AIS and ESM, only at the surface (owner, 2026-12-10)
- **Rule.** An AURA carries an AIS and an ESM detector, but it has no mast: they work **only when the AURA is at the surface** (depth 2 m or less: surfaced to call in; `traffic.js` `auraAtSurface`) and reach only a **short way** (`auraRadioNm`): its whip is `aura_antenna_m` = 0.4 m high, lowered by the sea state (the waves hide it: `max(0.2, 1 - 0.8 x sea state)`), and it hears a ship's antenna only `aura_radio_k` = 0.4 of the radio horizon a mast would give: about 3 to 4 nm. Submerged: nothing. Radio has no day and night.
- **AIS by an AURA:** a ship within that range with AIS (not behind land) is held by AIS as the Aqua Nova's mast would: a place, identified as her AIS says (so a spoofed AIS still lies, and it is **not** a real identification: `identReal` stays false). The record: `rec.src` has `A`, `rec.srcBy.A = [AURA number]` (and `a.aisBy`).
- **ESM by an AURA:** a ship within range with a VHF carrier (`mhz`; not a natural sound) gives the AURA a bearing line (`line.esm = true`, signal strength `1 - d / range`), letter `E` (not `S`): `rec.src` `E`, `rec.srcBy.E = [AURA number]`. It triangulates with other lines like any bearing and does not count as a sound for identification by ear. (The ESM page's sweeps are still the ship's.)
- **Unlinked (stored and forwarded):** an AURA at the surface with no link keeps `ais:<id>` (place, course, speed, who she says she is) and `esm:<id>` (the bearing) records with their time in its store, and sends them when the link is back, as for everything else (sections 10, 11 and 21): old data, a place from then, never a fresh sighting; AIS identifies, the bearing makes a fix with the ship's bearing from the same moment if there is one.
- **Source letters for `ui`:** `rec.src` letters are unchanged (`S`, `A`, `V`, `E`, `C`, `R`); `rec.srcBy` says who holds each: `{ S: ['ship', 1], A: ['ship'] or [AURA n], E: [AURA n or 'ship'], C: [AURA n], V: ['ship'] }`. An AURA's AIS or ESM contact is `A` or `E` with `srcBy` naming the AURA; show it as coming from the AURA.
- Test: `tools/tracking_test.py` ("T-20").
