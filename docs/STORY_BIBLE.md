# Aqua Nova — story bible

Written 2026-11-19, brought up to date 2026-12-05. Sources: the Characters and Chapters PDFs, `data/contacts.json`, `data/commsContacts.json` and the arrival and logbook text. The owner has okayed it in principle (not yet read in full). Anything beyond the PDFs is invention by Claude. The bios in `contacts.json` use it. Names were changed on 2026-11-19 (see the end).

## Theme
**Who decides what the deep is for?** The Aqua Nova is sold as a peaceful research ship, and the owner's own notes say Captain Voss did not think it should be *only* that. Science, security and funding all want something from the ocean floor. Missions should keep returning to that question in different forms (a discovery that is also a resource, a distress call that is also a test, a find that someone wants kept quiet) rather than being random encounters. The player starts as someone who believes the sea is worth understanding before it is worth using. The story tests that belief.

## The ship and the opening (owner, 2026-11-26)
- **The Aqua Nova Deep Sea Vessel (DSV).** The most advanced submarine ever built. A state-of-the-art hull skin designed for high-speed supercavitation, **hydro-jet propulsion** (port and starboard jets, 14 kt) and a **quantum fusion drive** (twin cores, seen in the Engineering room) that powers **super cruise** at 100 kt and more. Remora (tethered science ROV), the Tern (shuttle) and four AURAs (scout drones) go with her. Systems detail: `ENGINEERING.md`.
- **Mission statement (the owner's words, in Okafor's welcome):** "Your mission is to seek out new life where no light has ever reached. To explore, rescue, and protect. You are to become the guardian of the ocean, for beneath the waves lies our future." *Beneath the waves lies our future* is the tagline.
- **Inspiration, not source:** the owner's brief echoes 90s TV submarines (SeaQuest DSV: twin reactors, water jets). Keep ours original.
- **Opening in three letters from Admiral Okafor:**
  1. **Welcome** (logbook entry M.LOG-0001, `data/logbooks/SeaTrials.json`): congratulations, the mission statement, the logbook, collect the PED and pin, call ARIA.
  2. **Commissioning orders** (mail after the ship tour): depart immediately for the **Trials AO** at 39°54'N 071°00'W, on the shelf edge about 100 nm south; en route no more than 15 knots or 300 metres.
  3. **Welcome to the AO** (mail on arrival): friendly vessels nearby, not everyone wants her to succeed, ship untested and crew new; push the limits of speed, "you should be able to get over 100 knots".
- **Depth certification (owner asked for a reason for 300 m, 2026-11-27):** the hull is built for the deepest trenches (crush depth 11,000 m), but the supercavitation hull skin is a new design. The **Atlantic Classification Society** certifies her depth in steps; each step is approved only after the strain data from the dives before it has been reviewed. The trials certify the first step, **300 m**. Later steps could unlock with missions (an idea, not built: 1,000 m, 3,000 m, 6,000 m, full depth), so depth becomes part of the story: the deep sites are earned. Pushing past a step in the trials gives the society its data, and risks damage.
- **The trials** test depth (300 m), full speed and super cruise. The 300 m dive is a certification tick. The real test is the hydro-jets: after full speed Marcus keeps asking to **push her** a knot further, each step riskier, until the Captain stops or something gives. The last speed reached without damage becomes her **top speed** (PED Findings); damage goes to the engineering computer for repair (`trials.js`). Marcus's "notices when the Captain is pushing the boat too hard" and Ryan's pride in the fusion plant both play here.
- **Two meanings of AO:** the charter's **Area of Operations** (below) is the whole box the ship may work in. The **Trials AO** is a small area inside it, assigned for commissioning. Okafor's orders call it "the Area of Operations (AO) located at …", which is normal naval usage for a tasking area; ARIA's topic about "our Area of Operations" means the charter box.
- **The escort:** while Sea Trials runs, the U.O.A. support ship *Seaward* and the cutter *CGC Vigilant* patrol the Trials AO on AIS (`trials.js`).
- **Not built yet:** hostile contacts beyond the poacher and pirate factions in `data/world/factions.json`.

## Ship technology (the sci-fi steps, owner 2026-11-27)
- **Mapping sonar** (2026-11-29, replacing the 'survey sensors'): a quiet high-frequency sonar mode that charts 4 nm round the ship while the sonar is on; a full map sweep charts 8 nm, draws a lot of power and is loud (heard like a ping). The owner may give it a name.
- **Sonar:** off, passive (listening) or active, all round or down a focused 40° beam aimed on the scope; a passive listen sweep. Active pings spread like a ripple and hear twice as far, but everyone hears them: poachers run, hostiles come to look; a directed ping is heard only inside its beam. Contacts get track numbers (S1, S2...).
- **LPI acoustic link** (low probability of intercept): a hull transducer whispers a spread-spectrum signal below the ocean's own noise. Any depth, no antenna, nobody hears it as a ping. Reaches the undersea colonies and mines: about 25 nm, or about 120 nm in the deep sound channel (600 to 1200 m). It does not reach the surface network; for that the ship needs an antenna near the surface, the comm buoy, or a relay (an AURA or the Tern at the surface, within 10 nm).

## Areas of Operation (owner, 2026-11-20)
The Aqua Nova is advanced enough that the nations behind U.O.A. will not let her go anywhere. The **Area of Operations** (AO) is the box the charter allows, and it is **political, not physical**: the ship could physically go further. In the game the AO is the charted area. **Outside it is a no-transgression zone**, drawn on the chart as a red hatched band with a dashed limit line.
- **Where it is now:** 30°N to 42.4°N and 74.63°W to 0°W (Woods Hole, the shelf, Hudson Canyon, the abyssal plain, the Mid-Atlantic Ridge, the Azores and the Iberian coast), **minus the north-east block** (north of 40°N and east of 70°W) where there is no chart data yet. That block is red until the tiles arrive.
- **In play:** Helm warns about 6 nm out ("the limit of our Area of Operations is about N miles ahead. We are not cleared to cross it"). At the line the ship stops, with no damage ("That is the limit of our Area of Operations. We are not cleared to go further. All stop."). Plotting a course outside is refused ("outside our Area of Operations").
- **ARIA** has an "Ask about… our Area of Operations" topic: the funding nations agreed on a box, the charter lets U.O.A. operate in those waters and no others, neither ARIA nor Helm can take the ship over the line, and only Admiral Okafor can redraw it, with the governments in the room.
- **Story use (ideas, not built):** the AO can be redrawn by a mission, a decision or a message from Okafor; crossing it on purpose could be the real cost of a Captain's choice (the theme again); the Halcyon distress call sits at 40.3°N 69.5°W, which is **just outside the AO today**, so answering it is a choice about whether to cross the line. The Titanic Wreck Site (41.73°N 49.95°W) is also outside until a 40–45°N, 50–40°W tile is exported.

## Timeline
- **Backstory:** U.O.A. (United Oceans Alliance, a joint venture of several nations) commissioned Woods Hole Oceanographic Institution to build the Aqua Nova (owner, 2026-12-05). Captain Elena Voss, a Navy veteran, is instrumental in the project and insists on a security officer and a hull that can do more than research.
- **A few days before sea trials:** Voss is relieved of command at short notice. The reason is not given. ARIA was in the room and has not said what she saw. This is the first long thread.
- **Day one** (50 years after the day the player first starts the game, 06:00; older saves and docs say 16 Aug 2074, see `TIME_CRUISE_AND_START.md`): the player, a retired naval captain who came as an outsider to help bring the systems online, is given command. Admiral Okafor chose the player personally.
- **Early game:** the commissioning trip to the Trials AO (depth and speed trials, records), charting on the way home, first survey. Quiet and teaching, with the theme planted: UOA wants the survey data, and some of it is wanted by someone other than the scientists.
- **First real choice:** the Halcyon distress call (hidden contact in `commsContacts.json`, HF 4.125 MHz, 40.3 N 69.5 W). Nicole hears it first because it is on an old frequency. It lies outside the Area of Operations (see above).

## Crew (bios in `contacts.json`; traditional pronouns throughout)
- **Captain (the player).** Retired naval captain with a systems background. Outsider at first, then in command. Believes in the peaceful mission.
- **ARIA, Executive Officer (she).** ARIA = **Advanced Research and Interface Assistant** (owner, 2026-12-05; the Characters PDF gives it). The AI built into the ship: no body, part of the Aqua Nova, wired to her systems and controls; sees everything aboard and can control almost anything. She talks to the crew over the communicator. **The crew are the Captain's first contact:** they work the controls and make the decisions; ARIA backs them up, may offer advice if a crew member has not acted ("Captain, should we ...?"), and can take over if needed (XO has the con). Trained on decades of deep-sea mission records as a crew member, not a tool. Calm, candid, allowed to disagree on the record. Does not claim to feel. Was present at Voss's relief and has said nothing. *Use:* the Voss thread; she should never lie, only decline to say.
- **Marcus Chen, Helmsman (he).** Navy coxswain, nine years on small boats in bad water, then ferrying scientists to a research sub. Precise, dry, hates being rushed in harbour. *Use:* competence; notices when the Captain is pushing the boat too hard.
- **Dr. Samira Patel, Chief Science and Medical Officer (she).** Emergency doctor turned marine biologist, ship's doctor on three expeditions. Chosen by Voss personally. *Use:* science and crew health; first to say what a discovery might cost.
- **Alex Torres, Sensors (he).** Six years in a Navy sonar shack. Reports only when sure. **Owns every sensor the ship has** (owner, 2026-12-05): sonar, the AURAs (Autonomous Underwater Roaming Acoustics), ESM (the radio-emitter detector, Sensors > ESM), the cameras and the environmental readings. Most excited about the AURAs: a first-of-a-kind system, and what they give the ship. Nicole keeps transmission. *Use:* the contact he is not sure about, and whether the Captain trusts a "probably".
- **Ryan Doyle, Chief Engineer (he).** Boston Irish, from Southie; his father ran harbour tugs. Twenty years in merchant ship engine rooms, then the team that commissioned the fusion plant. Loud, superstitious about his reactor (talks to it like a horse), fixes things with parts nobody planned to use. *Use:* the ship's heart; pride in the fusion plant during the trials; the first up all night when something breaks.
- **Lt. Andre Washington, Security (he).** Twelve years a Marine (Force Recon, embassy duty, boarding teams in the Gulf). Six foot five, sleeves of tattoos (the Corps emblem, the names of men he served with, an anchor his daughter drew that she insists is a whale), a laugh you hear two decks away, quiet and exact when it counts. Voss insisted on him over the science side's objections. Believes a ship that goes deeper than anyone will meet something it cannot talk to. *Use:* the voice of the other side of the theme; never a villain.
- **Nicole Brooks, Communications (she).** Signals officer, then four years at a polar station with one satellite window twice a day. Knows what a delayed message costs. Hears old frequencies first. *Use:* Halcyon.

- **Appearance** (portraits in `tablet/retro/assets/crew/`, sources in `art_src/crew/`; one look per person, keep new art to it):
  - ARIA: no body. A glowing blue holographic brain of linked nodes over a projector ring.
  - Marcus Chen (picture of 2026-11-27): mid-thirties, short dark-brown hair, warm brown skin, a dry half-smile and one raised eyebrow; over the shoulder at the helm, hand on the yoke, an old dive watch; navy uniform with the ship's patch.
  - Dr. Samira Patel: long dark curly hair tied back, white lab coat over the navy uniform; in the lab with a tablet and a sample tube.
  - Nicole Brooks: brown hair in a low ponytail, a headset with a mic boom (as on the bridge); at the comms station (a stand-in picture; the owner wants an over-the-shoulder pose like Marcus).
  - Ryan Doyle (picture of 2026-11-27): early fifties, red-brown hair going grey, freckled ruddy face, a pencil behind his ear, coveralls with the sleeves rolled, a red rag in his back pocket, a Saint Christopher medal; one hand on the reactor casing; behind him a wrench taped to the bulkhead, "DO NOT TOUCH. LUCKY."
  - Andre Washington (picture of 2026-11-27): about forty, very tall and broad, close-cropped greying hair, short beard; arms folded, the Corps emblem on the right forearm, a column of names and the daughter's anchor-whale on the left; in the launch bay with the Tern behind him.
  - Alex Torres (picture of 2026-11-27): about thirty, dark wavy hair, olive skin, dark steady eyes, headphones on; over the shoulder at the sensors console, a calm half-smile.

- **Where they work** (the Captain meets them there, then can call them): bridge = Marcus (helm), Nicole (comms, left console), Alex (sensors, right console; may move to a sonar room off the bridge if Marcus takes the right console); launch bay = Lt. Washington; science lab and sick bay = Dr. Patel; engineering = Chief Doyle; ARIA everywhere, because she is part of the ship.

## Factions (`data/world/factions.json`)
- U.O.A., Civil Harbour Authority and the Meridian Free Colony are friendly; freight, fishing, yachts, Sable Offshore Energy and two mining consortia (Deepcut, Abyssal Metals) are neutral; Concord Naval Command and Ridgeline Extraction are wary; the Grey Net Fleet (poachers) and the Black Tide Syndicate (pirates) are hostile. The miners and the colony are where the theme bites: the sea floor as a resource.

## Contacts
- **Admiral Catherine Okafor, Director of Operations (she).** Retired rear admiral. Argued for years for a ship that can go where no one else can and come back. Answers to a board and to the funding governments, who want different things. **Draws the Area of Operations with them.**
- **Cdr. Sarah Mitchell, Harbour Master, Woods Hole (she).** Retired Coast Guard, eleven years running the harbour. Knows every vessel by sound. Keeps her opinions of the Aqua Nova to herself, mostly.
- **Dr. Thomas Webb, Research Coordinator (he).** Marine ecologist who wants data, not discoveries. Disagreed with Voss, politely and at length, over carrying anything that is not for science.
- **Captain Elena Voss (offstage, she).** Veteran Navy officer, instrumental in the project, not convinced it should be solely a research vessel. Firm but fair. Where she is now, and why she was relieved, is the first long question.

## Names changed 2026-11-27 (owner: a more varied crew, 90s archetypes, before the portraits are made)
- Lt. **Daniel Kim** is now **Andre Washington**, a big African American ex-Marine with tattoos.
- Chief Engineer **Ryan Chen** is now **Ryan Doyle**, Boston Irish (two Chens was confusing). The "no relation" running joke is gone. "Commander Chen" in old text meant either man; it is now Marcus (helm) or Chief Doyle (engineering).

## Names changed 2026-11-19 (owner: names are not important, they should fit the person)
- Admiral **Elena Vasquez** is now **Catherine Okafor** (two Elenas was confusing). Voss keeps Elena, since the PDFs use it.
- Dr. **Marcus Webb** is now **Thomas Webb** (Marcus Chen keeps Marcus).
- Gender-neutral first names were made clear, so traditional pronouns read naturally: Sam Patel is now **Samira**, Riley Chen became **Ryan** (now Ryan Doyle), Jordan Kim became **Daniel** (now Andre Washington).

## Other congruity checks
- U.O.A. is "United Oceans Alliance" everywhere (the Comms inbox said "Ocean").
- Ryan's very first bio said his solutions had "saved the ship on more than one occasion", but the ship is new. Fixed.
- The Characters PDF lists a different original cast (Marcos Patel engineer, Dr. Lila Moreno, Lt. Gabriel Tanaka). The game's cast is treated as current.
- The Chapters PDF has the player as a consultant who later becomes Captain. The game compresses this into day one; the Captain bio keeps both.
- Crew pleasantries mix "Captain", "Commander" and "Sir" on purpose, for variety.
- No save conversion: the owner has no saves and restarts the game after changes like these (2026-11-27). Do not write code to convert old saves.

## The Characters PDF versus the game (2026-12-05)
The Characters PDF (the owner's original) names a different cast: Captain Elena Voss as the original captain, Chief Engineer Marcos Patel, Dr. Lila Moreno, Lt. Gabriel Tanaka. The game has moved on (owner: "yes, we have moved on"). What carried over: ARIA's name and role, the consultant who later commands, Voss as the captain who is removed early, and a research ship with a harder edge. Do not rename the crew from the PDF.

## Writing rules (owner, 2026-12-05)
- **Crew dialogue is the crew talking.** It never reads like build notes: no page or button names where a person would not say them, no "owner", no dates, no code words, no explaining the interface. A crew member points to a place the way a shipmate would ("it is on the nav chart"), not the way a help screen would.
- **Display pages do not teach.** Screens show state and controls. Explanation lives in the Manual.
- **The Manual reads like a detailed retro PC game manual:** the story and the ship first, then each system, in the voice of the book. No developer switches, no build notes, no "not done", no code names.
- **This bible, `HANDOFF.md` and the other `docs/*.md` files are the build notes and instructions.** Keep this bible current whenever a crew member, the ship's history or a name changes, in the same session.
