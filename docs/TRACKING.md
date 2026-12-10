# Contacts, tracks and TMA (handoff for the tracking session)

Branch `tracking` (off `tablet`); the integration session merges it. Read `CLAUDE.md`, `docs/SESSIONS.md` and `docs/CONTACT_TRACKING.md` first (the owner's 2026-11-25 rules: detection is a chance, a name belongs to a track). Never edit `temp_backup/`.

## Why this session exists (owner, 2026-12-10)
"Contacts, track files, updates and TMA resolutions are a vital part of the game. This needs a detailed review. A session should be dedicated to it."

## Owns
Detection and track logic in `tablet/js/traffic.js`, `sonar.js`, `contacts.js`, `plot.js`, `plotmath.js`, the ESM logic behind `esmView.js` and `pxEsm.js` (the look of the pages stays with the `ui` session: agree changes in your handoff), `data/world/traffic.json` (`sensing`), `docs/CONTACT_TRACKING.md`, `docs/SONAR_PAGE.md`.

## First job: a review, before any change
Write `docs/handoffs/tracking.md` with: how a contact becomes a track today, what keeps or drops it, how its position error grows, how TMA (target motion analysis) narrows it, and where the code differs from `docs/CONTACT_TRACKING.md`. Then propose fixes. Small and certain ones, do now with tests. Anything that changes how the game plays, put under "Needs the owner".

## Owner reports to start with
- **B-007 (main display):** "I'm stationary at the surface and I get good ID and positions on contacts. Then I increase speed and I lose all the contacts. Shouldn't my contacts remain? How fast does position accuracy deteriorate?" Find out whether this is by design (own noise at speed) or a bug. A lost contact should become a stale track (last known position, growing uncertainty, name kept for a while), not vanish.
- **B-003 (sensors):** "When I do an ESM sweep, make contacts appear as the correct radio band sweeps over their bearing." Contacts show up when the sweep passes their band and bearing, not all at once.

## Test
Add `tools/tracking_test.py` (stationary, then fast: tracks must persist; staleness; ESM sweep order). Run `python3 tools/run_all.py contact sonar esm traffic track`, then push. Do NOT run the full suite (owner, 2026-12-10: the integration session runs it once on the merged build).
