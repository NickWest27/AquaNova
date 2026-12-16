# Logbooks are campaigns (owner decisions, 2026-12-16)

Status: DESIGN FIRST. No code yet. Story writes the design below, the owner reviews it, then Story (format and data) and UI (the load screen) build it.

## Owner decisions
- A logbook IS a campaign. **The story missions live inside the logbook:** the logbook entries are the story. (Today they are hardcoded in `data/missions/index.json` and the same for every logbook.)
- **Home dock is always Woods Hole** (lore). It stays in the game, not in the logbook.
- **M.LOG-0001 is always the first entry** of every logbook. It tells the opening story and carries **all the starting parameters** (ship, location, contacts, flags, money, reputation, standings).
- **Sign-in page:** the first sign-in captures the player's name at the start of a logbook. The default start is the Sea Trials campaign, `LB-SeaTrials-740816`, which begins with the player loaded into the Dry Dock screen.
- `LB-SeaTrials-740816` includes the **first meetings with the crew**.
- **Loading another logbook:** once the player reaches their **quarters**, they can import a different logbook (campaign) and load it. Loading starts a **new state**: the ship, location, contacts and logbook entries are re-initialised from M.LOG-0001; **crew meetings are set to "met"** (the first meetings belong to Sea Trials); **campaign flags are reset** (each campaign has its own flags).
- **Money, reputation and standings belong to the logbook.** A different campaign can start with different values.
- **Mission mode is shelved** (`MISSION_SHELVED` in `tablet/js/newGame.js`). The title screen has one button, Board the Aqua Nova.

## What exists today (main session audit, 2026-12-16)
- `data/logbooks/SeaTrials.json` (the default, `LB-SeaTrials-740816`, name "Sea Trials"), `MaidenVoyage.json` (not loaded by anything), `MissionMode.json` (has a `seed` block, applied once by `tablet/js/missionMode.js`).
- M.LOG-0001 already carries a `gameSnapshot`: navigation (location Woods Hole, depth, heading), shipSystems, crew roster, mission lists, environment, `contacts.crew` and `contacts.external`, progress (stations unlocked, areas, achievements), inventory, display settings.
- `game/saveManager.js`: a bookshelf of logbooks (IndexedDB), `importLogbook(file)` (adds to the bookshelf only), `mountLogbook(id)` (no button calls it), `restartFresh()` (fresh copy of the start logbook, same id), `exportLogbook()`. The Log station has Export and Import buttons; Import does not mount or reset anything.
- Hardcoded outside the logbook: `data/missions/` (8 tutorial missions), the first-meeting and intake flow, game default money, reputation and standings, the Woods Hole home dock.

## The design Story must write (below this line, for the owner to review)
1. **Logbook format.** Header fields; the `start` block in M.LOG-0001 (or beside it): flags, crew met, stations and rooms open, money, reputation, standings, supplies, game clock and epoch. What stays in `gameSnapshot`, what moves to `start`. Keep old saves working (Sea Trials as it is today must load unchanged).
2. **Story missions inside the logbook.** How a mission is stored (objectives, triggers, Captain's log briefing and outcome, mails). Migration plan for the 8 tutorial missions (meetTheCrew, shipTour, seaTrials, navLesson, remoraCheckout, labBench, firstSurvey, mysticReef). `missionManager` reads the mounted logbook. Do not change mission wording in the move.
3. **Campaign flags.** Naming (per campaign, reset on load), and which of today's `progress.*` and `tutorial.*` flags are campaign flags.
4. **Crew meetings.** Sea Trials: unchanged. Other campaigns: `start.crewMet` lists who is already met.
5. **Sign-in.** The name is captured once, at the first logbook start; a loaded campaign keeps the name and starts in the quarters or where its M.LOG-0001 says.
6. **Load flow** (for UI): the entry point in the quarters (which object), import a file, validate, show what the campaign is (name, description, first entry), confirm on a held screen (not a popup), keep the old game on the bookshelf (each logbook keeps its own saves), mount the new one, reset the state, reload. A bookshelf list to switch back. Error text when a file is not a valid logbook.
7. **Tests** each step needs.
8. **Risks and open questions for the owner.**
