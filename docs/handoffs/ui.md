# ui
Branch: ui (from tablet)   Parent: integration session
## Done
Audit tool `tools/ui_audit.py`; audit table and "Needs the owner" in `docs/UI.md`; palette and `levels.js` cleanups (see the commit).
## Next
Owner picks the first screen; then mockup, redesign, test. Cheap: tap areas on Ship map, SNR lines, Comms CON arrows.
## Test
`python3 tools/smoke.py`, `python3 tools/palette_audit.py`, `python3 tools/ui_audit.py`.

## Test result (2026-12-10, after merging origin/tablet 5f39c35)
`python3 tools/run_all.py`: 119 tests, 1933 s. One failure, `fit_coast_test`: the container lacked `scipy` (`ModuleNotFoundError`), not a code fault. After `pip install scipy numpy` it passes ("all ok"). Everything else ok.
The owner agreed (via the integration session) that warning bars go red at the `levels.js` critical level.

## B-002, B-004, B-008 (2026-12-10, integration session's list)
Done: PAN arrows follow the screen (`panCentre` in `pxPage.js`; `tools/pan_test.py`); Sleep offers "Until arrival" (`sleepDialog` in `app.js`); the post-sleep briefing is one ARIA line on the communicator, first person, no popup (`showBriefing`; `tools/sleep_ui_test.py`). MANUAL.md updated (Sleep, PAN).
Tests: full `run_all.py` after the merge of origin/tablet: 121 tests, two failures (`away_test`, `dock_sleep_test`), both because they looked for the old briefing popup. Both tests now read ARIA's line from the communicator and pass when run alone. Everything else ok.
Left as a modal (a real decision): "Still asleep, Captain" (Take the con / Keep sleeping).

## B-009, B-011 (2026-12-10)
Done: `tablet/js/pxTrace.js` (tone ramps from the palette, `strengthOf`, `fadeAlpha`, ghost lines, `auraAim`). SNR: bearing lines fade with strength; AURA and Remora pages (`bearings: true`): fading lines too; NAV (Main display, bridge, Helm): icons and vectors only, no line, no number. A bearing-only contact still shows its icon at the chart edge. B-009: an AURA on a run (trail, task, search, reach, recall) has a heading line, length = its next 5 minutes, capped at its goal, on NAV, SNR and AURA pages. Stale marks: dotted error ring from `pos.err` on `pxNav.js`. SNR LINES switch is now 15 high. Tests: `tools/trace_test.py`.
**Needs the tracking session:** there is no strength field on the contact record. `strengthOf(c)` uses `c.strength` (0..1) when present, else a stand-in from how many listeners hear it (`heardBy`). Please add `strength` (0..1) to the records in `sonar.js` `mem` and I will use it unchanged. B-010: any new contact that reaches `contactsFor()` or `chartShips()` shows on all three pages without more UI work.
Not done: "STALE n s" on the contact card (`pxSnr.js`, `pxTac.js`); the HD `nd.js` chart still draws its own bearing lines (it is the old DOM page).

## Owner rule: AURA data without a link (2026-12-10, from the integration session)
Built the display side: `undelivered(c)` (`c.stored && !c.delivered`) hides a contact on the SNR page; `lateData(c)` (`c.delivered && c.late`) draws it with the stale look. **Needs the tracking session:** put `stored`, `delivered` and `late` (booleans) on the contact records (`sonar.js` `contactsFor`, and the `chartShips()` entries for NAV, where `pxNav.js` still has to call `undelivered`/`lateData` once the field exists). The AURA page may say "stored, no link" for an AURA with stored data: not built, waits for the field. Full run before this note: 125 tests, no failures.

## B-012 (2026-12-10)
Done: `contactLook` and `recordLook` in `pxMarks.js` are the one icon function (NAV `pxNav.js`, TAC `pxTac.js`, SNR `pxSnr.js` all call it): a stranger with no fix or a rough fix is a faint ?, else a ship or sub in the side's colour, faint when stale. `sonar.js` records `sonar` (heard by ear) and `ais` on each contact; `sonarContacts(id)` is the SNR list (S, or M when sonar contributed); installations count as sonar. `selected()` follows it. Stale: SNR card says `STALE n S`, NAV card adds STALE n S and no longer shows a bearing. `strengthOf` now reads `sig`. Tests: `tools/same_icon_test.py`.
**Needs tracking:** if the shared record changes shape (field names for source letters S/O/A/E/M), tell me: I read `c.sonar`, `c.ais`, `c.sig`, `c.pos.err`, `c.lost`, `c.last`. The "stored, no link" text on the AURA page and the `stored`/`delivered`/`late` fields are still waiting. Not tested: an AIS-only contact missing from the SNR list (hard to set up; the filter is `c.sonar`).

## B-012 on the shared record (2026-12-10, merged origin/tracking into ui)
`pxMarks.js` now has `iconLook(icon)` and `recordLook(c)`: the mark comes from the record's `icon` (`rec.icon`, contactRecord.js) on NAV (`a.rec.icon`), SNR, TAC and the old HD `nd.js` chart. The SNR filter is `c.rec.hasSonar` (installations: always). The earlier `contactLook` (my own rule) is gone: the record decides (unknown until identified, so a stranger is always a ?). Merge conflict in `pxNav.js` (one marker line): took the record's icon through `iconLook`. Tests: smoke, `run_all.py sonar tac main_display trace tracking same_icon contact pictures hlm nav` all ok.

## Ghost fixes and ambiguous contacts (2026-12-10, merged origin/tracking again)
`ghostsFor()` records draw as a faint ? with a dotted error ring (`ghostMark` in `pxMarks.js`) on NAV (and so the AURA and Remora pages) and TAC; no tag, no tap, no list row, not on SNR. An ambiguous contact (`rec.ambiguous`: `a.pos` is null) already takes the bearing-only path on every page: NAV icon at the chart edge only, SNR and AURA a fading line. Tests: `tools/same_icon_test.py` (ghost is no contact, pages draw it; screenshot `tools/shots/same_icon_ghost_tac.png`).

## WTRFL page (the sonar waterfall; owner's concept art, 2026-12-10)
Done: `tablet/js/pxWtrfl.js`, a Sensors station tab WTRFL (`SENS_TABS` in `pxMain.js`, GAPS in `pxPage.js`). Header FORWARD or AFT PASSIVE; the waterfall in a bold chamfered box (bearing -90..+90 from the bow or stern, time down, brightness = energy, 5/30/60 min keys, tags for tracks); a thinner chamfered AUDIO PROFILE box (frequency across 0 to 500 Hz, time down, for the picked bearing); the Aqua Nova from above with the FWD / AFT toggle in the comms ACCEPT style; the sound information in the centre below (blank with nothing heard); a tap picks a bearing (snaps to a track). Data: `btrRows`, `btrTracks`, `lofarRow`, `tonalsHeard` (tracking's data layer), `sound.json` for the text. HD look first; retro draws the same layout (cbox uses polygons, as TAC does). I set `BTR.rows = 720` (an hour at one row per 5 s) from the page module. Tests: `tools/wtrfl_test.py`; screenshots `tools/shots/wtrfl_fwd.png`, `wtrfl_aft.png`. Manual: "The WTRFL page" in chapter 6.
**Questions for tracking (via the integration session):**
1. **Heading per row.** The BTR rows are true bearing, north up. I draw them relative to the ship's heading now, so a turn shifts the whole picture. Please store the listener's heading in each row (`btrRows().hdgs`), and I will draw each row relative to its own heading.
2. **LOFAR history.** `lofarRow` is for now only. The audio box keeps its own rows while the page is open (one per 5 s for the picked bearing) and starts empty when you pick a bearing. If you can keep a spectrum history per listener and bearing (`lofarRows(listener, bearing, n)`), the box can show the past at once.
3. **Memory.** 720 rows x 180 bins x 4 bytes is about 0.5 MB per listener (the ship and each AURA): say if you want a coarser row for the long spans (a row every 30 s past 10 minutes).
4. **Sound text.** I build "STEADY TURNING, LIGHT SCREW WITH WINCH" from `sound.json` (speed, size, `rpm_ref`, a machinery line under 12 Hz, `cav_kt`). If you want words per vessel kind in `sound.json` (a `desc` field), I will print that instead.
5. **Installations** are not in the waterfall yet (your note).
Not done: the AURA as the listener has a waterfall of its own (`btrRows(auraId)`), but the page header just shows its name; no source key on this page (the SONAR page's Source still sets it).

## Tracking's T-07, T-10 display (2026-12-10, merged origin/tracking)
Noise meter: `noiseMeter()` in `pxWtrfl.js`, top right of the WTRFL page (the passive-sonar page; it reads `ownNoise().level`, 0..2, teal under 0.4, amber under 1, red above). The SONAR page and the HLM page had no room on the 320x240 grid; if the owner wants it on the HLM page, the free spot is under THRUST (y 186-194). Spoofed AIS (`rec.mismatch`): the NAV card's AIS row says SPOOFED? and the SNR card notes "AIS DOES NOT MATCH HER SCREW". Echo fix (`rec.active`): the NAV card adds FIX ECHO, the SNR card notes ECHO RANGED. The merge conflict in `pxNav.js` (card lines) is resolved with tracking's `declaredAs` type and my rows. Not shown yet: the `tma-broken` event, "WE ARE HEARD" (Alex's line; it is a crew line, no UI needed).

## Tracking group C display (2026-12-10, merged origin/tracking)
SNR card (`pxSnr.js`): `c.why` shows first on a lost contact, `rec.probable` as "PROBABLE: WHALE 48%", "NATURAL SOUND" for `rec.nature`; keys MARK (hostile, friendly, clear), LINK (a picker of older tracks, BACK key) and SPLIT along the foot (15 px high), through `markContact`, `linkTracks(id, 'S'+n)` and `splitTrack`. Natural sound mark: `nat` (two waves, teal) in `pxMarks.js`, used by `iconLook(icon, rec)` and `recordLook` on every page. Tests: `tools/contact_card_test.py`. Not done: the NAV card has no why/probable lines (stale NAV entries carry no `why`); TAC lists no lost contacts, so it shows none. Still owed by tracking: `stored`, `delivered`, `late` on the record (AURA no-link display).

## Tracking's waterfall fields and no-link data (2026-12-10, merged origin/tracking)
WTRFL now uses `btrRows(id, n, step).hdgs` (each row drawn on its own heading; long spans use `step` so a row is about a pixel), `lofarRows` for the audio box (no local history now), `descOf` for the machinery line (line 1 is still built from the spec: turning, heavy or light screw, cavitating). No-link data: `rec.stored` never reaches my lists (tracking keeps it in the AURA store), so I removed my `undelivered` hook; the AURA tile line says `STORED n: NO LINK` (`auraView.js`, from `w.store`); `rec.late > 0` draws the mark faint on every page (`iconLook`, `lateData`). Not done: a per-AURA stored count read from `auraStores()` (the tile reads `w.store` directly, the same data).

## AURA AIS and ESM at the surface (2026-12-10, merged origin/tracking)
`viaAuras(rec)` in `pxSnr.js` adds "AIS VIA AURA 2" (also ESM, CAMERA, SIGHT) to the SNR card notes from `rec.srcBy`. Merge conflict in `sonar.js` (the contact-memory line): took tracking's line (`aisBy`) and kept my `sonar`/`ais` fields. Not done: the same line on the NAV card and the TAC card.

## Main's list B-020, B-022, B-025, B-026, B-032 (2026-12-12)
- **B-020** engineering computer: on the REPAIRS board the UPGRADES tile (in place of the HULL tile; hull is in the header line) switches the list to what is fitted (`research.has`), plus research and fittings in progress. Test: `tools/eng_fitted_test.py`.
- **B-022** NAV PAN: four arrow keys (`arrow` option in `pxKeys.js`, ids `key.pan.up/down/left/right`); the map moves the way the arrow points on the screen (the B-002 rule holds); while panned a tap on a contact or place opens its information, open water recentres. Test: `tools/pan_test.py`.
- **B-025** Comms: one format with an IN/OUT badge (`dirBadge` in `pxComms.js`), the same on the list and the open message. DEBRIEF key (`tablet/js/debrief.js`, `commsView.js`): **contract with story**: gameState `mission.debriefDue` = `[{ id, name }]` set when a mission is completed; optional `missionManager.debrief(id)` returns `{ subject, text }`; until then a default line is sent. `sendDebrief()` needs a link. Test: `tools/comms_format_test.py`.
- **B-026** the WTRFL ship picture is the blueprint outline (`craftIcons.js` HULL) from above, bow right, framed by AFT (stern) and FWD (bow) in the ACCEPT style (`shipPicture` in `pxWtrfl.js`). Test: `tools/wtrfl_test.py`.
- **B-032 / B-012** NAV draws the contacts of the sonar's list: each chart ship takes its record (`contactsFor`) for position and vector (`rec.vec`), and contacts the chart has let go but the sonar still holds are drawn faded. AIS/ESM via AURA on the NAV and TAC cards (`viaAuras`). `window.__pxMarks` (set to `[]`) records what the pages drew, for tests. Test: `tools/same_icon_test.py`. Not done: a TMA position that no sensor gives is still only the sonar's; tracking is checking that the record carries it (NAV already reads `c.pos`).
