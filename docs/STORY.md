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
`python3 tools/smoke.py`, the related tests (`crew_orders comms_wording mission trigger transcript notices`), Do NOT run the full suite (owner, 2026-12-10: the integration session runs it once on the merged build). `python3 tools/update_sw.py` before each commit. Commit with the two trailer lines from the session instructions, push `story`, never open a PR. Keep a "Needs the owner" list in this file.

## Map of the story (audit, 2026-12-10)
**Hand-written missions** (`data/missions/`, order in `index.json`): `meetTheCrew` (First Contact, ARIA, the pin) → `shipTour` (Know Your Ship; Okafor's commissioning mail) → `seaTrials` (12 objectives: Trials AO, 300 m, full speed, super cruise, push-her speed steps; escort ships; Okafor's welcome mail) → `navLesson` (Charting a Course, Vineyard Ledge) → `remoraCheckout` → `labBench` → `firstSurvey` (reef water and ledge core, UOA grant mail) → `mysticReef` (Home by the Reef; dry dock, yard bill, commissioning mail). All are tutorials. Each has `logBriefing` / `logOutcome` (Captain's log voice). Logbooks: `data/logbooks/SeaTrials.json`, `MaidenVoyage.json`.

**Generated work:** `data/gen/phrases.json` (176 notes, 5 requesters, 39 pools, 7 decisions, 15 debrief lines), used by `tablet/js/missionGen.js`.

**Contacts:** `data/contacts.json` holds 4 people (Okafor, Mitchell, Webb, Tavares). `data/commsContacts.json` holds 8 stations; `halcyon` is hidden and silent (`distress: true`, HF 4.125 MHz, 40.3 N 69.5 W, reply "...power failing... we need help...").

**Crew speech in data:** ARIA and crew topics in `tablet/js/topics.js` (79 lines, `T(id, label, {talk}, text)`: voss ×3 (ARIA, Patel, Washington), ao, okafor, auras, why security, old frequencies...). Radio-room gossip in `tablet/js/chat.js` (264 lines; Voss lines unlock by `min`).

**Crew speech still in code** (candidates to move to data, in this order of churn):
1. `tablet/js/app.js`: about 120 `say(` calls (events: AURA link loss, arrivals, casualties, research, grants, ARIA nudges, room entry lines).
2. `tablet/js/stations/crew.js`: `INTRO`, `GREET`, `ACK`, `SAY`, `TREE`, `CONTEXT`, `EMERGENCY` tables (order wording is tied to `ORDERS`; `crew_orders_test.py` checks agreement).
3. `crewRescue.js` (11), `auraView.js` (19), `defense.js` (7), `arms.js` (7), `commsModel.js` (6), `traffic.js` (6), `missionGen.js` (8), `economy.js` (3), `dock.js` (4), `trials.js` (2), `aria.js` (2).

**Gaps found (the story the bible promises and the game lacks):**
- **Halcyon has no mission.** The contact exists, but nothing activates it (`mission.comms.active`), so the first real choice cannot happen. The bible also notes it lies outside the AO today, so answering means crossing the line.
- **The Voss thread is three topic lines and one gossip line.** There is no progression and no reveal, only ARIA declining to speak.
- **Nothing after `mysticReef`** except generated work. No chapter that carries the theme (sea floor as a resource) in a hand-written way.
- **Manny Tavares has no voice** on the communicator (design question below).
- Depth steps beyond 300 m are an idea only (bible).

## Done (this session)
- Branch `story` created from `tablet`; the audit above.

## Next
1. Move the `app.js` event lines to a data file, one group at a time, each with its test (`crew_orders comms_wording transcript notices`). No wording changes in the same commit.
2. Draft the Halcyon mission (activate, scan, tune, hail, decide) as a proposal in this file for the owner before writing JSON.
3. Draft the Voss thread beats (what ARIA may reveal and when) as a proposal.

## Needs the owner
- Halcyon: should answering it cross the AO line with no penalty, a warning from Okafor, or a reprimand? (A design choice; I will not guess.)
- Voss: what did ARIA see? Only the owner can decide the truth; I can offer three options.
- Does Manny Tavares become a caller on the communicator?
- Should later depth steps (1,000 m, 3,000 m, 6,000 m) unlock through missions?

## Bugs routed from the integration session (2026-12-10)
**B-001 mission log voice: done.** Mission logs are now ARIA's: "ARIA, mission log." and "ARIA, mission log, supplemental." (`missionLog.js`). The six hand-written missions' `logBriefing` / `logOutcome` were rewritten in ARIA's voice, and each briefing ends "The Task list on the Captain's PED has been updated." (the game says PED, not PDA). Generated missions use the same default line. Manual updated (Logbook). `missionlog_test` and `transcript_test` follow the new prefix.

**B-005 Silent Survey Ship:**
- (b) **Done.** Reports no longer say "game time" (`reports.js` header: the clock only).
- (c) **Decision.** The cut-off is "on scene" (the Aqua Nova within 3 nm), as `docs/MISSION_GENERATOR.md` always said, but the offer letter said "Finish by". It now says "Be on scene by". Arriving after it already ends the mission as `too_late` (`missionGen.js`, tick). After arrival there is no clock: the Captain may take as long as needed. If the owner wants the report to count too, that changes play; see below.
- (e) **What the game does.** Sleep runs in real time: one hour asleep is one hour of game time, and ARIA has the con. Time does not pause, except that an incoming offer waits for the Captain (half an hour after waking at least). So ARIA finding the ship while the Captain sleeps is the game working as built.
- **Needs code (for the integration session to route):**
  1. (a) The wake-up briefing (`away.js`, `briefing()`) must name the vessel found. Add an away event when a mission contact is identified or reached (name from `makeVessel`) and print it in the timeline.
  2. (d) A generated mission has no `logOutcome`, so its closing log is the one-line default. `finish()` in `missionGen.js` should set `def.logOutcome` from the outcome (what was found, what was done, who was saved, the contract) before `mission-completed` fires. I can write the phrase pool in `phrases.json` once the code reads it.
  3. (b) Guide the player to the right report: the Comms report picker should name the one the mission asks for (the objective says "Send your report to the requester from Comms"; the three kinds are Science, Position, Action).
  4. The Tern was not seen leaving the bay (sent to `bugs`).

## Needs the owner (added)
- Silent Survey Ship deadline: now "be on scene by". Should lateness also scale the contract pay (for example arriving in the last quarter of the window pays less), or is `too_late` enough?

## Words for the tracking session (2026-12-10)
Checked against `docs/STORY_BIBLE.md` (Alex reports only when sure; plain naval speech), the first-person rule and the no-popups rule (both lines go through `say(...)` to the communicator, with a notice banner only):
- **WE ARE HEARD** (`reactToNoise`): keep as written. Poacher: "The trawler bearing 045 has heard us under way, Captain. She is running." Others: "Captain, the cutter bearing 045 has heard us under way. She has turned toward us." Both are first person, say what Alex knows (she reacted) and not what he guesses.
- **AIS DOES NOT MATCH**: keep as written ("...says on AIS that she is X, a trawler, but she does not sound like one. Her screw is wrong for that ship. I would not trust her AIS."). Alex only speaks once the screw is heard clearly, which fits his rule. No code change needed.
- `comms_wording_test.py` does not cover these two lines (it checks report names and the yard bill). Nothing to change; they are not tested for wording.
- False contacts and "probable": waiting for group C. Alex's voice there: he says "probably" aloud and names what would make him sure (see the "probably" topic in `topics.js`).

## Ideas (not built)
- **The Honest Merchant** (needs T-10, spoofed AIS). UOA Operations asks the Captain to confirm a bulk carrier's passage: her AIS says she is the *Cape Resolve*, on a lawful route through a sanctuary. Alex hears her screw and it is wrong. The Captain may shadow her quietly (passive only; a ping warns her), hail her, or report her to the harbour authority. Outcomes: the real *Cape Resolve* turns up elsewhere and is cleared (a small thank-you from Cdr. Mitchell, who knows every vessel by sound); the impostor is a smuggler or a poacher fleet's mother ship; or she slips away and the log records what was seen. Theme: what is the sea floor being used for, and who is allowed to look.
- **Ghost Ship** (needs T-10 and a sanctuary). The Harbour Authority asks about a trawler that is logged in two places at once. Alex finds one honest boat and one dark vessel carrying her AIS over a closed area. Decision, as in the poaching missions: warn her off, document her, or withdraw. The honest crew say thanks, because their licence was at risk.
Both reuse the existing contact type (go, identify, decide, report) with a new `reason` and a phrase pool in `data/gen/phrases.json`; the vessel record needs the spoof flag from `tracking`.

## Words for tracking group C (2026-12-10)
Checked against the bible (Alex reports only when sure; plain naval speech), first person, and no popups (all go through `say(...)`, banner only). Final text:
- **NOT A SHIP** (`traffic.js`): keep. "Captain, the contact bearing 045 is not a ship. It is a whale: a natural sound." Optional trim: "It is a whale. Natural sound." Alex says it only after the contact is identified, so he is sure. Fits his rule.
- **CLASS CORRECTED**: keep. "Captain, a correction on the contact bearing 045: she is not a trawler. She is MV Cape Resolve, a bulk carrier." A sonar operator owning a mistake in one line is right for him.
- **MARK CORRECTED** (`sonar.js`): keep. "Captain, S3 is identified: MV Cape Resolve, Neutral. You had her marked Hostile." (Track numbers are crew speech; the bible uses S1, S2.)
- **LINK UNDONE**: the speech is fine ("S2 is not S1 after all: they are different ships. I have split them."). **Change the banner** to **TRACKS SPLIT**: "link" and "undone" are the code's words.
- **Lost-contact reasons** (display text, `sonar.js`): `MAST DOWN: AIS LOST`, `OUR OWN NOISE: 100 KT`, `TOO DARK TO SEE`, `BEYOND EAR RANGE: 30 NM, WE HEAR 12`, `FADED: SIGNAL TOO WEAK` read well as a watch officer's board. **Change** `EYES UNDER WATER: MAST DOWN` to `NO VISUAL: MAST DOWN` (the first reads as a pun and sits beside `MAST DOWN: AIS LOST`). No other change.
- **"Probable: whale (48%)" then "Natural sound"**: fine as display text. Alex's spoken "probably" line is already in `topics.js`.

## Ideas (added, not built)
- **Natural sounds as log text.** When a false contact is resolved, ARIA could add one line to the log or Alex's talk. Draft lines, one per kind: whale: "Alex heard a whale at 045, singing, with no ship under it. I have saved the recording for Dr. Patel." Rain squall: "A rain squall at 090: it sounded like a ship until Alex checked it against the weather. No ship." Ice: "Ice, grinding, to the north. Not a ship, and not somewhere we want to be loud." Seabed noise: "Seabed noise off the shelf, a slump or a seep. Dr. Patel asked for the position." Needs a phrase pool in `data/gen/phrases.json` (for example `natureNotes`, keyed by kind) and one code hook where `natureSaid` is set; wording is ready on request.
- **Who Is She Really** (misclassified ship, needs group C). A harbour request: "A ship has been reported as a trawler, and the fishing licence does not match her track." Alex first hears "probable trawler (60%)", then corrects to a research vessel or a patrol boat. Decision: tell the harbour, or keep quiet because she is a friend. Theme: who gets to look at whom.
- **The Two Ships With One Name** (spoofed AIS; see The Honest Merchant and Ghost Ship above). A twist: the honest ship is the one that asks the Captain to keep quiet, because her owner has a reason to hide her route.

## Late arrival pays less (owner's answer, 2026-12-10): handoff for the code
The owner: arriving late on the Silent Survey Ship must **greatly reduce the pay**. The pay maths is in code, not in the mission data (`OUTCOME_PAY` in `economy.js`; `finish()` and the `tick()` deadline check in `missionGen.js`), so I have not changed it, and I have not changed the offer text either: it would promise a rule the game does not yet apply. For the integration session to route to `bugs`:
- **Rule.** The window runs from acceptance to `deadlineAt`. If the Aqua Nova reaches the site (the `near` flag, 3 nm) **in the last quarter of the window**, the contract pays **25%** of what the outcome would pay (so `assist` pays 0.25, not 1; `document` and `warn_off` scale the same way). Earlier arrival: full pay. After `deadlineAt` with no arrival: `too_late` stays (0.15). Record the arrival time when `near` is first set.
- **Scope.** Apply to contact missions with a `deadlineH` that are **not distress calls** (Vessel in trouble, Silent survey ship, Poachers in the closed area). Distress calls keep their casualty clock (`too_late_rescue`, saved/lost). Surveys and patrols have no deadline, so they are unchanged. Hand-written story missions have no deadlines.
- **Words to add to `data/gen/phrases.json` when the code lands** (I will write them in the same push on request; the variable `{late}` would be the clock time of the last-quarter start):
  - `time.deadline`, one added line: "Please be on scene within {hours}. Arrive in the last quarter of that time and the contract pays a quarter of the fee; after it, almost nothing."
  - The objective text for `go` (`missionGen.js`): "Reach the reported position by {late} for the full fee, and by {deadline} at the latest."
  - ARIA on arrival, if late: "We are on scene, Captain, but the window was nearly closed. The fee drops to a quarter."
  - Debrief: one line per late arrival in `P.debrief` (key `assist_late`, `document_late`, `warn_off_late`): "UOA noted that we arrived late. The fee is reduced to reflect it." No "game time" anywhere.
- **Test to add:** accept a contact mission, set the clock to 80% of the window, set `near`, finish with `assist`: `def.gen.paid` equals 0.25 of the full amount; at 50%: full amount.
- **MANUAL.md:** update the Orders chapter in the same commit as the code (what the player will notice): "Be on scene by the time in the letter. Arrive in the last quarter of the window and the contract pays a quarter." I will write that paragraph then; I have not put it in now, because the manual must not describe a rule the game does not apply.

## Pattern: what is automatic and what is a nudge (B-024, 2026-12-12, for the owner's review)
**Rule.** A crew member **acts by themselves** (one short line, no questions) when the step is routine, safe, and follows an order the Captain already gave. A crew member **asks** (a held line with answer orders) when the step needs the Captain's choice: it spends time, power or the bay, risks something, or can wait. They **never order the Captain**; the orders on the menu are for the Captain to answer. With the Captain asleep or away, the crew take the routine answer and say so in the briefing.

| Event | Who speaks | Automatic or nudge | Orders (the Captain's answers) |
|---|---|---|---|
| Remora comes alongside | Dr. Patel | Nudge: "Request to bring her aboard?" | Bring her aboard / Remora: stand by |
| Remora's samples unloaded, one by one | Dr. Patel | Automatic (short action line) | none |
| All samples on the bench | Dr. Patel | Nudge: offers to start the analysis | Start analysis / Analyse later |
| An analysis finishes | Dr. Patel | Automatic (finding filed, grant noted) | none |
| Tern comes alongside | Nicole, for Lt. Washington on the Tern | Nudge: "requests to dock" | Cleared to dock / Tern: stand by |
| Tern on scene, tied up, repairs or survivors, the way home | Nicole | Automatic: a few play-by-play lines | none |
| Survivors aboard the Tern | Nicole, then asks for the medical bay | Automatic report; the bay request is a statement the Captain may act on | none |
| AURA alongside, ship too fast | Marcus | Nudge (built, B-006) | Slow for the recovery |
| AURA alongside, ship slow enough | none | Automatic (taken aboard) | none |
| AURA link lost or back | Alex | Automatic report, short | none |
| A generated mission closes | Nicole | Nudge: offers the debrief | Send the debrief / No debrief |
| New orders or a distress call arrive | Nicole | Nudge (existing offer) | Accept / Decline in Comms |
Applied in this session: Remora, Tern, lab, debrief. AURA recoveries already follow it.

## Done (2026-12-12)
B-017 (Alex: "...is not a ship. It is a rain squall."; the `natureNotes` pool is removed). B-019 and B-023 (requests with orders; Tern play-by-play pools under `crew.tern` in `phrases.json`). B-024 (lab offer; pattern above). B-025 (the debrief: `crew.debrief` pool, `mission.lastEnded`, orders; the comms message format is the UI session's). B-030 (the AURA "telemetry back" line is short; the rule in it matches `docs/AURAS.md`: LPI means orders only, no manual flying, until it is inside the control link; the "depth makes no difference, speed does" rule is for tracking to confirm, and the line says nothing about it).
**How to test, one line each:** `tools/alongside_request_test.py` (B-019 request, B-023, B-024, B-025 offer and text); `tools/bay_test.py` (the Tern waits for clearance); `tools/crew_orders_test.py` (every new order is in all four tables); play: send the Tern on a rescue and watch Nicole's lines.
**Code touched outside story files:** `traffic.js` (one line), `bayops.js` (`awaitClear`, `clearToDock`), `app.js` (handlers, one new import), `missionGen.js` (lines now read from `crew.tern`, `mission.lastEnded`), `reports.js` (the debrief), `stations/crew.js` (orders), new `crewLines.js`.

## Job 1: the generated-mission flow, step by step (audit, 2026-12-13)
Read from `missionGen.js`, `away.js`, `app.js` and `crew.js`, and checked against `missiongen_test.py` (contact, survey, patrol, distress; the seabed survey is covered by `survey_test.py`, and I did not play it through by hand: none of this was played by a person). **Automatic** means the crew do it alone (a short line, no question). **Nudge** means the crew ask and the Captain answers with an order. **Captain** means only the Captain can do it. Nothing here orders the Captain.
| Step | Automatic, nudge or Captain | Who speaks | Notes |
|---|---|---|---|
| 1. An offer is made (timer 0 to 12 h after the last report; distress calls every 10 to 40 h) | Automatic | none until it is delivered | With the Captain asleep the offer waits; it expires no sooner than half an hour after he wakes. |
| 2. The offer is delivered (needs a link; a distress call needs none) | Nudge when there is no link: Nicole offers to float the comm buoy | Nicole | Fixed this session: she used to say "bring an antenna up". Order: *Float the comm buoy*. |
| 3. Accept or decline | Captain (Comms) | none | Declining an optional offer costs nothing. |
| 4. ARIA's mission log is written | Automatic | ARIA ("ARIA, mission log...") | A save point. |
| 5. The trip: waypoint, course, speed | Captain | Marcus reports | The long commute is on purpose. Asleep, the XO holds the course and stops at the limit set; the wake-up briefing says where we are. |
| 6. Arrival (within 3 nm) | Automatic | Nicole or ARIA says so; the wake-up briefing names the vessel | Late arrival (last quarter of the window) pays a quarter; ARIA says so. |
| 7. Identify the contact | Captain | Alex reports what he hears | Scan, sweep or hail. |
| 8. The decision (help, document, warn off, withdraw) | Nudge | ARIA | Held until the Captain answers; it never decides alone. |
| 9. Help or rescue: launch and fly the Tern | Captain (Tern orders) | Washington launches on the Captain's order; Nicole relays the Tern | Repair help runs by itself once the Tern is alongside; a rescue is the Tern's job under the Captain's orders. |
| 10. Tern play-by-play (on scene, tied up, repairs or survivors aboard, the way home) | Automatic | Nicole | A few lines only. When the Tern is full or survivors wait, Nicole asks whether to call her home (*Call back the Tern*): fixed this session, it used to say "call her home". |
| 11. The Tern asks to dock | Nudge | Nicole | *Cleared to dock / Tern: stand by*; the crew clear her if the Captain is away. |
| 12. The report to the requester | Nudge: Nicole offers the report the mission asks for | Nicole | *Send a science / position / action report*; the picker marks the one asked for. |
| 13. Pay, reputation, the requester's reply | Automatic | the requester's mail | Late, withdrawn and too-late outcomes have their own lines. |
| 14. ARIA's closing log | Automatic | ARIA | One of the `logOutcome` pool lines. |
| 15. The debrief | Nudge | Nicole | *Send the debrief / No debrief*. |
| 16. The next offer timer starts | Automatic | none | |
**Checked and found rough, fixed:** crew who instructed the Captain (the Nicole "bring an antenna up" line, the Washington "slow below 8 knots and I will send her" line, the "call her home" line); lines that were not in data (the Tern and offer lines now come from `phrases.json` under `crew`).
**Found, not fixed (for the owner or a later session):** an offer that arrives while a held line is open is delivered by mail and a notice, with no clash, but two held lines from Nicole can stack up to three; the oldest ordinary line is dropped first, as designed. The rescue's first Patel brief explains how the Tern must dock; it reads as instruction and could be trimmed once the owner has played a rescue. Pay, reputation and supplies follow the owner's stakes (damage and time can cost more than a payout recoups); I did not change them.

## Job 2: the Mission start (2026-12-13)
**What it is.** A second starting logbook, `data/logbooks/MissionMode.json` (`kind: "mission"`), next to `SeaTrials.json` (the Campaign). Its `seed` block says what the start does; `tablet/js/missionMode.js` applies it once (`progress.seedApplied`). Applied seed: every room open (`progress.roomsOpen`), every crew member known, no station gate (`progress.gated` is only set by a Campaign start), the Captain signs in on the PED (the same sign-in as the Campaign, `intake.js` with `mission: true`: place-neutral wording, no Launch Bay, no quarters, no Voss; it takes his name; automated tests get the name Alex Mercer without the form), the eight story missions marked completed so none can start, `seaTrialsComplete` and `firstSurveyComplete` set, and the Aqua Nova placed at the first of six candidate points whose sea floor is 3,000 m or deeper (checked against the chart data; fallback 37 N 65 W), at 50 m, undocked. The first offer comes one game minute after the start (`seed.firstOfferMinutes`, `startOffers` in `missionGen.js`); a distress call may follow. The game starts on the bridge (the sign-in shows over it), not in the logbook. Campaign is unchanged.
**How to start it today.** `saveManager.restartFresh('mission')` (or `restartGame('mission')` in `persist.js`, which then reloads) replaces the active logbook with the Mission start. `restartGame('campaign')` goes back. A plain "Restart from the beginning" keeps whichever kind the logbook is.
**What UI needs for the start choice "Campaign / Mission":** on the splash (before "Board the Aqua Nova") when there is no save, or in the Logbook's restart: two buttons, **Campaign** (calls `restartGame('campaign')`, or does nothing on a first run) and **Mission** (calls `restartGame('mission')`). On a first run, with no bookshelf, `bootstrap()` still loads the Campaign; for a Mission first run the splash should call `restartGame('mission')` once the page is ready (it needs a mounted logbook). No other change: the seed does the rest. Show which kind the active logbook is (`saveManager.getActiveLogbook().kind`, absent means Campaign).
**Money and supplies (owner, 2026-12-13):** starting money is the default (`START_FUNDS` in `economy.js`) and supplies are full (100 percent). The seed does not touch the economy, so the defaults apply; the story missions' money rewards (sea trials, first survey, Mystic Reef) are not granted. `mission_mode_test.py` checks both. **Not decided (for the owner):** whether the Mission start may later unlock the story missions as optional extras.
**Test:** `python3 tools/mission_mode_test.py`.

## Portrait briefs (for Assets, 2026-12-13; revised for diversity the same day)
Small head-and-shoulders portraits for the people who write to or call the Aqua Nova on Comms. One look per sender; keep new art to it (as for the crew, see "Appearance" in `STORY_BIBLE.md`). **Diversity (owner, 2026-12-13):** U.O.A. is the United Nations of the oceans, and in 2076 its staff and the people on the water come from everywhere. The set spreads age, build, skin tone, hair, dress and cultural background on purpose, so no two faces read alike. The backgrounds are plausible, not stereotyped: people are described as people, with ordinary working clothes and no costume. No real-country flags or insignia anywhere. Every description is plain: no weapons, no injuries, no hostility beyond a wary or tired face. Named people come from the bible and `contacts.json`; the others are invented roles, named by role, not surname, unless stated. Ages are ranges so the artist may choose.
| Sender | Who they are | Look | Background |
|---|---|---|---|
| **UOA Operations** (Admiral Catherine Okafor, Director of Operations) | A Black Nigerian woman, early to mid sixties, from a long-established family and a career in international institutions; retired rear admiral and now the head of the organisation, in the mould of a United Nations secretary-general: poised, diplomatic, composed. Exact in her words, patient, carries the weight of a board and several governments. | Deep brown skin, silver hair cut short and close to the head, high cheekbones, a long calm face with fine lines, gold-rimmed glasses on a fine chain. A beautifully cut deep-indigo jacket over a high-necked cream blouse, a single strand of pearls, a small U.O.A. pin, and a subtle woven headwrap or none (refined, never costume). Upright, hands folded; a level, courteous look. | A plain, quiet office: a chart of the Atlantic, a tall window with grey harbour light, a small blue U.O.A. flag (the organisation's own, no country's). |
| **UOA Accounts** (finance and contracts) | An invented desk accountant, late thirties, of South Asian background. Brisk, friendly in a tired way, never in a hurry to say no. | Warm brown skin, short black hair, a trimmed beard, rectangular glasses, a slight stoop from desk work. Shirt sleeves rolled, a U.O.A. lanyard, a mug in one hand. A half smile. | A tidy desk, a monitor with columns of figures, a pot plant and a child's drawing of a whale. |
| **Cdr. Sarah Mitchell, Harbour Master, Woods Hole** | A woman of Wampanoag descent (the people of this coast), early sixties, retired Coast Guard, eleven years running the harbour. Knows every vessel by sound; keeps her opinions to herself, mostly. | Warm tan skin, black hair streaked with grey in a long braid under a navy harbour cap, laugh lines, a strong build. A quarter-zip harbour jacket, binoculars on a strap. A dry, watchful look. | The harbour-office window, moored boats and a signal mast behind her. |
| **Dr. Thomas Webb, Research Coordinator** | A white Scottish-born marine ecologist, fifties. Wants data, not discoveries. Polite, long-winded, certain. | Tall and lanky, pale and freckled, thinning ginger-grey hair, a grey beard, round wire glasses. A rumpled tweed jacket over a lab shirt, a pen in his hand. A patient, slightly impatient frown. | A shelf of binders and sample jars, a whiteboard of graphs. |
| **Manny Tavares, Yard Foreman** | Fifty-eight, New Bedford, Cape Verdean-American, built the Aqua Nova's hull. Slow to speak, exact, dry. | As in the bible: deep brown skin, stocky, a white-grey buzz cut under a white U.O.A. hard hat, grey moustache, reading glasses on a cord, a welding mask pushed up on the hat, navy coveralls with TAVARES over the pocket, chalk in his fist. | The dry dock, hull plates behind him, a small chalk anchor on a weld at his shoulder. |
| **Fisheries Enforcement Office** | An invented senior fisheries officer, mid-forties, Pacific Islander (Samoan or Maori heritage). Fair, careful with words, has heard every excuse. | A broad, strong build, warm brown skin, long black hair in a thick braid over one shoulder, a small bone-carving pendant. A pale green uniform shirt with an epaulette and a fish-and-wave badge, a clipboard. A level, slightly sceptical look. | A quay with fish crates, a patrol boat tied up behind. |
| **Coast Guard Rescue Coordination** | An invented watch officer, late thirties, of East Asian background (Korean or Japanese). Runs a rescue centre through the night. Steady voice, tired eyes, never raises it. | Slim, light skin, straight black hair cut short, tired eyes behind thin glasses, a headset around one ear. An orange-and-navy duty jacket with a Rescue Coordination patch. Focused, calm. | A dim operations room, screens with chart lines, a clock on the wall. |
| **Nantucket Harbor Office** | An invented deputy harbour clerk, mid twenties, Latina (Colombian or Mexican heritage) from a sailing family. Cheerful, talks too much about the weather. | Small and quick, tan skin, a thick dark braid with sun-bleached streaks, freckles. A sailing jacket over a harbour-office polo, a radio at the shoulder. An easy grin. | A small wooden office, a wall of tide tables, a ferry through the window. |
| **FV Marguerite** (the trawler skipper) | An invented fishing skipper, mid fifties, of Azorean Portuguese descent, third generation on the water. Honest work, short on patience for paperwork. | Olive skin, deeply weathered, white stubble, thick grey eyebrows, a faded black wool cap. An oilskin bib over a thick jumper; heavy, scarred hands. A tired, honest face. | A wheelhouse with a worn wooden wheel, nets and a grey sea through the window. |
| **RV Gannet** (the chief scientist) | An invented chief scientist on a university research vessel, early thirties, Icelandic. Enthusiastic, overworked, always short on ship time. | Pale, freckled, red-blonde hair in a messy bun, round tortoiseshell glasses, a yellow headband. A fleece with a university patch, a notebook and a mug. A bright, hurried smile. | A cluttered ship's lab, a CTD rosette on the deck through the door. |
| **Meridian Free Colony** (the colony's administrator) | An invented administrator of an undersea colony, mid fifties, of North African or Arab background. Proud, careful, polite to the surface and wary of its governments. | Olive-brown skin, a neat silver beard, kind dark eyes, a soft, slow smile. A high-collared pale blue colony jumpsuit with a small colony badge, calm hands folded. A measured, warm look. | A curved window with blue water and soft light, a pot of green plants. |
| **Deepcut Mining Consortium** (the mining station's operations manager) | An invented manager of a seabed mining station, early fifties, a Chilean woman from a mining family. Blunt, well funded, short on patience for inspections. | Sturdy build, tan skin, short iron-grey hair, a square jaw, deep lines at the eyes. A company-orange work shirt under a vest, a white hard hat under one arm. A flat, impatient look, not unfriendly. | A control room with status screens, a map of leases on the wall. |
| **Abyssal Metals Cooperative** (a vent-sulphide co-op's spokesperson) | An invented spokesperson for a small mining co-op, early thirties, Filipino. Idealistic about the work, nervous of the Captain's questions. | Slight build, medium brown skin, a short undercut, a thin moustache. A patched co-op jacket, a tablet held a little too tight. A hopeful, guarded look. | A cramped station corridor with pipes and a hand-painted co-op sign. |
| **Concord Naval Command** (a foreign navy's liaison) | An invented liaison officer, early fifties, Central Asian background. Courteous, formal, gives nothing away. | Light olive skin, high cheekbones, short black hair silvering at the temples, a still expression. A dark naval uniform with plain rank bars and no decoration, perfect posture. | A bare grey office, an invented plain flag (no real national flag) in the corner. |
| **Atlantic Freight Lines** (a shipping company's operations desk) | An invented operations controller, mid forties, Afro-Caribbean (Jamaican or Trinidadian). Big ships, tight schedules, slow to change anything. | A tall, composed woman, dark brown skin, braids pinned up, large round glasses. A pressed white shirt, a company lanyard, a headset round the neck. A polite, flat smile. | A wall of vessel-tracking screens, a container ship lit on one of them. |
| **A poacher skipper** (Grey Net Fleet; the unmarked trawler's master) | An invented illegal-fishing skipper, late forties, who does not want to be identified. Wary, short answers, not a villain in the face. | Deliberately ordinary looks and no cultural marker, so the face suggests no group: weathered, unshaven, a hood or pulled-down cap shading the eyes, a plain grey work jacket. No weapons. A tired, closed expression. | A dim wheelhouse with no name or markings, a grey sea at the window. |
| **A pirate go-between** (Black Tide Syndicate; the voice on a lawless channel) | An invented go-between, forties, who speaks for a gang that sells passage and silence. Smooth, patient, watching what you do. | Deliberately ordinary looks and no cultural marker (as for the poacher): a slight build, neat short hair, a dark scarf at the neck, a quiet smile that does not reach the eyes, a faded jacket with the badge cut off. No weapons. | A shadowed cabin with a single lamp, the edge of a chart on a table. |
**Names.** The owner decided (2026-12-13): no rename. Admiral Catherine Okafor stays Okafor, a Black Nigerian woman. Her row is written to match; the other rows were adjusted so no two faces read alike (Mitchell is now of Wampanoag descent, the RV Gannet scientist is Icelandic).
**How to use:** the table is the source of the look; the Assets brief decides the format and style. New senders get one line here first, so the portrait and the text agree. Characters marked "invented" may be given a surname later by the story session; keep their look.

## Manny's dialogue in the dry dock (B-054, 2026-12-14): for UI
Logic and lines are done in `tablet/js/manny.js` (lines: `data/gen/phrases.json`, `crew.manny`). The screen is UI's. Open it when the Captain taps outside the submarine in the dry dock; it is a crew-style dialogue (Manny's portrait, his line, the orders as buttons), no popup.
- `greeting()` returns his opening line (it differs with work under way, damage with no quote yet, or nothing to do). Call it when the dialogue opens.
- `orders()` returns the order ids to show now: first `Get a quote`, `That's all`, `Splash now`. After a `Splash now` with work still under way it returns `Splash anyway`, `Wait`.
- `run(id)` does one and returns `{ ok, text, done }`: show `text` as his reply; `done: true` closes the dialogue (`That's all`, and the two splashes). `Get a quote` opens the existing quote pad; `Splash now` with nothing outstanding, and `Splash anyway`, undock a moment later.
- His warning ("the work is not done: <jobs> still outstanding...") lets the Captain choose and never decides alone. The existing Doyle question from an Undock order (`Finish the dock work` / `Splash now`) is unchanged.
- Test: `python3 tools/manny_test.py`. No new order ids in `crew.js` tables: these orders live in `manny.js`, not in the crew tables, so `crew_orders_test.py` does not cover them.
- B-051: the first greeting of Washington now says "ARIA tells me your communicator pin..." and "ARIA asks that you put the pin on and give her a call." I checked the other first-meeting lines: none has a pronoun without a name.
