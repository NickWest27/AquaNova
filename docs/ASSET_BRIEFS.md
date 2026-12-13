# Asset briefs: prompts for the image generator

For the owner to paste. Written 2026-12-13 by the assets session. The "who they are" column is a first draft from `data/contacts.json`, `data/commsContacts.json`, `data/world/factions.json` and `data/gen/phrases.json`; **the story session fills in age, look and personality** (their part goes in `docs/STORY.md` under "Portrait briefs", or through the integration session), and the prompts below use their look when it is there. Everything is plain and non-graphic.

## 1. The style paragraph (put this in front of every portrait prompt)

> Head-and-shoulders portrait, square 1:1, about 1250 x 1250 pixels. 90s sci-fi game portrait in a painterly pixel-art style: visible chunky pixels, a thin black outline round the figure, rich dark navy and cobalt blues for clothes and shadows, warm orange and amber rim light and background lamps, skin in warm brown and ochre tones. Slightly turned three-quarter pose, eyes to the camera, a calm working expression, a stub of the person's work in the frame (tool, clipboard, mug, headset). A dim, blurred, believable working background that says who they are (a dock, a bridge, an office, a platform) with a few warm lights. A small name patch or badge on the clothes where it fits, in plain capital letters. No other text, no logo, no watermark, no weapons, no gore.

Family rules: same lighting direction (warm light from the upper left), same outline weight, same dark blue base, one amber accent colour per person. Keep every face different in age, build and hair, as in the Manny Tavares picture. Give the image tool the finished **Manny Tavares portrait** (`art_src/crew/manny/manny_tavares_portrait.png`) as a style reference with "same style, different person".

**What to hand back:** the PNG, attached in the assets session chat. Name it as in the table. The session keeps the original in `art_src/contacts/<file>.png`, makes the 512 x 512 face and the 64 x 64 Retro copy (`tools/manny_art.py` is the pattern), and registers it.

## 2. The 16 portraits

Order = most useful first. Add the style paragraph before each prompt. File = `art_src/contacts/<file>.png`.

| # | Sender | Who they are | File | Prompt |
|---|---|---|---|---|
| 1 | UOA Operations: Admiral Catherine Okafor | Director of Operations, retired rear admiral; sends the missions | `okafor` | A woman in her late fifties, silver-streaked short hair, a navy dress-uniform jacket with a small rank patch reading OKAFOR, steady and measured. Background: an operations room with dim chart screens and amber lamps. |
| 2 | UOA Accounts (finance) | The clerk who sends the bills and grant notices | `uoa_accounts` | A tired but friendly man in his forties in a shirt and loosened tie, reading glasses on his forehead, a ledger tablet under his arm, badge reading ACCOUNTS. Background: a cramped harbour-side office, paper stacks, one desk lamp. |
| 3 | Dr. Thomas Webb | Research coordinator; wants data, not discoveries | `webb` | A thin man in his early fifties, grey beard, round glasses, a lab coat over a blue shirt, badge reading WEBB, a sample tube in his hand. Background: a lab bench with glowing monitors. |
| 4 | Cdr. Sarah Mitchell | Harbour master, Woods Hole; knows every vessel by sound | `mitchell` | A woman in her fifties, weathered, hair under a navy cap, a dark harbour jacket with a patch reading MITCHELL, binoculars on a strap. Background: a harbour office window over a foggy quay at dusk. |
| 5 | Harbour office (Nantucket and other ports) | The duty officer who gives berths and port notices | `harbour_office` | A man in his thirties in a high-visibility vest over a blue shirt, a radio on his shoulder, badge reading HARBOUR OFFICE, a clipboard. Background: a small pier office with a window and lamp. |
| 6 | Coast Guard (Sector and Rescue Coordination) | Takes distress calls and sends rescue requests | `coast_guard` | A woman in her forties in a dark blue Coast Guard style jacket (plain, no real insignia), headset around her neck, badge reading RESCUE. Background: a dim watch room with a map table and screens. |
| 7 | Concord Naval Command | Foreign navy officer; polite, cautious, wary of us | `concord_navy` | A stern man in his fifties in a dark naval officer uniform with a cap (made-up insignia), upright, badge reading CONCORD. Background: a grey warship bridge window, cold light with an orange lamp. |
| 8 | Fisheries Enforcement | Officer who chases the poachers and warns about closed areas | `fisheries_enforcement` | A broad-shouldered woman in her thirties in a green-grey patrol jacket, badge reading FISHERIES, sunburnt, a thermos in her hand. Background: a patrol boat's wheelhouse, sea light and amber instruments. |
| 9 | Research institutes (RV Gannet, Halcyon Research Station) | Other scientists who share notes and ask favours | `institute_scientist` | A woman in her thirties with a short braid and a weathered orange life vest over a sweater, badge reading RV GANNET, a tablet in her hand. Background: a research vessel's deck with winches and morning light. |
| 10 | Fishing fleet (FV Marguerite, North Atlantic Fleet Cooperative) | A trawler skipper; friendly, practical, short of time | `fishing_skipper` | A man in his sixties with a white beard and a knitted cap, a yellow oilskin jacket over a navy jumper, a mug of coffee. Background: a trawler wheelhouse at dawn, warm lamp, grey sea in the window. |
| 11 | Atlantic Freight Lines | A shipping company dispatcher who sends cargo notices | `freight_dispatcher` | A man in his forties with a headset and a company jacket in navy and grey, badge reading FREIGHT, a coffee cup and a tablet. Background: a shipping control room with a big route map. |
| 12 | Sable Offshore Energy | An oil platform manager; corporate, hurried, safety-minded | `sable_oil` | A woman in her forties in an orange coverall and a white hard hat, badge reading SABLE, a radio in her hand. Background: a platform deck with flare light and steel stairs. |
| 13 | Mining stations (Deepcut, Abyssal Metals, Ridgeline) | A mining station supervisor; blunt, protective of the claim | `mining_supervisor` | A heavy-set man in his fifties in a dark work jacket with a hard hat and a lamp on it, badge reading DEEPCUT, dust on his sleeves. Background: a seabed mining station's pressure corridor with amber lamps. (Make Abyssal Metals and Ridgeline later by changing the badge and the jacket colour.) |
| 14 | Meridian Free Colony (DSV Meridian) | A colony administrator; independent, warm, proud | `meridian_colony` | A woman in her forties with natural curly hair and a teal colony jumpsuit with a small round patch reading MERIDIAN, a plant sprig in her pocket. Background: the glass-walled corridor of an undersea colony, blue water outside. |
| 15 | Grey Net Fleet (poachers) | A poaching skipper; rough, tired, evasive | `grey_net` | A rough, tired man in his fifties with stubble and a worn dark-grey rain jacket, a hood half up, a sullen, guarded look. Background: the dim wheelhouse of an old trawler with a cracked window. No weapons. |
| 16 | Black Tide Syndicate (pirates) | A pirate fixer; cool, sharp, threatening by words only | `black_tide` | A thin, sharp-eyed person in their forties with a dark scarf and a black coat, one gold earring, a half-smile. Background: a dim, rust-streaked cabin with one orange lamp. No weapons. |

(Not in the 16: private yachts, civil harbour authority offices beyond #5, the "UOA Woods Hole Station" desk. They can reuse #2, #5 and #1.)

## 3. Other outstanding assets

| Asset | State | What the owner can do |
|---|---|---|
| **Manny Tavares** portrait and dry dock frame | Done (2026-12-13), in the game. | Nothing. Tap sprites for the dry dock when you have them. |
| **Dry dock** room picture | Placeholder (`drydock_original.jpg`). | Optional: a cleaner dock picture. Prompt: *"Interior of a huge dry dock, a grey submarine on blocks, scaffolds, welders with sparks, steel trusses, warm lamps, painterly pixel art, 4:3, a clear dark foreground."* |
| **Nicole Brooks**, over-the-shoulder at the comms console | The dialogue picture is a stand-in. | Prompt: *"Over-the-shoulder view of a woman with a low brown ponytail and a headset with a mic boom, seen from behind and to the left at a communications console, hand on the console, glowing screens, 4:3, painterly pixel art, the right third dark and empty for a text box."* Reference: the Marcus helm picture. |
| **Lt. Washington without the vest**, and **back views** of the standing crew | Missing sprite sheets. | Hard to do in an image generator (5 x 2 pose sheets on transparency). Say if you want a different approach; ask the assets session. |
| **Walk sheets** (Doyle, Washington, Dr. Patel) | The generated sheets had the wrong order of movements; walking is off. | Same: sprite sheets. Needs the correct order (contact, passing, contact other foot, passing). |
| **Harbour, port and colony-base rooms** | Not built (the airlock door leads there in time). | One 4:3 picture each, same look as the dry dock: a harbour quay at dusk with the ship alongside; a port pier and crane; the colony's glass docking hall. |
| **Sonar waterfall display and SNR page** | The owner's concept art goes to the assets and `ui` sessions; `ui` builds the page. | Attach the concept art in the assets session chat: the session lists the frames, icons and palette use. |
| **Aqua Nova from the side, labelled** (manual) | Concept art exists (`art_src/concept/`), not labelled. | Optional. The manual's rule: no text in the art, so labels are added by the game. |
| **Manual pictures** | 18 can be made from the game, 10 diagrams are open (`docs/ASSETS.md`). | Say which to do first. |

## 4. After the portraits arrive

The assets session registers each one, wires it in where that sender appears, and checks a screenshot. Only crew are on the communicator (owner, 2026-12-10); where a contact's portrait shows (mail, their own place) is for the integration and `ui` sessions to decide.
