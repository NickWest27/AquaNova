# Audit, 2026-12-09 (read only: no game code was changed)

Method: static scans of `tablet/js` (106 modules + 16 station files, about 18k lines at top level), CLAUDE.md rule greps, a full run of `tools/*_test.py` (4 at a time, 90 s each), and a look at docs and repo layout.
Ranked by what it costs the owner if left alone.

## A. Tests (highest value)
- 47 of 113 `*_test.py` end with a non-zero exit. Run 4 at a time, so some timeouts may be load, not bugs: re-run the `Timeout` ones singly before trusting them.
- **Stale after a UI change (fix the test):** tests that look for old DOM or old ids: `bridge_test`, `hlm_test`, `depthpad_test`, `notices_test`, `tablet_test`, `restart_test`, `tern_test`, `status_course_test`, `cruise_test`, `fit_test`, `site_survey_test`, `playtest_1203_test` (Playwright `Timeout` on a tap or locator); `nav_view_test`, `sonar_modes_test`, `round_test`, `route_console_test` (`undefined`/`null` in an evaluate: an object they expect is gone).
- **May be real bugs (check first):**
  - `bay_test`: "bay open above 8/10 kt damages the ship / doors" shows `dmg: 0` at 13.6 kt. Either damage was removed on purpose (the speed cap replaced it) or it is broken.
  - `aura_speed_test`, `aura_chase_test`: AURA noise and the Lantern lead.
  - `science_test`, `economy_test`, `analysis_test`: grant and finding numbers (`pts 200000`, `left 0`) look odd.
  - `dock_sleep_test`: "dock crew repair the hull", "shore power charged".
  - `transfer_test`: 6 old failures (upload bar, busy refusal, stall). It does not match the current Comms console.
  - `traffic_test`: "mast down, AIS ship still plotted".
- `ao_test.py` has a hard-coded `/home/claude/aquanova/tools/smoke.py`. It cannot run here.
- `tools/` holds 151 scripts and only `smoke.py` is the gate in CLAUDE.md. There is no list of which tests are expected to pass, so nobody can tell a new break from an old one.
- Suggested fix: one `tools/run_all.py` with a `KNOWN_FAILING` list and a time limit per test.

## B. Dead code
- `tablet/js/craftview.js` (about 200 lines): nothing imports it. Docs (`AURAS.md`, `DEVELOPMENT.md`) still describe it. It also holds a `modal()` popup. The AURA and Remora pages replaced it (`pxAura.js`, `pxRemora.js`).
- ~~38 exports used nowhere~~ (27 dead ones deleted 2026-12-09; the scan found no more), for example: `util.consoleLine`, `ui.createLever`, `art.getFit/setFit`, `rooms.openRoom`, `transfer.xferBar`, `rov.tetherBar/rovLost/rovTethered`, `quote.quoteOpen/quoteState`, `trials.skipWait`, `away.isAway`, `crew.runOrder/ordersWaiting`. Full list: re-run the scan in this report's method.
- ~~`nd.js` still has a `'trk'` up-mode and `pxSnr.js` draws "TRK UP"~~ (done 2026-12-09: the mode is gone, a saved `trk` reads as heading up; the SONAR and ESM scopes are heading-up and now say "HDG UP").

## C. Duplication (each one is a bug waiting to repeat)
- **AURA vs Remora:** `pxAura.js`/`pxRemora.js` both define `cutOut`, `notchPoly`, `layersFor`, `targetBox`. `auraView.js`/`remoraView.js` both define `asTarget`, `toggleTargetMenu`. About 600 lines doing two jobs of one shape.
- `pad3` is defined in 16 files, `clamp` in 6 (`util.js` exports one). `fillPoly` in two files.
- **Thresholds written out in many places:** hull "bad" is 40, 50, 60 or 80 depending on the file (`pxSys.js`, `bridge.js`, `eng.js`, `sim.js`, `away.js`). One `status.js` with named levels would stop two screens disagreeing.
- **Crew orders (2026-12-09: kept as four tables; `tools/crew_orders_test.py` now fails when an order is named in a menu, context, emergency or SAY list but cannot be done):** one order is named in the `ORDERS` table, the description table, the per-crew lists and the "what fits the moment" function in `stations/crew.js`. Adding one touches four places (I did this today).
- ~~`localStorage` view prefs~~ (done 2026-12-09: `navPrefs`/`setNavPrefs` in `pxPage.js`): 10 reads of `aquaNova_navView` spread over `mainDisplay.js`, with try/catch each time.
- ~~`startSweep`~~ (renamed 2026-12-09: `startMapSweep` in `sonar.js`, `startEsmSweep` in `esmView.js`): it existed in both `sonar.js` and `esmView.js` with different meanings.

## D. Rule check (CLAUDE.md)
- Absolute paths: none found. `console.log`: none found. Hover-only controls: none found.
- **Popups (`modal()`), in play:** Sleep and wake-up briefings (`app.js`), log entry and revert (`stations/log.js`), depth pad (`depthPad.js`, reached from crew orders), course plot (`plot.js`, from `bridge.js` and `stations/nav.js`), route list (`bridge.js`). The sleep, log and settings ones fit the "out-of-game" exception. The depth pad and plot dialog do not, and go against the "no popups" rule.
- `soundboardKit.js` uses `confirm()`/`prompt()`. It is a dev page, so low risk.
- `pxSnr.js:107` and `nd.js` still mention TRK (see B).

## E. Docs
- `docs/HANDOFF.md` is 781 lines, newest at the bottom. The next session has to read all of it. Split it into "Now" (about 60 lines) and `HANDOFF_ARCHIVE.md`.
- `docs/REPORT_TRANSFER.md` says "Transmit report buttons start the same transfer". Out of date since today's three reports.
- Root `DEVELOPMENT.md` is a stub dated 2026-11-17. `Structure.txt` and `to-do.txt` describe the first version of the game. CLAUDE.md asks to keep a `claude/...` project copy of the docs. No such folder exists in the repo.
- Manual vs code: today's changes are in. I did not re-check all 1168 lines against the code.

## F. Repo layout
- Two games in one repo. Root `index.html`, `main.js`, `game/`, `ui/`, `utils/`, `style.css` are the old desktop game (last touched 2026-12-08). `tablet/` is the real one (11 MB). `main` is the desktop branch.
- `temp_backup/` is 45 MB, `art_src/` 40 MB. Both are inside the repo that GitHub Pages serves from. Check the Pages workflow publishes only what it needs.
- Stale branches: `backup/tac-redesign-wip` ("not wanted"), `claude/hd-consoles-1796689279`. `tablet` is 490 commits ahead of `main`.
- The root `sw.js` (generated by `update_sw.py`) is consistent: every listed file exists and every `tablet/js` file is listed.

## Suggested order
1. `run_all.py` with a known-failing list. This is cheap and makes everything after safe.
2. Decide on the `bay_test` damage question. It may be a real gameplay bug.
3. Delete `craftview.js` and the unused exports.
4. ~~Merge the AURA/Remora duplicates and shared hull/battery/air levels~~: done 2026-12-09 (`pxCraft.js`, `craftTarget.js`, `levels.js`).
5. ~~Replace the depth pad and plot popups~~: owner decided on 2026-12-09 to keep them as they are.
6. ~~Split HANDOFF~~: done 2026-12-09 (`HANDOFF.md` is now about 115 lines, history in `HANDOFF_ARCHIVE.md`). Fixing the other stale docs is still open.
