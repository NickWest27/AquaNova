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
