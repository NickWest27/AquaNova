# Player feedback and bugs (the bugs session's list)

Branch `bugs` (sub-sessions `fix/<topic>`). Read `CLAUDE.md` and `docs/SESSIONS.md` first. The owner plays on an iPad and sends notes in this session's chat. This file is the one list: every report gets a line, so nothing is lost when a session ends.

## How to work
0. **Input:** the owner pastes the PED's "Copy all" block: a header line (build), then one numbered note each, with game time, place and state (position, speed or depth, hull). No tags: you do the sorting (step 5).
1. **Take the report in the owner's words.** Do not argue with it. Number it (`B-001`, ...), write one line in the table below, and keep the original wording.
2. **Reproduce it** (`python3 tools/smoke.py`, or a test with Playwright at iPad size; screenshots in `tools/shots/`; `?debug=1` shows routine logs). If you cannot reproduce it, say what you tried.
3. **Fix the cause, not the symptom, with a test** that fails before and passes after (`tools/<name>_test.py`; `tools/run_all.py <words>` runs the related ones). Keep the change small and local. Respect the rules in `CLAUDE.md`: no popups (the communicator carries crew messages), touch first, relative paths, `dlog()`.
4. **Player-visible change:** update `docs/MANUAL.md` in the same commit.
5. **Triage:** `fix` (do it now), `design` (needs the owner: put it in "Needs the owner" and carry on), `art` (hand to the assets session), `map` (hand to the mapping session), `big` (more than about a day of work or touches many files: spawn a sub-session with a handoff file, see `docs/SESSIONS.md`).
6. **Close the loop:** when fixed, write what the owner should test on the iPad, in one line.

## Reports
| # | Owner's words | Status | Where / test | Test on the iPad |
|---|---|---|---|---|
| (none yet) | | | | |

## Sub-sessions
| Topic | Branch | Handoff file | State |
|---|---|---|---|
| (none yet) | | | |

## Needs the owner
- (none yet)

## Known and not reported (from the audit; fix cheapest first, ask before big ones)
See `docs/AUDIT.md` and the "Next" list in `docs/HANDOFF.md`. Known: `traffic_test` allows 3 grid-land samples (a yacht in the Pico-Faial channel, Azores) until the EMODnet layer is in. Known flake: `callin_test` failed once in a full run under load; it passes alone. Known flake: `cruise_test` failed once in a full run (timing); it passes alone.
