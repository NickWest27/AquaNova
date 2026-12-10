# Story, dialogue and missions (handoff for the story session)

Branch `story` (off `tablet`); the integration session merges it. Read `CLAUDE.md` and `docs/SESSIONS.md` first, then `docs/STORY_BIBLE.md` (the people, the timeline, the writing rules at the end: follow them), `docs/MISSION_GENERATOR.md`, `docs/COMMS_AND_PROGRESSION.md` and `docs/WORLD_POPULATION.md`. Never edit `temp_backup/`. The owner's Characters and Chapters PDFs are the source of the story; where the game and the PDFs differ, see "The Characters PDF versus the game" in the bible, and ask the owner.

## Owns
`data/missions/*.json` (the hand-written missions and `index.json`), `data/gen/phrases.json` (mission generator phrases), `data/contacts.json`, `data/commsContacts.json`, `data/logbook.json`, `data/logbooks/`, `data/world/` (the story parts: factions, places' text), `docs/STORY_BIBLE.md`, the crew's speech.

## Know this
- **No popups.** Anything a crew member asks or reports goes through the communicator (`say(..., { choices })` in `tablet/js/notify.js`; orders in `tablet/js/stations/crew.js`, tables `ORDERS`, `SAY`, `TREE`, `CONTEXT`, `EMERGENCY`). `tools/crew_orders_test.py` checks that those tables agree, and `tools/comms_wording_test.py` checks the wording rules (first person for held lines, plain report names). Keep both green.
- Crew speech lives partly in code (`crew.js`, `app.js`, `trials.js`, `dock.js`, `economy.js`). **First job:** move the lines you will edit into data files (one at a time, each with its test), so that story edits and bug fixes stop colliding in `crew.js` and `app.js`. Keep the move mechanical: same words, same behaviour. Do not move code in the same commit as a wording change.
- Mission format: `Guides/Aqua Nova Mission System Guide.pdf`, `Guides/missionTemplate.json`, `data/missions/seaTrials.json` as a worked example (steps, hints, triggers, mail). The first-visit yard bill and the commissioning mail are in `mysticReef.json`.
- The **Halcyon distress call** is the first real choice (hidden contact in `commsContacts.json`, HF 4.125 MHz, 40.3 N 69.5 W, outside the Area of Operations). The Voss thread (why she was relieved; what ARIA saw) is the first long question. The theme: the sea floor as a resource, and what the Captain owes it.
- Manny Tavares, the yard foreman, is an integral character (bible: Contacts and Appearance). He has no voice on the communicator yet (Doyle speaks for him). Whether he becomes a caller is a design question for the owner.
- A player-visible change updates `docs/MANUAL.md` in the same commit.

## Do, in this order (the owner has not set a priority; ask if unsure)
1. Audit: list every story beat, mission and line of crew speech that exists, and where it lives (code or data). Write the list in this file ("Map of the story").
2. The code-to-data move above, for the lines that change most.
3. Gaps in the story the owner's PDFs describe and the game lacks; propose, do not invent big plot points without the owner.
4. More missions in the existing format, checked by `tools/*mission*_test.py` and a play-through with Playwright.

## Test and finish
`python3 tools/smoke.py`, the related tests (`crew_orders comms_wording mission trigger transcript notices`), the full `python3 tools/run_all.py` before the end (about 26 minutes; do not edit game code while it runs). `python3 tools/update_sw.py` before each commit. Commit with the two trailer lines from the session instructions, push `story`, never open a PR. Keep a "Needs the owner" list in this file.
