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
