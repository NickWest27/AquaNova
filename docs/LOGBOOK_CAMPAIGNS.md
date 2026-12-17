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


## Owner answers after the design (2026-12-16): these OVERRIDE the design below where they differ
- **Sign-in is per logbook.** Loading a logbook needs its own sign-in. Once a logbook is signed into, it keeps that name. A new player loads a new logbook and signs in; their name attaches to that logbook. (So the name is NOT copied across logbooks.)
- **Progress may be lost.** The owner does not mind losing all current progress and old saves. So: no need to keep old saves working, no legacy fallback to `data/missions/` is required once the missions are embedded, and Sea Trials may be rewritten.
- **Mission mode becomes a logbook: `LB-FreePlay-740816`** ("Free Play"), a campaign with no canned story missions (the whole ship open, deep water, random missions). It replaces the title-screen Mission button and `MissionMode.json`. The title screen keeps one button, Board the Aqua Nova.
- **Sea Trials gets a new start point: the Dry Dock** (not the Launch Bay). Story proposes the new opening (M.LOG-0001 wording, where the PED and pin are, the order of the first crew meetings) for the owner to review BEFORE it is written into the JSON.
- **Sharing:** an exported logbook contains all progress. The owner can share an empty start-point campaign (a fresh copy) or a current progress point (an export of a running game). No stripping.
- **Home dock stays Woods Hole** (lore), outside the logbook.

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

---
# The design (Story, 2026-12-16): for the owner's review
Written from the real code (`game/saveManager.js`, `tablet/js/persist.js`, `game/systems/missionManager.js`, `tablet/js/missionMode.js`, `tablet/js/intake.js`, `tablet/js/newGame.js`, `data/logbooks/*.json`, `data/missions/`). Nothing was run for this; every "today" statement below comes from reading the files. **The short version:** a logbook gains two optional parts, a `start` block (small, readable, applied once over the default state) and a `missions` list (the story, the same objects the 8 tutorial files hold today). A logbook without them (Sea Trials as saved today) behaves exactly as now. Loading a campaign reuses the machinery that already exists (bookshelf, per-logbook checkpoint, `mountLogbook`, reload) and adds one new function, `loadCampaign`.

## 1. Logbook format
**Header (top level of the file), today and new:** `id`, `name`, `description`, `version`, `schemaVersion`, `created`, `lastModified`, `epoch`, `statistics`, `settings`, `entries`, plus saved extras (`checkpoint`, `pedTasks`, `revision`, `resetAt`, `kind`, `seed`). New optional fields:
- `campaignId`: a stable name for the campaign (for example `sea-trials`), the same in every copy. `id` stays unique per copy (today `importLogbook` renames a duplicate `id` and name; with `campaignId` the load screen can say "you already have a copy of this campaign" and offer *keep both*).
- `requires`: the minimum `schemaVersion` of the game that can play it. A newer file on an older game gets a plain refusal (section 6).
- `start`: the starting block (below). `missions`: the story missions (section 2).

**M.LOG-0001** stays `entries[0]` and stays the opening story (the owner's rule). The `gameSnapshot` inside it stays what it is today: a full or partial state dump that `loadFromSnapshot` merges over the game's defaults (`deepMerge`), so a snapshot may be partial. Authors do not write a snapshot by hand; they write `start`.

**`start`** (optional; applied once, on the first mount of a logbook and again on "start over"). It is a small readable set of changes laid over the defaults plus entry 0's snapshot, generalising the Mission seed in `missionMode.js`:
| Field | Meaning | Where it lands today |
|---|---|---|
| `player` | `"sign-in"` (ask) or a fixed name | `progress.player` |
| `money`, `supplies` | starting funds and supplies (percent) | `mission.economy.funds`, `.supplies` (default `START_FUNDS` 200000, supplies 100) |
| `standings` | `{ faction: value }` | `mission.reputation.v` (defaults in `data/world/reputation.json`) |
| `crewMet` | `"all"`, `"none"` or a list of crew ids | `contacts.crew.<id>.known` and `progress.met.<id>` |
| `rooms`, `stations` | `"all"`, or lists | `progress.roomsOpen`, `progress.stationsUnlocked`; `"all"` stations means no `progress.gated` |
| `flags` | campaign flags to set | `progress.*`, `tutorial.*` (section 3) |
| `place` | `{ at: "<place name>" }` or `{ lat, lon, minFloorM }`, with `depthM`, `heading` | `navigation.location` etc. (the deep-water pick in `deepStart` is reusable) |
| `scene` | where the Captain stands first: `"launchbay"`, `"drydock"`, `"quarters"`, `"bridge"` | the opening screen (new, small) |
| `clock` | seconds into Day 1 (default 06:00), `epoch` is the logbook's own | `progress.gameClock` |
| `offers` | `{ firstMinutes }` for the random-mission generator, or `"off"` | `startOffers` |
| `signIn` | wording variant: `"arrival"` (Launch Bay) or `"neutral"` | `runIntake({ mission })` |

**Stays in `gameSnapshot`:** ship systems, navigation detail, the contact lists, anything the dump already holds; Sea Trials' snapshot is not touched. **Moves to `start`:** the things an author chooses (money, standings, crew met, rooms, stations, flags, place, scene). **Old saves:** a logbook with no `start` block never reads one; a `checkpoint` (the autosave) always wins over entry 0, as today (`mountActiveLogbook`). `start` is applied only when a logbook is mounted *from entry 0* (new load, or start over) and records `progress.startApplied` in the state, so a reload never applies it twice (the same trick as `progress.seedApplied`).

## 2. Story missions inside the logbook
**Storage.** `logbook.missions` is an array of the same mission objects the files hold today (`id`, `name`, `autoStart`, `prerequisites`, `objectives` with triggers, `hints`, `onStart`/`onComplete` actions including `send_message` mails and `start_mission` chains, `logBriefing`, `logOutcome`, `rewards`). **No new mission schema, no wording changes.** The array order replaces `index.json`.
**Reading.** `missionManager.loadMissions` reads `getActiveLogbook().missions` when present, else the legacy `data/missions/index.json` (kept, unchanged). A logbook with `missions: []` is a campaign with no canned missions (the generator still runs).
**Migration of the 8 tutorial missions** (meetTheCrew, shipTour, seaTrials, navLesson, remoraCheckout, labBench, firstSurvey, mysticReef; about 42 KB in all):
1. A script, `tools/embed_missions.py`, copies the 8 files verbatim, in `index.json` order, into `data/logbooks/SeaTrials.json`'s `missions`. A test proves each embedded mission is deep-equal to its file.
2. `data/missions/` stays as the legacy source. Saves already on a player's device hold an older copy of Sea Trials without `missions`; they keep reading the legacy files until the player uses "start over" (which writes a fresh copy, as today). Nothing is lost and nothing changes for them.
3. Only when the owner is happy, later, the legacy files can be dropped. I recommend never removing the fallback; it costs nothing.
**Hard-coded story ids in code (a risk, section 8):** `meetTheCrew_*`, `shipTour_*`, `seaTrials_*` and a few others are named in `app.js`, `rooms.js`, `unlocks.js`, `trials.js`, `crew.js`, `ped.js`, `commsView.js` and `missionGen.js` (about 20 references). A campaign without those missions simply never meets those conditions (the code checks "is it active or done"), but each reference needs one read-through in step 3 below. The hand-written ones that gate a screen (the PED pickup, the pin) are the ones that matter.

## 3. Campaign flags
**Rule.** Everything the campaign sets lives in the logbook's own state and is saved in its own checkpoint, so each logbook already keeps its own flags. A load starts a **new state**: defaults, then entry 0's snapshot, then `start`. So "reset on load" needs no deletion list; it follows from not carrying the old state over. What *is* carried over is a short **player scope**:
- **Player scope (kept across a load):** `progress.player` (the name), `settings.*` (time scale, detection, difficulty), the display settings, the PED link and the developer switch (`aquaNova_devOpen`, in local storage).
- **Campaign scope (reset on load):** everything else: `progress.*` (`flags`, `met`, `seen`, `topics`, `talk`, `decisions`, `hintsShown`, `sonarIntro`, `labIntro`, `bayTold`, `grantTalk`, `dockBillPaid`, `seaTrialsComplete`, `firstSurveyComplete`, `roomsOpen`, `stationsUnlocked`, `gated`, `got_ped`, `read_welcome`, `been_bridge`, `trials`, `areasExplored`, `tracks`, `marks`, `records`), all `tutorial.*`, all `mission.*` (objectives, completed ids, inbox, economy, reputation, generator state, discoveries, comms), all `world.*` (seed, sunk, disabled, collisions), and `contacts.*`.
**Naming.** No renaming: renaming `progress.*` keys would touch dozens of files and every saved game. I suggest a convention for new flags only: `progress.c.<name>` (c for campaign), and a one-page registry, `data/campaignScope.json`, that lists the two scopes by key prefix, so the load code and a test read one list instead of guessing.
**What I did not verify:** whether any module caches a campaign value outside the state (module-level variables in `sim.js`, `traffic.js`, `economy.js`). The existing reload after a restart suggests the answer is "yes, so reload", and the load flow reloads the page (section 6) for that reason.

## 4. Crew meetings
Two things are called "meeting" today: `contacts.crew.<id>.known` (the person is on the communicator; set by visiting their room, `rooms.js visit()`) and `progress.met.<id>` (their first speech, the `INTRO` text in `crew.js`, has been said). **Sea Trials: unchanged** (it has no `start`, so both begin unset and the first meetings play). **Other campaigns:** `start.crewMet` sets both for the listed crew (`"all"` for everyone, a list for some, `"none"` to let the campaign's own missions introduce them). A loaded campaign that wants a first meeting of its own says `"none"` and uses a `crew_say` action in a mission. The owner's rule "crew meetings are set to met on a load" is the default of the loader: when a logbook has a `start` block and no `crewMet`, the loader treats it as `"all"`.

## 5. Sign-in
Unchanged in spirit. `runIntake` already takes the name once (`progress.player`) and `intake.js` already has a place-neutral variant (`mission: true`, written for the Mission start). Design: (a) the **first** logbook ever started on a device runs the sign-in (Sea Trials, as today, wording "Arrival / Launch Bay"). (b) A **loaded** campaign never asks again: `loadCampaign` copies `progress.player` from the old state into the new one (player scope), and `start.player` is ignored when a name exists. (c) If a campaign is loaded before any name exists (a fresh device where someone imports a file first; the entry point is in the quarters, which needs a sign-in to reach, so this should not happen), the sign-in runs with the neutral variant. (d) `start.signIn` picks the wording of that first sign-in; the existing `mission` option becomes `neutral`. The sign-in's 'Quarters' row and 'report to your Quarters' line stay Sea Trials only.

## 6. Load flow (for UI)
**Entry point.** The Log station, which is the logbook on the desk in the quarters (`LOGBOOK` hotspot in `scene.js`), already has Export and Import. Add a **Campaigns** page (a tab or the first screen) there. No new object is needed. Reachable only once the Captain is in the quarters, as the owner asked.
**Screens (all held screens inside the Log station, no popups; the existing Import button feeds them):**
1. **Bookshelf.** One row per logbook: name, description, kind of campaign, last entry and in-game day, and **Playing now**. Buttons per row: **Play** (continue its own checkpoint) and **Start over** (that logbook's own fresh start), and for a non-active row **Remove** (with the same held confirmation; the active one cannot be removed). Buttons: **Import a logbook**.
2. **Import.** The file chooser (the iPad Files app). `previewLogbook(file)` (new; no side effects) parses and validates and returns a summary or an error.
3. **What is this?** A held screen showing the campaign name, its description, the text of its M.LOG-0001, how many story missions it has, whether it carries money or standings, and a plain list of what will happen: "A new game starts from this logbook. Your name stays. Your crew are met. Your current game stays on the bookshelf as it is, and you can come back to it." Buttons: **Load this campaign** and **Not now**.
4. **Loading.** `loadCampaign(id)`: (a) `checkpoint()` the running game into its own logbook; (b) add the file to the bookshelf (`importLogbook`, with the duplicate rule below); (c) mark it active; (d) build its first state (defaults, entry 0, `start`, player scope copied); (e) `flush()` the bookshelf; (f) reload the page. The game then boots as a normal mount (to the scene `start.scene` names, or the quarters).
**Duplicates.** Same `id`: today the import renames the id and the name (kept). Same `campaignId`, different `id`: the screen says "You already have a copy of this campaign" and offers **Keep both** (default) or **Replace the copy** (a new start over that copy). Only the active copy and its checkpoint are ever changed by Play.
**Errors** (plain words, one per cause; no technical text): "This file is not a logbook: it could not be read." / "This logbook has no name." / "This logbook has no opening entry (M.LOG-0001)." / "Entry <n> has no date." / "This logbook needs a newer version of the game (it asks for <n>)." / "A mission in this logbook has no steps (<mission id>)." / "A mission in this logbook points to one that does not exist (<id>)." / "This logbook is too big to keep on this device." The strict checks apply to **imports only**; the bootstrap files and logbooks already on the bookshelf are not re-validated (today `validateLogbook` accepts any object with a name; making it stricter for everything could lock a player out of a good save).
**Switching back.** The bookshelf row **Play** is a `mountLogbook` of a logbook that has a checkpoint: the old game returns exactly as it was left (each logbook keeps its own checkpoint, so this already works; nothing calls it today).
**iPhone PED.** The phone is linked by logbook id (`sync.js` publishes `lb.id`). Playing another logbook changes what the phone shows. I do not know how the phone side behaves when the active id changes mid-link; this needs a look by whoever owns `sync.js` before step 5 (section 8).

## 7. Tests (per build step; all in `tools/`)
`logbook_import_test.py` (S1): valid, not JSON, no name, no entry, bad date, too new, bad mission reference, duplicate id, duplicate campaign; the preview has no side effects (the bookshelf is unchanged). `logbook_start_test.py` (S2): a fixture logbook with every `start` field; money, standings, crew, rooms, stations, flags, place and clock land where the table says; Sea Trials (no `start`) is byte-for-byte the same state as before (compare the snapshot after mount). `logbook_missions_test.py` (S3, S4): a fixture with one mission runs instead of the tutorial; a logbook with no `missions` uses the legacy files; the 8 embedded missions are deep-equal to their files; the tutorial test and the `tutorial_test` / `trigger_test` / `transcript_test` still pass. `campaign_load_test.py` (S5): load B from A, name kept, crew met, flags reset, money and standings from B; Play A again and its checkpoint is intact; reload keeps B; start over on B keeps B's id. `campaign_ui_test.py` (S6, UI): the touch path, the held screens, the error strings. Plus the existing: `smoke`, `restart_test`, `save_store_test`, `intake_test`, `start_choice_test`, `unlock_test`, `world_save_test`, `missiongen_test`, and the full `run_all.py` before the integration push of S4 and S5.

## 8. Risks, open questions, and the build order
**Hardest and riskiest, in my judgment:**
1. **The new state at load (step 5).** `loadCampaign` must produce a state with nothing left over from the old campaign, and the game has module-level caches I have not audited (section 3). A page reload hides most of that; it must be a reload, never a hot swap. A leftover flag would show as odd behaviour in the *next* campaign, not as an error.
2. **Hard-coded story ids (step 3).** About 20 places name the tutorial missions. Each is probably harmless without the mission, but a missed one is a screen that never unlocks. A campaign with `start.stations: "all"` avoids the gates, so the risk is for campaigns that rely on the tutorial gating.
3. **Old saves (steps 3 and 4).** A saved Sea Trials has no `missions`, no `campaignId`, and an old schema. The fallback keeps it working, but it will keep its old mission text until it is restarted, and two players on the same build could see different wording. Acceptable; the alternative (patching saves) is worse.
4. **The iPhone PED link by logbook id** (unknown behaviour, section 6).
5. **Import trust.** An imported logbook can carry mission actions (`set_property`, `unlock_*`, `send_message`). Today those run as the game's own code; an imported file would run them too. They only touch game state, but a malformed or hostile file could set any property. Step 1 should limit imported actions to a list (the types in `executeActions`) and reject property writes outside `progress.*`, `mission.*`, `tutorial.*` and `world.*`.
**Open questions for the owner:**
- **Does Sea Trials still start in the Launch Bay?** Your note says it "begins with the player loaded into the Dry Dock screen". Today a new game starts in the Launch Bay (the Captain arrives by the Tern, Washington greets him, he is sent to his quarters). I have designed `start.scene` so either works, and kept the Launch Bay for Sea Trials because you also said it must load unchanged. If you want the Dry Dock start, it is a change to the opening story and the first-meeting order, not only a start parameter.
- **Home dock:** always Woods Hole, in code, as you decided. A campaign may still place the ship elsewhere with `start.place`; the Captain's home berth is unaffected.
- **Mission mode:** shelved. I suggest `MissionMode.json` and `missionMode.js` stay as they are and are replaced by a `start`-based campaign ("Contracts") only if you bring it back.
- **Should a campaign be able to carry its own random-mission generator settings** (more or fewer offers, off)? I have put `offers` in `start`; say if you want less.
- **Saves versus logbooks:** do you want a campaign file to include the player's progress when exported (today an export is the whole logbook, checkpoint included)? I suggest an export for *sharing a campaign* leaves out the checkpoint and entries after M.LOG-0001; an export for *backup* keeps them. Two buttons.
- **Where is the line between "campaign flag" and "player setting"** for the PED link and for the time scale? I put both in player scope.

**Build order: seven steps, each leaves the game working and tested.**
1. **Import checks and preview** (no behaviour change): strict validation for imports, `previewLogbook`, the error strings, the action allow-list. Test `logbook_import_test`.
2. **The `start` engine:** a generic `applyStart` (the Mission seed code generalised; Mission mode's own file keeps working); fixtures only; no shipped logbook uses it. Test `logbook_start_test`.
3. **Missions from the logbook, with the legacy fallback:** `loadMissions` reads `logbook.missions`; a read-through of the 20 hard-coded id references; fixtures only. Test `logbook_missions_test`.
4. **Embed the 8 tutorial missions into `SeaTrials.json`** (script, deep-equal test, `campaignId` added, no wording change). Full `run_all.py`.
5. **`loadCampaign`, the campaign scope list and the player scope copy**, with a test harness and two fixture campaigns. Test `campaign_load_test`. Needs the iPhone PED question answered first.
6. **UI: the Campaigns page in the Log station** (bookshelf, import, the held "What is this?" screen, error text). UI session; test `campaign_ui_test`.
7. **A second real campaign** (small, written by Story: a few missions, a `start` with its own money and standings) to prove the whole path, and the manual chapter ("Campaigns and logbooks"). The manual is not changed before this step, because the player cannot see any of it earlier.
Steps 1 to 4 can be built and merged without UI; the player notices nothing until step 6. Step 5 is the one to take slowly.

---
# Build log (Story)
**Owner's answers applied:** sign-in per logbook (the name is not copied across logbooks, so the player scope is only settings, display and the PED link); progress may be lost; exports are whole; home dock stays Woods Hole in code.
- **Step 1 (44eece7): import checks and preview.** `game/logbookCheck.js` (pure functions, run in Node by the test), `saveManager.previewLogbook(file)`, `importLogbook` now strict. Plain sentences for every refusal (listed in the test). Mission actions in an imported file are limited to the twelve types of `executeActions` (a test keeps the two lists equal); `set_property` may only write under `progress.`, `mission.`, `tutorial.`, `world.`, `contacts.`; a `start.flags` key follows the same rule. The Log station's import toast now shows the sentence. Test: `tools/logbook_import_test.py`.
- **Step 2 (e8b72f3): the `start` engine.** `tablet/js/startBlock.js` applies money, supplies, standings, crewMet, rooms, stations, flags, place, scene, clock and offers once per logbook (`progress.startApplied`). A logbook with a `start` block decides its own gating and sign-in (neutral wording unless `signIn: "arrival"`); automated tests get the test name. No shipped logbook uses it yet. Test: `tools/logbook_start_test.py`.
- **Steps 3 and 4 (d29408d): the story in the logbook.** `missionManager.loadMissions` reads the mounted logbook's `missions` (deep copies, so a running mission never changes the saved logbook). `tools/embed_missions.py` copied the 8 tutorial missions into `SeaTrials.json` word for word and set `campaignId: "sea-trials"`; a test proves each equals its file. A logbook with `missions: []` has no story missions. **A logbook with no `missions` field at all still reads `data/missions/`.** The owner said this fallback is not needed; I kept it because it costs nothing and a logbook file from before this change would otherwise play with no story at all. Say if you want it removed (one `if`). The 20 hard-coded references to the mission ids were read: each tests whether an objective is active or done, or uses `|| {}`, so a logbook without those missions cannot crash them; nothing needed changing. Test: `tools/logbook_missions_test.py`.
- **The iPhone PED and a changed active logbook** (read from `tablet/js/sync.js`, `utils/ledgerSync.js`, `ped/ped.js`; not run on a phone). Sync is per logbook id: each logbook syncs to its own file, and a small `active.json` names the active id. The iPad publishes it at each sync (at boot, every 20 s, and when leaving), so after a load and reload the boot sync moves the pointer within seconds. The phone asks for the active id at each of its syncs and follows it: it then shows the new logbook's tasks, notes and status. **One gap, in `ped/ped.js` line 49:** when the active id changed, the phone throws away its local store (`store = { id, ... journals: [], tasks: [] }`) without sending it, so a note or task written on the phone since its last sync is lost. Suggested small change (not mine, in the PED companion's own file): before replacing the store, send the old one with `syncCompanion(oldId, ...)` (the old logbook file still exists), or keep one store per id. Also, until the iPad has synced the new logbook, the phone shows "No save found on GitHub yet. Open the game on the iPad first.", which reads correctly. `loadCampaign` (step 5) should call a sync right after mounting so the pointer moves before the reload.

---
# Proposal for the owner: the Sea Trials opening at the Dry Dock (Story, 2026-12-17)
**Not written into the JSON.** The live Sea Trials opening is unchanged until you have read this. Reasons for each choice are short; the questions are at the end.

## What it keeps and what it changes
Today a new game starts in the Launch Bay: the sign-in names the Launch Bay, Washington greets the Captain by the communicator, and he sends him to the quarters, where the logbook, the PED and the pin are. **The proposal changes only where the game opens and who speaks first.** Everything after the Launch Bay (the quarters errand, ARIA, the bridge, the trials) stays as it is, word for word, so no mission text changes.

## The opening, step by step
1. **The Dry Dock screen.** The game opens on the dry dock at Woods Hole (the existing screen: the Aqua Nova in her cradle, Manny's yard around her). The ship is docked at the home dock, as in the current snapshot.
2. **The sign-in** (on a PED, as today): "Sign-in: Arrival", **"Location: Dry Dock"** (today "Launch Bay"). The Identification record keeps its Quarters row ("Captain's Quarters, main corridor") and its note about Captain Voss's relief; its order line changes from "Please report to your Quarters immediately. You have a message from U.O.A. Operations." to **"Please go aboard. Mr. Tavares, the yard foreman, will see you to the ship. You have a message from U.O.A. Operations waiting in your quarters."** (This keeps the errand to the quarters that the first mission expects.)
3. **Manny Tavares speaks first** (his dry-dock dialogue, built for B-054): he is the first person the Captain meets, a human voice before the communicator exists. Proposed greeting for this first meeting only (later visits use the greetings already written): *"Tavares, yard foreman. You'll be the Captain. Welcome to my dry dock. She's finished: every weld chalked, hull sound, and I signed her off myself. Lt. Washington is waiting for you in the launch bay. Tap her hull when you want to go aboard."* His orders are the same three: Get a quote, That's all, Splash now (Splash now is refused on the first visit: *"Not today, Captain. She has not been to sea yet."*).
4. **Aboard: the Launch Bay.** The Captain taps the Aqua Nova (the existing tap-the-submarine step into the Launch Bay). **Washington meets him there**, in person, with his existing first-meeting speech and the existing directions to the quarters ("ARIA tells me your communicator pin is on the desk in your quarters..."), unchanged. Today this fires right after the sign-in; the proposal moves the trigger to *the first time the Captain enters the Launch Bay*.
5. **The quarters, ARIA, the bridge** are unchanged: logbook on the desk (M.LOG-0001), the PED on the bed, the pin on the desk, then ARIA, then the ship tour to the bridge.

## M.LOG-0001, proposed text
The mission statement paragraph (your words) is **verbatim**. Two sentences change. First paragraph opens with where the Captain is; third paragraph is unchanged except for the sentence about the yard.
> {captain},
>
> On behalf of the United Oceans Alliance, welcome to Woods Hole, and congratulations on your new command of the world's most advanced submarine ever built. The Aqua Nova Deep Sea Vessel (DSV) represents mankind's desire for exploration and discovery, not of distant stars, but of the depths of our oceans at our feet. Your mission is to seek out new life where no light has ever reached. To explore, rescue, and protect. You are to become the guardian of the ocean, for beneath the waves lies our future.
>
> This is your digital logbook. Mission orders, results and discoveries are recorded here, and each mission entry is also a save point you can return to. Please keep it up to date.
>
> **The yard has finished her; Mr. Tavares will see you aboard.** Your PED is on your bed and your communicator pin is on your desk. Collect both. Put the pin on and call ARIA, your Executive Officer. She will show you the ship. Your orders will follow.
>
> With confidence,
> Admiral Catherine Okafor
> Director of Operations, United Oceans Alliance (U.O.A.)

The four tasks stay the same. (If you prefer, the bold sentence can also open the letter; nothing else changes.)

## Where the PED and the pin are
**Unchanged:** the PED on the bed and the pin on the desk, in the quarters. The sign-in happens on a PED screen as today (it is the arrival terminal, not the Captain's own PED, as now). I recommend not moving them: the first mission, the ship-tour and the hints all expect them there, and the walk through the corridor is how the player learns the ship.

## The order of the first crew meetings
1. **Manny Tavares** (yard foreman; a contact, not crew), at the dry dock, by voice and face.
2. **Lt. Andre Washington**, the Launch Bay, face to face, before the communicator.
3. **ARIA**, on the communicator, after the pin (as today).
4. **Marcus Chen, Nicole Brooks, Alex Torres**, on the bridge, when the Captain walks in (as today).
5. **Dr. Samira Patel** (the lab) and **Chief Doyle** (engineering) when the missions open their rooms (as today).

## What it needs in code (small)
`start: { "scene": "drydock", "signIn": "arrival", "signInLocation": "Dry Dock" }` on `SeaTrials.json` (the start-block engine already reads `scene` and `signIn`; `signInLocation` and the first-meeting variant of the sign-in's order line are new, a few lines in `intake.js`); a first-meeting greeting in `manny.js` that plays once (`progress.met.yardForeman`); Washington's greeting moves from "after sign-in" to "first entry into the Launch Bay" (one trigger in `app.js`); the Dry Dock screen opened at the start (`scene.show('drydock')`); the Manny dialogue opened by the first sign-in's acknowledgement. No mission file changes. A test walks Dry Dock, Manny, Launch Bay, Washington, quarters.

## Questions for the owner
1. **Manny's first line**: is "Tap her hull when you want to go aboard" right, or do you want him to open the airlock door himself in the story (no tap)?
2. **The Voss note** in the identification record stays. Do you want Manny to mention her (for example *"I built her hull under Captain Voss. I do not know why she left, and I do not ask."*) as a hook, or keep it for later?
3. **Okafor's note** says "welcome to Woods Hole" in place of "welcome aboard". OK?
4. **The hull**: at the start the yard has nothing outstanding. Do you want the first trip to dry dock later (after the trials) to start with a damaged hull for the first "UOA pays" bill, as it does now?

- **Free Play (this push).** `data/logbooks/FreePlay.json`, id `LB-FreePlay-740816`, name "Free Play", kind `freeplay`, `campaignId: "free-play"`, `missions: []`. Its `start` block (no `seed`): `crewMet: "all"`, `rooms: "all"`, `stations: "all"`, the sea-trials and first-survey flags, deep water at 50 m (the same candidate points, 3,000 m or more), scene `bridge`, `offers.firstMinutes: 1`, neutral sign-in. M.LOG-0001 is short and in ARIA's voice: *"ARIA, mission log. Free Play. You have the ship, Captain, and the crew are at their posts. UOA Operations will send you orders at Comms, and anyone else on the water may call. Tell me what you want to do."* It does not list what is open. **No introductions:** `crewMet` now also switches off every first-time speech that goes with a person (`progress.met.<id>` for each crew member and `yardForeman`; `labIntro` and `grantTalk` with Dr. Patel; `sonarIntro` with Alex). I searched `app.js`, `crew.js`, `rooms.js`, `unlocks.js`, `trials.js`, `aria.js`, `chat.js`, `topics.js` and `bayops.js`: those three flags and `progress.met` are the only first-visit introductions. The ARIA hints and `trials.js` run only for active story missions, which Free Play has none of. The "being readied" first-launch lines (`bayTold`) are a courtesy for each craft, not an introduction, so they stay. `tools/freeplay_test.py` opens the communicator with all seven crew, walks every room, waits out the lab tour's delay, and does a first undock with the sonar off: no introduction anywhere (I checked the detector: with `crewMet: "none"` the same walk shows Marcus's introduction and Dr. Patel's lab tour). **Mission mode code removed:** `missionMode.js`, `MissionMode.json` and `mission_mode_test.py` are gone; the kind is now `freeplay` (`START_PATHS`, `newGame.js`; `MISSION_SHELVED` and the single title button stay); an old save with kind `mission` restarts into Sea Trials. Free Play is reached through the logbook shelf once step 5 and the UI page exist.
