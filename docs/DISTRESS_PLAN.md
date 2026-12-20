# Distress call: Nicole asks nearby ships for help (B-092, B-093, B-094; a plan, nothing built; 2026-12-20)
Owner ideas: Nicole can send a distress call for the ship; a friendly ship pulls alongside and adds one more repair team while alongside; assistance can include fighting off a common enemy (an armed ship engages enemies that are an enemy in the standings); it works only with a usable comms means (VHF, HF ...) and follows standard comms capability (VHF reaches a ship or a submarine only inside radio range, and so on).

## What exists
- **Traffic ships** (`traffic.js`): each has a `faction`, a `stance` (friendly, neutral, wary, hostile), a position, speed and a course; kinds with arms or a service role: `patrol` (CGC), `navy` (CNS), `navysub`, `harbour` (CGS), `research`, `tender`, `dsv`. A reacting vessel already moves toward or away from us (`v.dyn`, `drawn`, `spooked`, `fleeFrom`, with the new speed ramp: a responder will take real time to arrive).
- **Standings** (`reputation.js`): seven groups, -100..+100, `groupOf(faction)`, `isEnemy(group)`, `tier(f)`. "Common enemy" = a vessel whose group `isEnemy`, or `stance === 'hostile'`, that the responder's own group also treats as hostile (its stance toward us is friendly or neutral and its own enemies list contains the other group).
- **Comms model** (`commsModel.js`): HF, VHF (line of sight: `Math.min(rangeOf(c), vhfNm(s))`, the mast's height), UHF/SAT (buoy or relay up), LASER, LPI (acoustic, 25 nm, 6 nm in super cruise; submarines hear LPI only). A band works only when its antenna is up (`bandOpen`, `antDepth`); `canTransmit()` says if the active link transmits. CH 16 (156.8 MHz) and the HF distress watch frequencies (2.182, 4.125 MHz) are already there as `GUARDS`.
- **Repair teams** (`engineering.js`): `TEAMS = 2`; each repair takes a team first, two teams on one job do it in half the time; `busyTeams()`, fires and floods use teams too.
- **Alongside** logic: the Tern rescue (`crewRescue.js`: `alongside` timer, `onScene`) is the model for a craft being alongside.
- **Nicole** (comms officer) already takes the Captain's orders through the communicator (`stations/crew.js` orders list) and holds lines.

## The order
"Nicole: send a distress call." One order on the communicator (a held line with answer orders if a choice is needed, no popup). She tries the best usable band in this order: VHF CH 16 (if the VHF mast is up), HF distress watch, UHF (satellite, relays to the fleet) and LPI (for submarines only). She says which band and whether anyone answered, and why not if nothing can be sent ("Our masts are down, Captain; we need periscope depth" / "VHF is line of sight and nobody is within 14 miles").

## Who can hear (B-094)
- A vessel hears a call on a band if: the band can transmit (`canTransmit`), the vessel can receive on it (VHF: within `min(range, line of sight)` of our mast and its own; HF: the HF range, `rangeOf`; UHF/SAT: anywhere, but only vessels with satellite comms; LPI: within `lpiRange()` and only a vessel that has LPI: submarines), and the vessel is alive and not out of action.
- A submarine answers VHF only if it is at periscope depth with a mast up (its depth <= `PERISCOPE_M`), LPI at any depth inside the LPI range. A surface ship does not hear LPI.
- Every responder is chosen from the vessels that heard: no cheating by distance.

## Choosing a responder (B-092)
- Candidates: vessels that heard, whose group's standing with us is friendly or better (`tier` friendly or allied) and whose stance is not hostile; ranked by a service role (patrol, navy, harbour, tender first; a research ship or a merchant can help only with repair), then nearest (time to arrive: distance / its speed).
- One responder at a time (the best). If it declines (a chance by standing and its own boldness; a merchant refuses to come near a hostile ship), Nicole says so and offers the next one. Cooldown below.
- Nicole reports: who, bearing and range, ETA.

## Arrival and the extra repair team (B-092)
- The responder gets a reacting course toward us (`v.dyn` with `drawn` set, its speed ramped by the new rate), slows as it closes, and comes alongside at 0.1 nm, matching our speed. Our own speed must be under a limit (say 6 kt, as for the bay); Nicole tells the Captain to slow if not, and holds the ship's course request.
- While it is alongside, engineering has **one more repair team** (`TEAMS + 1`, shown as a third team on the repair pages, named for the ship), for repairs only (not fires or floods, unless it is a CGC / harbour with damage-control gear). Two ships' teams on one job count as before (the work rate adds up per team, not a flat halving, so three teams: 3/2 of the time of two... kept as in `engineering.js`).
- It stays up to 30 game minutes or until the Captain releases it, or it must leave (hostile near, fuel). When it leaves Nicole says so; the team goes with it.

## Fighting off enemies (B-093, abstract and plain)
- On arrival, and every 10 game seconds while alongside or within 6 nm, an **armed** responder (kinds patrol, navy, navysub; or any with weapons in `traffic.json`) checks the vessels within 6 nm: those that are a common enemy (see Standings). For each, the responder "engages": nothing is drawn; the enemy is made to break off (its `fleeFrom` is set to the responder for 10 minutes, as a poacher flees our ping) with a chance by the responder's strength against the enemy's size and boldness; a hostile that is a bigger armed ship (frigate, raider group) may hold and be reported as "standing off".
- Nicole says it in plain words: "CGC Beacon is engaging the raider and the raider has broken off", "the raider is standing off from CGC Beacon". No new weapon rules, no damage to either side, no kills. The existing rounds (MAKO) still work as they do and the responder can be hit by an enemy round (arms.js: a defended-other outcome gives standing).
- Standing: asking for help and getting it costs nothing; firing on a vessel of a group that is an enemy of the responder gives the responder's group a small plus (`applyOutcome('assisted', ...)`). Refusing a hail by a hostile moves standings as today.

## Limits, cooldown, cost
- Cooldown 60 game minutes after a call, so the Captain cannot summon a fleet; one responder at a time; a called vessel will not answer a second call within 6 hours.
- A distress call is heard by everyone on the band, including hostile and neutral vessels: it **gives away our position** (the way an active ping does: `emit('cruise-noise')`-style event: hostile vessels within 14 nm react as to a noise). The Captain is told this before sending (Nicole: "this will tell everyone within VHF range where we are").
- Cost: no money. A helper alongside for repairs can charge supplies (a small `supplies` cost from `economy.js`, e.g. 2 percent) if it is a commercial ship; a naval one is free. The standing of the group rises a little when it helps.

## What the screens need
- Comms/crew: Nicole's order "Send a distress call" in the orders list (`stations/crew.js`) with the same held-line answers pattern; her lines from Story (the call, the answer or the silence, the ETA, alongside, engaging, leaving).
- Engineering: the repair page shows a third team while alongside (name of the ship); `busyTeams`/`TEAMS` read from a function (`teamCount()`), not a constant.
- NAV: the responder's mark with its ETA line; once alongside, a small "ASSIST" tag.
- A status line on the Comms contacts page for the responder (MET: it answered).

## Tests
- Comms rules: VHF reaches only within line of sight; a submarine below periscope depth does not answer VHF but answers LPI; no usable band means Nicole says why and nothing is sent.
- Choice: the nearest friendly service ship that heard is chosen; a hostile or neutral one never; none heard means no one comes.
- Arrival: a responder closes and ends alongside; slowing needed; the third team appears and a repair on two teams takes less time than on two alone; it leaves after 30 minutes or on release.
- Combat: an armed responder makes a common-enemy vessel within 6 nm flee; an unarmed one does not; a neutral vessel is not touched.
- Limits: cooldown; the call gives away our position (a hostile within range reacts).
- Save/load: a responder alongside survives a reload.

## Questions for the owner
1. A third team only for repairs, or also for fires and floods?
2. Does the call give our position away to hostile ships (proposed: yes, it is a radio call)?
3. Should a merchant ship be allowed to come (repairs only, no fighting)?
4. A cost in supplies for a commercial helper, or always free?

## Built (2026-12-20), with the owner's answers
- **Owner's answers:** an armed responder only raises an enemy's chance to break off (no guarantee); the call gives our position away (a hostile ship that hears it may react by its boldness, and the Captain is warned first); the extra team works on REPAIRS only (our own teams are freed for floods); ANY friendly ship may come for repairs, only ARMED friendly ships for a call for defence, neutral and hostile never; the cost is SUPPLIES, charged when the helper leaves (by kind and minutes alongside), in Nicole's report.
- **Code:** `distress.js` (state `mission.distress`; `ask`, `callFor('repairs' | 'defence')`, `cancel`, `release`, `hears(v, band)`, `usableBands`, the per-step hook, `helperInfo`; Nicole's lines are in its `LINES` table for Story to rewrite), `engineering.js` (`helperTeams`, `teamCount`, repair entries with `helper: true`, `dropHelperRepairs`), `traffic.js` (a vessel with `assist` is moved by distress.js; `fleeFrom` is cleared when a reacting vessel is far), `stations/crew.js` (Nicole's orders: Send a distress call, Distress call: for repairs / for defence / cancel, Release the helper), `sonar.js` and `traffic.js chartShips` (`rec.assist`), `pxNav.js` (the ASSIST tag with its ETA), `stations/eng.js` (the team count).
- **Numbers (`D` in distress.js):** cooldown 3600 s (300 s unanswered), the same ship again after 6 h, stays 30 min, 6 kt to come alongside and 10 kt to fall away, HF reach 60 nm, defence check every 10 s within 6 nm with a chance of strength / (strength + theirs) x 0.35 (patrol 0.5, navy 0.8, navysub 0.7).
- **Tests:** `tools/distress_test.py`.
