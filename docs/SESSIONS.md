# Working in several sessions: one game, one truth

Written 2026-12-10. Every session reads `CLAUDE.md` and this file first.

## The idea
`tablet` is the one game. Sessions never share a working copy, so they cannot overwrite each other; they meet only when a branch is merged into `tablet`. Keep three things true: **(1)** only `tablet` is the game the owner tests; **(2)** every merge passes the full tests; **(3)** one session, the **integration session** (the original main session), does the merging.

## Sessions and branches
| Session | Branch | Owns (changes these first; others ask) |
|---|---|---|
| Integration (main) | `tablet` | merging, the full test run, `sw.js`, `docs/HANDOFF.md`, `CLAUDE.md`, the owner's feature requests |
| Mapping | `mapping` | `data/seafloor/`, `data/world/places.json`, `tools/make_*`, `tools/fix_ports.py`, `seafloor.js`, `route.js`, `pxNavFill.js`; see `docs/MAPPING.md` |
| Assets | `assets` | `art_src/`, `tablet/retro/assets/`, `tablet/assets/`, `art.js`, art tools; see `docs/ASSETS.md` |
| Feedback and bugs | `bugs` (sub-sessions: `fix/<topic>`) | triage list `docs/BUGS.md`; small fixes anywhere, each with a test |
| Story, dialogue, missions | `story` | `data/missions/`, `data/gen/`, `data/contacts.json`, `data/commsContacts.json`, `data/logbook*`, `docs/STORY_BIBLE.md`, crew speech; see `docs/STORY.md` |
| UI and displays | `ui` | `tablet/js/px*.js`, `pxcanvas.js`, `levels.js`, the HD console pages, `tablet.css`, `docs/SCREENS.md`; see `docs/UI.md` |
| Contacts, tracks and TMA | `tracking` | `traffic.js` detection and tracks, `sonar.js`, `contacts.js`, `plot*.js`, ESM logic, `data/world/traffic.json` `sensing`; see `docs/TRACKING.md` |
A session may touch another session's files for a small, needed change. Say so in the commit message and in its own doc, so the merge is not a surprise.

## The rules
1. **Start:** `git fetch origin tablet && git merge origin/tablet` into your branch, then read your doc. **Before you finish** (and at least daily): merge `origin/tablet` again, run the tests on the merged result, push your branch. (Merge, not rebase: nobody force-pushes.)
2. **Never push to `tablet`** from a topic session, and never open a pull request. Push your own branch only. Tell the integration session when a branch is ready: say what changed, which tests ran, and what the owner would notice.
3. **Files that always conflict, and what to do:**
   - `sw.js` is generated. Never merge it by hand: take either side, then run `python3 tools/update_sw.py`.
   - `docs/HANDOFF.md` belongs to the integration session. Write your own notes in your own doc (`MAPPING.md`, `ASSETS.md`, `BUGS.md`), under "Done", "Next" and "Needs the owner". The integration session copies the short version into HANDOFF.
   - `docs/MANUAL.md`: change only the chapter a player-visible change touches, and keep the hunk small.
   - Shared code (`sim.js`, `app.js`, `pxNav.js`, `crew.js`): keep edits small and local; do not reformat; do not move code in the same commit as a fix.
4. **Tests gate merges.** A topic session runs `python3 tools/smoke.py` and the related tests (`run_all.py <words>`) before pushing, and does NOT run the full suite (owner, 2026-12-10: it was a bottleneck, and one full run on the merged build catches more). The integration session runs the full `python3 tools/run_all.py` (about 26 minutes; nobody edits game code during a run) on the merged `tablet` before the push. A new fix brings its test. `KNOWN_FAILING` stays empty.
5. **One truth for the owner's decisions.** Each doc has a "Needs the owner" list. The integration session gathers them into HANDOFF. A topic session that must wait carries on with the next item and does not guess a design decision (the owner's rules in `CLAUDE.md` win).
6. **Same repo rules everywhere:** relative paths, case-exact names, `dlog()`, no popups, touch first, do not edit `temp_backup/`; commit with the two trailer lines from the session instructions.

## Reports to the main session (short)
The owner reads the main session, not yours. When you finish a job, send ONE message of at most 12 lines: (1) commit id and branch; (2) tests run and result (name any failure and whether it also fails without your change); (3) what the owner tests on the iPad, one line each; (4) decisions you need from the owner, as numbered questions with your recommendation; (5) anything that touches another session's files. Put long detail (numbers, tables, reasoning) in your docs file (for example docs/MAPPING.md) and name the section. No recap of the brief, no step-by-step story. Answer questions from the main session in the same short form.

## Merge routine (integration session)
1. `git fetch origin <branch>`; read the branch's doc and `git log tablet..origin/<branch>`.
2. `git merge --no-ff origin/<branch>` into `tablet`; resolve `sw.js` with `update_sw.py`; check `docs/` for duplicated sections.
3. `python3 tools/smoke.py`, then the full `run_all.py`. Fix on `tablet`, or send it back to the branch's session.
4. Copy the short summary into HANDOFF, `update_sw.py`, commit, `git push origin tablet`.
5. Tell the other sessions to merge `origin/tablet` (send a message; they do it at their next turn).
Merge small and often: two short merges are easier than one big one.

## Handoff between sessions (a session that spawns a session)
A session that starts a child (for example the bugs session starting `fix/<topic>`) must first write `docs/handoffs/<topic>.md`: the goal and the owner's words, what is known (files, functions, the failing test or the steps to see the bug), what was tried, the branch name, how to test, what "done" means. It starts the child from `tablet` (or from its own branch if it needs unmerged work), gives it that file, and records the child in its own doc (name, branch, state). The child pushes its own branch and reports to its parent with a message; the parent (or the integration session) merges it. Nobody starts a child without the handoff file: a new session starts with an empty head.

## What the owner does (kept to three things)
1. **Test one address only: `tablet`.** The integration session merges the topic branches into it and says, after each merge, what changed and what to test. The PED shows the build number and when it was made; tap **Update now** when it says an update is available.
2. **Paste all notes into one session: the bugs session.** The PED's **Copy all** adds a short header and the game state to every note, so nothing has to be tagged or remembered. The bugs session sorts each note (bug, art, map, story, UI, idea), fixes the bugs, and writes the rest into the right session's doc (`docs/BUGS.md` has the table). If you are unsure where something goes, say it anywhere: the receiving session routes it.
3. **Decisions:** answer the "Needs the owner" questions when you like. Nothing waits on them.
The owner never needs git, tags or branch names.

## The session office (owner's live status board)
An artifact, "Aqua Nova: the session office" (slug `edaac96a-aa64-4c7d-9419-b67956fb62f0`, https://claude.ai/artifact/WMCBUHrHAYYjMPgP2fNrDD), shows one robot per session: typing = working, asleep = idle, question mark = needs the owner, papers = open work. **Only the integration session updates it**, with `db_write` on the artifact: documents `sessions/<id>` (`name, role, color, state` = `work|idle|ask`, `papers`, `last`, `open[]`) and `meta/info` (`text` = build, `ts` = ISO time). Update it every time you check on the sessions (after `list_sessions`), not more often than needed. Existing documents need `ifVersion`; read them with `db_list` first.
When to update (owner, 2026-12-10): when the owner sends a comment on the MAIN robot in the office (the page opens a comment box on a tap; a comment wakes this session: read it with `read_comments`, update the board, reply `updated`, resolve it), when the owner messages the integration session, and after a session pushes. No scheduled polling.
The board's states: `work` (typing), `test` (clock and progress bar: the session is running its tests; the integration session shows it while the full suite runs, and for a topic session when its `list_sessions` `task_summary` shows `run_all`, `smoke` or a `*_test`), `ask` (question mark: needs the owner), `idle` (asleep). `papers` counts open work items. The monitor lines and moving hands are decoration.
