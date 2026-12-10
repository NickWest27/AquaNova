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
| B-001 | "Auto generated M.Log: 'Captain's log. We have new orders: Silent survey ship...' Who is writing these entries is ambiguous. Instructions should say 'the Task list on my PDA has been updated'. M.Logs should be from ARIA's perspective. The Captain uses the logbook as a save-point description, so ARIA's entries are auto game saves at critical points, and inspiration for the Captain's own entries." (Day 2 22:48) | sent to `story` | story: mission log wording | the next mission log reads as ARIA, and mentions the Task list |
| B-002 | "PAN arrows on the nav map are not correct in HDG-up mode. They should be relative to the map orientation." (Day 2 22:55) | sent to `ui` | ui: nav PAN | in HDG UP, the up arrow pans toward the top of the screen |
| B-003 | "ESM sweep: make contacts appear as the correct radio band sweeps over their bearing." (Day 2 22:58) | sent to `tracking` | tracking: ESM | contacts appear one by one as the sweep passes |
| B-004 | "Quarters sleep needs an 'until we get there' option, like time warp." (Day 2 22:44) | sent to `ui` | ui: sleep window | sleep until arrival at the destination |
| B-005 | "Silent Survey Ship: ARIA had the con and found the ship while I slept; I do not think the game paused; she did nothing. The wake-up briefing did not mention the survey ship. After I took the con ARIA said they found it, her mast, the antenna broke; Doyle has a spare, she sends the Tern. I did not see the Tern leave the launch bay: it looked like an instant success. I did not know which report to ask Nicole for; my 'action' report said 'game time', which broke immersion. I may have been late: unclear what the cut-off covers (find, help or report); the result ignored it. The post-mission log was very brief." (Day 3 09:10) | sent to `story` (wording, briefing, cut-off, result, log); Tern not seen leaving: **fixed by `bugs`** (the Tern part only) | story: Silent Survey Ship mission; bugs: `tools/assist_tern_test.py` (Help them launched nothing; now the Tern launches through the bay, goes across, works 20 min, comes home; `missionGen.js` assistTick) | play it again: briefing names the ship, report options are clear, the Tern is seen leaving |
| B-006 | "Aura recovery at 8 kt: Marcus opens a dialogue to ask me to slow down. It should be a context option to slow temporarily for the recovery, then resume the speed once the bay doors are closed." (Day 3 09:24) | **fixed** (bugs) | `tools/aura_recover_slow_test.py` (bay-wait was a plain line from Sensors; now Marcus holds it with the answer *Slow for the recovery*; `bayops.js` slowForRecovery) | recover an AURA at speed: one answer slows her, and the old speed returns after |
| B-007 | "Contacts: stationary at the surface I get good ID and positions. At speed I lose them all. How fast does position accuracy deteriorate? Contacts, track files, updates and TMA need a detailed review. A session should be dedicated to this." (Day 3 09:33) | sent to the new `tracking` session | tracking: `docs/TRACKING.md` | after the review: speed up and the contacts stay as stale tracks |
| B-008 | "The post-sleep ARIA briefing is a popup/toast. It should be an ARIA dialogue. Check the wording so ARIA does not speak of herself in the third person. It is a situation report." (Day 3 10:46) | sent to `ui` (move to the communicator); wording check with `story` | ui: sleep briefing | after sleep, ARIA speaks on the communicator in the first person |
| B-009 | "When an AURA is investigating (chasing) a contact, its icon turns yellow. I would like to see where it is going or what it is doing: a line from the AURA in the direction and distance it is expected to travel, or a viewing arc." (Day 3 10:57, build 8dcc78ea17) | sent to `ui` | ui: AURA marks on NAV, sonar and AURA pages | an AURA on an investigate run shows its heading line or arc |
| B-010 | "An AURA investigated a contact and positively identified it. Alex told me so, but I never saw the contact or the newly identified icon on my AURA page, Sonar page or NAV page. Information an AURA gathers is pooled with the Aqua Nova's, so it should be enough to place a positive, accurate contact on my pages." (Day 3 11:05) | sent to `tracking` (pooling, the contact list); `ui` shows it | tracking: AURA fix reaches the track list | after an AURA identifies a ship, its icon is on NAV, SNR and AURA pages |
| B-011 | "NAV page and NAV display should not show bearing lines or bearings of contacts: icons and vectors. The sonar and AURA pages should show icons and vectors of contacts with a fading bearing line; the intensity and duration should equate to the strength of the contact." (Day 3 11:10) | sent to `ui`; `tracking` gives it the signal strength | ui: pxNav, sonar and AURA pages | NAV: icons and vectors only. SNR and AURA pages: a bearing line that fades, longer and brighter for a strong contact |

## Sub-sessions
| Topic | Branch | Handoff file | State |
|---|---|---|---|
| (none yet) | | | |

## Needs the owner
- (none yet)

## Known and not reported (from the audit; fix cheapest first, ask before big ones)
See `docs/AUDIT.md` and the "Next" list in `docs/HANDOFF.md`. Known: `traffic_test` allows 3 grid-land samples (a yacht in the Pico-Faial channel, Azores) until the EMODnet layer is in. Known flakes (fail in the full run, pass alone): `chat_test` and `notices_test` (2026-12-10 evening run), `callin_test` failed once in a full run under load; it passes alone. Known flake: `cruise_test` failed once in a full run (timing); it passes alone.
