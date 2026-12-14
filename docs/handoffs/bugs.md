# Handoff: bugs and feedback session (new, 2026-12-14)

The old bugs session (session_01QsU1qX3PGMpNdhg66a8wDZ) is stuck on a safety stop. This is its replacement. Everything it knew is in the repo.

## Role
Owner pastes build notes here. You sort each note (bug, art, map, story, UI, idea), log it in `docs/BUGS.md`, fix the bugs (each with a test that fails before and passes after), and route the rest to the right session's doc. Read `docs/SESSIONS.md` first.

## Wording rule (important)
The owner's game is fiction about a research submarine and has some abstract ship combat. A safety filter has flagged it by mistake before. Keep all wording plain and abstract in messages, comments, commits and docs: "disabled", "damage", "repair", "flooding". Nothing graphic.

## Branch and routine
- Work on branch `bugs2` (from `tablet`). Push `origin/bugs2`. Never push `tablet`. Message the main session (`@parent`) when you push, with one test line per item.
- Run `python3 tools/smoke.py` and `python3 tools/run_all.py <words>` for related tests only. Never the full suite (main runs it).
- Rules: CLAUDE.md (no popups, touch first, relative paths, update docs/MANUAL.md for anything a player notices, 320x240 grid).

## State
- Damage model: `docs/DAMAGE_MODEL.md`, steps 1 to 6 are built and merged. Gaps: hostile ships cannot damage the Tern or Remora yet; the Tern and Remora pages do not show the new damage states (lines and manual do). Owner confirmed 2026-12-13: relay C powers both radio and sonar; add this one line to DAMAGE_MODEL.md section 4 if it is not there.
- Open bugs: see the table in `docs/BUGS.md` (B-012b to B-050). B-050 (NAV land fill) is fixed by main in build b9e2947295; check it and tell the owner if it still shows.
- Known flakes (fail in the full run, pass alone): chat, notices, callin, crew_sprite, dock_sleep, sleep_ui, eng, cruise, tracking_test, bay_test.

## Done means
A test that fails before and passes after, smoke 0 problems, a line in docs/BUGS.md, the manual updated if a player would notice, pushed on `bugs2`, reported to main.
