# Damage model (design, no code yet)

Status: proposal for the owner's review (2026-12-13, from the bugs session). Nothing here is built. Wording stays plain and abstract: "damage", "repair", "disabled", "cut off". Numbers below are the game's current values, read from the code on 2026-12-13.

## 1. What exists now

**The hull.** `sim.s.damage` (0 to 100). `hull = 100 - damage - depth strain` (`sim.js` 928). Damage comes from doors open above 8 kt (`bayops.js` 253), from hits, and from pressure strain below 80% of crush depth. The yard at the UOA base mends the hull at 6% an hour, docked only (`HULL_YARD_PH`, `economy.js` 161). At sea nothing mends it.

**The ship's ten systems** (`engineering.js` 8-19). Each has a health from 0 to 100. Four relays feed them: A Propulsion, B Life support, C Sensors and comms, D Hotel. Power relays are a system of their own.
- Propulsion: sets the jets' top speed (`jetFactor`, `engineering.js` 91). This is the only system with a real speed effect.
- Relays: a system on a relay that is off, or whose relay health is 0, is not powered (`powered`, line 86).
- Scrubbers, O2, air charge, water, heating, ballast: work only when `working()` is true (health above 0 and powered). Each feeds an ability (air, water, heat, ballast).
- Fire suppression and bulkheads: used by the fire and flooding responses.

**Hits on the ship.** A hit of `d` takes `2d` from one system in turn round the list (`onHit`, `engineering.js` 137). `d >= 15` starts a fire, `d >= 20` opens a leak. MAKO hits from another ship: 15 hull damage and 25 to 50 system health (`arms.js` 17, `SYS_HIT`).

**Repairs.** Two damage-control teams (`TEAMS = 2`). Repair at sea runs at 25% an hour per team (`REPAIR_PER_H`), capped by `SEA_CAP` (for example propulsion 70, relays 85, air 90). A finished repair uses 3% of supplies (`REPAIR_SUPPLY`). No supplies means no repair at sea. The dry dock repairs every system to 100% at 100% an hour (`DOCK_REPAIR_PER_H`), and the yard also takes the hull. The first dry dock visit repairs everything (owner 2026-12-09).

**Supplies.** 5% a day away from a dock (`SUPPLY_PER_DAY`). Price: $1,500 per 1% (`SUPPLY_PRICE`). Used by repairs, installs and a Remora re-equip.

**The doors.** Doors can be damaged by speed (above 8 kt). Over 15 kt they break and cannot close; speed is then capped and super cruise is refused (`bayops.js` 23, 249, `cruiseGate`).

**Crew repairs while the Captain is away.** `away.js` `damageControl` already starts repairs on hurt systems and closes a leaking bulkhead, while the crew have the con. So the crew can already start work on their own.

**Disabled ships (hostile or civil).** `defense.js` 219: a ship disabled by a MAKO stops (`traffic.disabled`). Its crew are adrift and the rescue rules apply (`crewRescue.js`). The reputation changes with the kind of ship (`applyOutcome`).

**The Tern, AURAs and Remora.**
- Tern: no hull or system damage. She is `dead` when her battery (or her air) runs out (`bayops.js` 419-420).
- AURAs: no damage. An AURA is `dead` when its battery runs out (`sim.js` 573), and lost when its link drops.
- Remora: no hull or system damage. Her tether can snap (`TETHER_SNAP`, `rov.js` 24); the bay repairs it in 2 hours (`TETHER_REPAIR_S`).

## 2. Gaps: where damage has no real effect

1. **Hull integrity** changes nothing the player can feel except the warnings. Speed, depth limit and the dive are the same at 40% hull as at 100%. The only effect is pressure strain below 80% of crush depth.
2. **Sensors** (the sonar, the eyes, the ESM): no check of any system's health. A ship with its sensors at 0 still hears everything.
3. **Comms** (the buoy, the antennas, the link): no check of relay C. Comms works at any health.
4. **AURA link and control**: no check of relay C or the sonar.
5. **Power**: the battery and the plant ignore the relays' health, except the relay on/off switch.
6. **Air**: O2 and scrubbers have a health, but the air rules are only partly tied to them.
7. **Tern and Remora**: no damage at all. A Tern hit on the way is not modelled.
8. **Engineering repairs are invisible**: the player sees a health number, but nothing says what it stops or allows.
9. **The sea cap** says what can be repaired at sea, but the player is not told why a repair stops at 70% or 85%.

## 3. Proposal

### 3a. What each state does

Each system has three states. The state is read from health: **working** (above 60%), **degraded** (1 to 60%), **failed** (0). Degraded is always a real limit, never a cosmetic.

| System | Degraded | Failed |
|---|---|---|
| Propulsion (relay A) | jets' top speed scaled down (already so) | no jets: the ship is limited to the surface speed and cannot dive below 10 m until repaired |
| Ballast (relay A) | slower dives and climbs | no depth change except by the planes; the ship holds her depth |
| Power relays | the battery charges slower | a relay is off: every system on it is failed |
| Air charge (relay A) | slower recharge of the air | no recharge; the air lasts only the hours in hand |
| Scrubbers, O2 (relay B) | scrubbers last less time | the crew's air runs out sooner: the same warnings as today, earlier |
| Sensors and comms (relay C) | short sonar range; the buoy and the antenna link at lower range | the sonar and the link are off: no passive or active listening, no reports by link |
| Hotel (relay D) | heating and water slower | the cabins are not heated; the water runs down |
| Hull (not a system) | the hull limit: below 60%, the depth limit drops to 100 m; below 30%, no super cruise | the hull limit: 60 m, no super cruise, the crew hold the ship on arrival |

Notes: the hull rules are the only new ones. Every other row uses a rule that the code already applies (jets, relays, air). Sensors and comms are the largest new change (rows 3 and 4).

### 3b. Repair: at sea and in the dock

- **At sea:** the same two teams, each up to its `SEA_CAP`. A degraded system can be repaired fully at sea only if its cap allows; a failed one of a capped system is only partly fixable. The player is told the cap, and why ("the yard can finish the job").
- **In the dock:** all systems and the hull, as today.
- **The hull at sea:** cannot be repaired at sea (as today). Patching only stops it getting worse.
- **Supplies:** repairs keep using supplies. A repair at sea with no supplies is refused and said so.

### 3c. Crew repairs while the Captain sleeps

- Today `damageControl` repairs hurt systems automatically while the crew have the con. Keep it. Add: the crew repair only up to the sea cap, and only with supplies. They do not touch a hull or a failed relay that needs the yard.
- The crew stop and report when a repair needs the Captain's decision (supplies low, a system that needs the yard, a repair that would cut power to something important).

### 3d. What the player is told, and by whom

- **Engineering (Chief Doyle)** reports every system change that crosses a state boundary: "Sensors are down to degraded, Captain. The sonar range is shorter." One line per change, on the communicator, not a dialogue.
- **ARIA** reports the ship-level effects (depth limit, super cruise refused, air) and what is needed ("Only the dry dock can finish this").
- **Marcus (helm)** says what the damage stops him doing, when an order is refused: "We cannot dive below 10 metres: propulsion is down."
- **The Captain's manual** gets the rules table (section 3a) in the Engineering chapter.

### 3e. On the screens

- The Engineering board shows each system's state (working, degraded, failed) and the cap for sea repairs. Plain labels: no colour alone.
- The bridge status strip shows the hull limit and any effect now in force ("depth limit 100 m: hull").
- The sonar and comms pages show a line when their relay is degraded or failed ("sonar range reduced").

### 3f. Build order (smallest useful first)

1. **Hull limits** (depth and super cruise by hull health). Uses only existing values. Test: the depth limit and the super cruise gate read the hull.
2. **Engineering states** on the board and the bridge strip, with the three states and the sea cap shown. No new effects yet; the player sees the state.
3. **Sensors and comms by relay C** (sonar range, buoy and antenna link). Largest change; needs a decision on the ranges (section 4).
4. **AURA link by relay C** (the control link range goes down with relay C).
5. **Crew repairs with a stop-and-report rule** (section 3c). Extends `damageControl`.
6. **Tern and Remora damage** (hits and tether wear), only if the owner wants it. Last, because it is new content.

Each step has one test and one manual update, and is pushed on its own.

## 4. Decisions (the owner, 2026-12-13)

1. **Hull under 60%, below 100 m.** Not a depth cap. Below 100 m the ship takes extra damage over time (**flooding**), climbs more slowly (her positive vertical speed is reduced), and has a real chance of **sinking**. The Captain stops a sinking with the **Emergency blow**, which brings her to the surface. Hull at or above 60%: no change.
2. **Relay C degraded:** the ship's own sonar range is **half**. AURA sonar is unaffected. The **AURA control link range is halved**.
3. **Relay C failed or off:** the ship's sonar is **effectively inoperative**, and the AURA link is **lost entirely**. The AURAs auto-return for retrieval, using the existing lost-link and recall behaviour (no second system; ELT beacon and `aura_lost` as they are).

Build order, as the owner set it: step 1 (hull, below 100 m), step 2 (engineering states on the board and the bridge strip), step 3 (sensors and comms by relay C, with the half-range rule), step 4 (AURA link by relay C). Steps 5 and 6 wait.

Plain wording throughout: "flooding", "damage", "repair". Nothing graphic.

- **Owner confirmed 2026-12-13:** relay C powers both the radio and the sonar, so the model (relay C's health drives both) stands.

- **Owner confirmed 2026-12-13:** relay C powers both the radio and the sonar, so the model (relay C's health drives both) stands.

## 5. Build notes (2026-12-13)
- **Degraded means under 50%**, the threshold the code already uses for systems (`status()`). The table in section 3a said 60%; that was a mistake, and 50% stands.
- **Relay C's health is the power relays' health** until each relay has its own health. Power relays are the one relay board in the model. So a damaged power relay system also halves the sonar and the radio. This is an assumption to check with the owner.
- **Relay C off** (the switch) counts as failed.
- **Step 1, the sinking chance** is rolled through `sim.rand` (a test can make it certain). The emergency blow now climbs at 2 m/s, not the planes' normal rate: the crew's text already said "going up fast".
- **Built so far:** step 1 (`hull_deep_test`), step 2 (`eng_states_test`), steps 3 and 4 (`relay_c_test`, `relay_c_aura_test`). Steps 5 and 6 wait.

## 6. Step 6 as built (2026-12-13)
- **Tern hull.** Starts at 100. A knock (5 points) when she is steered into the shallows or the shore (`shuttle-blocked`). Under 60%: her speed is 60% (`ternHullFactor`). At zero: disabled (`dead`, drifting; fetched by the ship as for a dead craft). In the bay: mended at 20% an hour, no team needed; the supplies charge on completion (`eng-repaired`). Who tells: Washington.
- **Remora's tether.** Wears 2% an hour out, 8% an hour when taut (within 10% of its line). Over 50%: half its line. At 100%: it parts (the existing `rov-snapped` path, flagged `worn`). Aboard: mended at 20% an hour (`bay().rovWear`). Who tells: Dr. Patel.
- **Not built:** hits from hostile ships on the Tern or Remora (no ship fires on them yet). Their screens (the Tern and Remora pages) do not show the new states yet: the lines and the manual say it.
- **Test:** `tools/tern_remora_damage_test.py` (fails before, passes after).

