# Assets: pictures, sprites, icons (handoff for the assets session)

Work on branch `assets` (off `tablet`); the main session merges it into `tablet` after the tests pass. Read `CLAUDE.md` and `docs/SESSIONS.md` first (rules, tests, commit trailers, no PRs). Never edit `temp_backup/`. The owner attaches pictures in the chat of this session: keep every original as handed over.

## The rules (owner)
- **Art spec:** `Guides/ASSET_SPEC.md` (read all of it). Native 320 x 240 pixels (4:3), only the 64 colours in `data/palette.json` (`docs/RETRO_PALETTE.md`), hard pixels, no text in the art, original designs only.
- **Reskin, not redesign** (`docs/RETRO_SKIN_PLAN.md`): the game and its screens stay; only frames and art change.
- **Keep and use the owner's originals** (smooth), and make the Retro copy (palette, 320 x 240) beside them. The player picks Original or Retro under PED > Settings > Display > Pictures (`tablet/js/art.js`, key `aquaNova_pictures`).
- **One look per person** (`docs/STORY_BIBLE.md`, Appearance): a new picture of a crew member must match the described look and the existing pictures. Pictures of the same room share one brightness and colour cast (`tools/even_palette.py`).
- The owner makes the pictures with an image tool outside this environment. Do not invent a final portrait or scene yourself. If an image tool is available to you, produce candidates and label them as candidates; otherwise prepare briefs and process what the owner attaches.

## The pipeline (tools in `tools/`)
| Job | Tool |
|---|---|
| Check a PNG against the palette and size (`--fix` snaps it) | `check_asset.py file.png [--size 320x240] [--fix]` |
| Retro copy of a room picture | `snap_picture.py original.jpg out.png` |
| Even out room pictures to one cast (sources in `art_src/rooms/`) | `even_palette.py` |
| Crew dialogue pictures and faces (`art_src/crew/<id>_scene.png` to `tablet/retro/assets/crew/`: `_scene_original.jpg` 1024x765, `_scene.png` 320x240, `_original.jpg` 512x512 face, `.png` 64x64) | `crew_art.py [crewId ...]` |
| Uniform patch on the crew pictures | `patch_art.py` |
| Crew sprites in their rooms (5 x 2 pose sheets on transparency) | `sprite_art.py`, `patel_sheet.py` |
| Where colours leave the palette (code and PNGs) | `palette_audit.py [--png]`, `palette_fix.py --subtle | --big [--dry]` |
| Contact symbol sheet | `icon_sheet.py` (writes `tools/shots/icons.png`) |
| Manual pictures (`docs/manual/*.png`) | `manual_shots.py <name>` (the sea-snow animates, so two runs never match) |
Tests: `tools/pictures_test.py`, `crew_sprite_test.py`, `quarters_screen_test.py`.

## Where things are
- Originals and sources: `art_src/` (crew, rooms, ship; 40 MB, outside the served folders). Served art: `tablet/retro/assets/` (rooms: `<room>_original.jpg` plus `<room>.png`; crew: `crew/`; sprite frames: `crew/sprites/`) and `tablet/assets/`.
- Registration: `PORTRAITS`, `SCENES`, `SCENE_BOX` in `tablet/js/art.js` (keyed by crew id from `data/contacts.json`); sprites and `WALK` in `tablet/js/scene.js`.
- Previews of the sprite sheets: `tools/shots/sprites/`.

## What is missing (owner's list; do these in this order unless the owner says otherwise)
1. **Manny Tavares, yard foreman** (new, 2026-12-09): portrait (face for lists, 512x512 and a 64x64 Retro copy) and later a 1024x765 scene picture. The look is in `docs/STORY_BIBLE.md` (Appearance) and the art brief in `Guides/ASSET_SPEC.md`. Planned file: `images/contacts/manny_furtado.png` (the path in `data/contacts.json`; check how `art.js` finds contact pictures, because he is a contact and not a crew id yet; the main session decides whether he becomes a caller on the communicator).
2. **Lt. Washington without his vest**, and **back views** of the standing crew.
3. **Walk sequences:** the generated sheets had the wrong order of movements, so walk cycles are off (`WALK` in `scene.js` is empty; the saved Patel table is `WALK_SAVED`; `crew_sprite_test` expects no walk frames). Doyle, Washington and Dr. Patel need correct sheets. Turn walking back on only when they exist, and update the test.
4. **Nicole Brooks:** the dialogue picture is a stand-in; the owner wants an over-the-shoulder pose at the comms station like Marcus.
5. **Manual pictures:** `docs/MANUAL.md` has 30 `[Picture: ...]` / `[Diagram: ...]` placeholders. `docs/manual/` holds 10 screens made by `manual_shots.py`. List which placeholders are still open and which can be made from the game; the owner draws the rest.
6. Anything the owner attaches. For each picture: keep the original in `art_src/`, make the Retro copy, run `check_asset.py`, register it in `art.js`, look at a screenshot (`python3 tools/smoke.py`, shots in `tools/shots/`).

## Open decisions for the owner (do not block on them)
- `art_src/` (40 MB) and `temp_backup/` (45 MB) are in the repo: keep or move out? (Check that the Pages workflow does not need `art_src/` first.)
- Delete the unused `tablet/retro/` prototype app?

## Finish
`python3 tools/smoke.py`, then the related tests (`pictures crew_sprite quarters_screen palette`), , Do NOT run the full suite (owner, 2026-12-10: the integration session runs it once on the merged build). Run `python3 tools/update_sw.py` before each commit (new art files change the service-worker list). Commit with the two trailer lines from the session instructions, push `assets`, never open a PR. Update this file and `docs/HANDOFF.md` (short) when something changes. Anything that needs the owner goes in a "Needs the owner" list in this file.


## Audit (2026-12-10, start of the assets session)
- **Tests pass:** `pictures_test`, `crew_sprite_test`, `quarters_screen_test` (the Python `playwright` package was missing here; `pip install playwright` fixed it, the browser was already there).
- **Palette audit (`palette_audit.py [--png]`):** code has 3 colour literals off the palette (`pxNavLog.js` #FFE8B8, `pxSys.js` #0F3B2C, `engShip.js` #FFFFFF). PNGs: the `_original` pictures are smooth on purpose. Real findings: `tablet/retro/assets/bridge_alarm.png` (320x240, the red alarm light bars) has 3 colours off the palette (reds like #DD201C, #FC2520, #FF2823); `tools/alarm_lights.py` writes them without snapping. The home-screen icons `tablet/assets/icon-*-180.png` are off palette (they are outside the picture, so probably fine). I have not changed any of these: the red bars may need a red that the palette lacks, so see "Needs the owner".
- **Missing files:** `images/contacts/manny_furtado.png` does not exist (no `images/` folder). `art.js` has no contact pictures yet: `PORTRAITS` and `SCENES` are keyed by crew id, and Manny is the contact `yardForeman`. The main session decides how he gets a voice; until then his picture needs a key in `art.js` (I will add `yardForeman` to `PORTRAITS` when his picture arrives).
- **Nicole:** `communications_scene*` is the stand-in; `art_src/crew` has `communications_scene_v1.jpg` and `_prepatch`.
- **Walk sheets:** none correct yet (item 3); no change.

### Manual picture placeholders (`docs/MANUAL.md`, 30 in all; 10 screens exist in `docs/manual/`)
Can be made from the game with `manual_shots.py` (new entries in `SHOTS` needed; the existing 10 are bay, remora, remora_menu, aura_all, aura_sel, esm, snr, comms_contacts, eng, helm):
- line 149 communicator (tiles, dialogue screen, order menu); 223 bridge with tap zones; 224 desk; 234 HLM page; 243 NAV with SHW menu; 279 NAV page; 285 VW synthetic view; 293 SYS with fire; 310 HLM panel; 352 synthetic view over camera in shallows; 388 NAV Dest/Route/LNAV and editor; 540 SNR with focused beam; 568 SNR with track log; 777 ELT HEARD on Contacts; 890 lab; 935 lab Upgrades tab; 1066 quotation pad; 1108 PED pages. (18; 540 and 568 partly overlap the existing `snr.png`.)
The owner draws or I make clean line diagrams if asked (12):
- Diagrams: 113 ballast dive/surface; 128 ship plan; 461 passive bearing vs active echo; 462 two bearings fix; 488 sonar modes; 566 TMA; 682 lost-telemetry rings; 696 antenna vs depth; 975 propulsion; 1068 money flow.
- Pictures: 114 the Aqua Nova from the side (the owner's art); 161 Manny in the dry dock (the portrait/scene, list item 1).

### Briefs for the missing art
All: 4:3, no text in the art, one look per person, Original (smooth, as the owner makes it) plus I make the Retro copy.
1. **Manny Tavares, face 512x512** (crew-portrait style: head and shoulders, same lighting as the other faces). Fifty-eight, stocky, deep brown skin, short white-grey buzz cut under a white hard hat with the UOA decal, grey moustache, reading glasses on a cord, welding mask pushed up on the hat, navy coveralls with TAVARES stitched on the pocket. Later, **scene 1024x765**: him in the dry dock, hull plates behind, chalk anchor on a weld at his shoulder, chalk in his fist, tape measure on his belt; leave one side empty for the text box.
2. **Lt. Washington, no vest** (sprite sheet 5 x 2 poses, as `security_sprites.png`, on transparency) and **back views** of Marcus, Nicole, Alex, Doyle, Dr. Patel (same 5 x 2 layout; facing away from the camera at their stations).
3. **Walk sheets** for Doyle, Washington, Dr. Patel: one row of walk frames in the order contact, passing, contact (other foot), passing; side view and front view; same size and palette as the standing sheets. The old sheets had the wrong order of movements.
4. **Nicole over the shoulder:** like Marcus (`helm_scene`): seen from behind and to one side at the left comms console, ponytail and headset boom visible, hand on the console; text side left empty.

## Needs the owner
- Pictures: Manny (face first), Nicole over-the-shoulder, Washington no-vest and back views, walk sheets (briefs above).
- Is the 3-colour red of the alarm light bars (`bridge_alarm.png`) allowed off palette, or must it snap to the nearest palette red/orange?
- Which manual shots should I make now (the 18 above), and who draws the 10 diagrams?
- Keep `art_src/` (40 MB) and `temp_backup/` (45 MB) in the repo? Delete the `tablet/retro/` prototype app?

## Owner's answers, 2026-12-10
- **Pictures not ready yet:** use initials as the stand-in. The crew list already shows the first letter of the name when a person has no picture (`initial()` in `stations/crew.js`); Manny and other contacts get the same until their art arrives. Two-letter initials would be a small change in `crew.js` (integration session's file): not made.
- **Alarm light reds:** fine as they are (off palette is accepted).
- **Parked:** `temp_backup/` is gone from the working branches; the full copy is on the branch `archive` of the repo (`git checkout archive -- temp_backup` brings it back). `art_src/` stays: 34 places in the art tools read it, so moving it would slow the work. Move it later, when the art is done.
- **Deleted:** the unused `tablet/retro/` prototype app (its JS, CSS, HTML), with `tools/retro_test.py` and `tools/make_retro_css.py` that only tested or built it, and its two entries in `smoke.py`. `tablet/retro/assets/` (the served art) stays. `docs/HANDOFF.md` still mentions the prototype: the integration session should drop that paragraph.

## Dry dock picture and concept art (2026-12-10)
- Owner's placeholder `drydock_original.jpg` (1152x864; kept in `art_src/rooms/` and `tablet/retro/assets/`) with its Retro copy `drydock.png`; registered as the room `drydock` in `art.js`. **Owner decision (via the integration session, 2026-12-10): it is a room**, reached only in the dry dock at Woods Hole through the airlock door LAUNCH BAY 2 (the inner door of the launch bay; `bay-airlock` in `app.js`, `airlockTo`). Tap the submarine (hull polygon, `dd-sub` in `scene.js`) = back to the launch bay with airlock sounds; tap anywhere else = Manny (`openQuote` kind ship, else a toast line). The Tern's quote never uses this room. It closes itself if the ship leaves. Harbour, port and colony rooms are to come; the owner will supply sprites to tap.
- Effects: `tablet/js/drydockFx.js`. Sparks from four welders at random times (places in art pixels, `WELDERS`), welding arc sound with each burst, random yard sounds every 2.5 to 9 s, a quiet hall loop. New sounds in `sfx.js`: `weldArc`, `weldPop`, `hammer`, `clang`, `grinder`, `chainRattle`, `steamHiss`, loop `dockHall` (they show on the sound board). Retro sparks are hard 1-pixel palette dots. Test: `tools/drydock_test.py`.
- Concept art (the owner's, not used in the game): `art_src/concept/aqua_nova_concept_original.png` (side view on transparency), `art_src/concept/aqua_nova_canyon_concept.jpg` (the ship in a canyon). Use for the manual's "Aqua Nova from the side" when the owner agrees.
- Touched shared files (small): `app.js`, `scene.js`, `art.js`, `sfx.js`, `tablet.css`, `MANUAL.md`.
- Needs the owner: tap sprites for the dry dock (the hull tap area is a rough polygon).

## Crew away on a mission (B-021, 2026-12-12)
- Doyle, Washington and Dr. Patel are hidden in their rooms while away (`awayCrew()` in `bayops.js`, `syncAway()` in `scene.js`, run on every scene update); they are back when the Tern is back. The Tern's crew are only numbers (pilots, passengers, people ashore), so the away team is taken in a fixed order: **Washington, then Doyle, then Patel** (1, 2, 3 people out). Away trips while the Captain sleeps count as 2. This is my assumption: if the owner wants named crews (who goes in the Tern), that needs names in `setManning`. Test: `tools/crew_away_test.py`.
## Ship blueprint art (B-026, for `ui`)
- Top-down blueprint: `art_src/ship/aqua_nova_blueprint.jpg` (1152x864) and `aqua_nova_blueprint_dims.png` (2304x1868, with dimensions). Ask me for a 320x240 or smaller palette copy (`snap_picture.py` or a hull-only crop) at the size the Sensors page needs, and say whether FWD/AFT go in the art (the rule: no text in the art).

## Manny Tavares art (2026-12-13)
- Owner's art in `art_src/crew/manny/` (kept as handed over): `manny_tavares_portrait.png` (1254x1254), `manny_tavares_dialogue_frame.png` (1448x1086). `tools/manny_art.py` makes the game files in `tablet/retro/assets/crew/`: `yardForeman_original.jpg` (512x512) and `yardForeman.png` (64x64 palette), `yardForeman_scene_original.jpg` (1024x765) and `yardForeman_scene.png` (320x240 palette); all four checked with `check_asset.py`. Registered as `PORTRAITS.yardForeman` and `SCENES.yardForeman` in `art.js` (he is a contact, not a crew id, and not on the communicator).
- **Chalk anchor (owner did not like it): repainted, not removed.** The old anchor is wiped (inpaint) and a simple symmetric one is drawn in the same chalk white at about 45% strength on the steel: `art_src/crew/manny/manny_tavares_dialogue_frame_clean.png` (the original stays untouched). Easy to remove: delete the drawing block in `clean_frame()`.
- **In the room:** tap anywhere but the submarine in the dry dock = his frame fills the room, his portrait and a line in a text box (lower right, no pop-up), answers **Yard quote** and **Done**. No tap sprite is needed: the whole room, except the hull, is his tap area. When the owner supplies tap sprites, set them in `scene.js` (`talk`).

## Picture sides and mirroring (owner, 2026-12-13)
- `art.js`: a picture entry (`PORTRAITS[id]`, `SCENES[id]`) may carry `native: 'left' | 'right'` (where its subject stands) and `mirrorSafe: true` (no readable text; the game may flip it). `pictureSide(id)` = the side the subject stands on now (a hash of the id: random per contact, stable); `pictureMirror(id)` = whether the image is flipped (the `flip-x` class is put on the `<img>` automatically); `textSide(id)` = where the dialogue text box goes: `'left'`/`'right'` (opposite the subject) or `'bottom'`; for crew it follows `SCENE_BOX`. Art that is not mirror-safe keeps its native side.
- Manny: native left, not mirror-safe (readable TAVARES patch), so text is on the right (`dd-dlg-box side-right` in the dry dock). How his side was chosen before: it was fixed (lower right by CSS); now it comes from `textSide('yardForeman')`.
- New art for contacts: register with `native` and `mirrorSafe: true` (no readable text), and the side is then picked per contact. Briefs: `docs/ASSET_BRIEFS.md` (each prompt names the side, alternating; no readable text). Test: `tools/art_side_test.py`.

## Frames with real openings (owner, 2026-12-13)
Screens and windows that sit in a room picture are now transparent holes in the frame; the live view is drawn BEHIND the picture (elements marked `under` in `scene.js` are moved before the room's `img.frame`), so the frame's edge lies over the view. `tools/cut_windows.py` makes the cuts (run it after `even_palette.py`): holes are in stage pixels (the same numbers as `scene.js`), 2 px smaller than the glass. Original = `<room>_original.webp` (alpha, soft edge; the uncut jpg is in `art_src/rooms/uncut/`), Retro = `<room>.png` with hard-edged holes (colours untouched, palette rules hold; uncut copy in `art_src/rooms/uncut/`). `art.js` loads `.webp` for these rooms.
| Frame | Openings (live view behind the frame) |
|---|---|
| bridge | already cut (main window, top strip, centre display, desk pads, monitors, helm minis) **and now the two side windows**: the holes were always there, the side views were drawn over the frame; `sideWindows()` now comes before the frame in `scene.js`. UI changes nothing. |
| quarters | the wall screen (the quarters screen) |
| walkway | the four signs: BRIDGE, SCIENCE, MEDICAL, QUARTERS |
| walkway2 | the LAUNCH BAY and ENGINEERING signs, the ship-map screen |
| science | the five screens (banner, samples, Main Computer, research monitor, ROV console) |
| medbay | the window (outside view, marine snow, depth readout) |
| launchbay | the console screen, the airlock gauge, the LAUNCH BAY 2 sign |
| engineering | the main screen and the two side screens |
Not changed: the reactor cores in Engineering (glow over the art, blended), the dry dock (no screens), crew sprites. Not cut: console and PED frames (`pda-frame*.webp`, `comm-pin*.webp`) are separate frames; say if they need openings too. A new room screen: add its polygon to `HOLES` in `cut_windows.py`, mark the element `under`, run the tool.

## Crew faces: native sides (owner, 2026-12-13)
`PORTRAITS.communications` and `PORTRAITS.helm` are native LEFT, `PORTRAITS.sensors` native RIGHT (how they sit relative to the Captain), not mirror-safe, so the game never flips them (`art.js`, test `art_side_test.py`). The crew scene pictures (`SCENES`) are unchanged: all three show the figure on the left and keep their `SCENE_BOX` text place. `docs/ASSET_BRIEFS.md` has the crew side rule for future crew prompts.

## Contact portraits (owner's routine, from 2026-12-13)
Per picture: the owner's 1254x1254 PNG goes in `art_src/contacts/<file>.png` (kept as handed over); `python3 tools/contact_art.py` makes `tablet/retro/assets/contacts/<file>_original.jpg` (512) and `<file>.png` (64, palette, checked with `check_asset.py`); register it in `CONTACT_PORTRAITS` in `art.js` as `file: [contact id, native side]` (mirror-safe: no readable text in the art). Done so far: `okafor` (id `operationsDirector`, native right), `uoa_accounts` (`uoa_accounts`, left), `webb` (`researchCoordinator`, right), `grey_net` (`grey_net`, right). The other 12 portraits of `ASSET_BRIEFS.md` follow the same routine. These have a face only, no dialogue frame (SCENES) yet. Checked with a face-row screenshot of each, as placed and forced to the other side: the face goes on its side, the text on the other, and the mirrored copy flips cleanly. Tests: `art_side_test`, `dialogue_side_test`.

## Pictures never flip (owner, 2026-12-13: "once a side has been chosen, it is fixed; only sprites can flip")
Replaces the earlier mirroring rules above. `art.js`: no random side, no `mirrorSafe`, no `flip-x`; `pictureMirror()` is always false (kept for old callers); `pictureSide(id, set)` = the picture's `native` side; `textSide(id)` = the opposite. A picture with no `native` gets a default that matches today's look: a face (PORTRAITS) is `left`; a crew scene keeps its `SCENE_BOX` text place. `sidesDefaulted()` lists them. Sprites still flip (not touched). Tests: `art_side_test`, `dialogue_side_test`.
**Pictures with no `native` registered (default in use):** faces `executiveOfficer` (ARIA), `science` (Dr. Patel), `engineering` (Chief Doyle), `security` (Lt. Washington): left. Scenes with no side: `communications`, `helm`, `sensors`, `executiveOfficer`, `science`, `engineering`, `security` (text place from `SCENE_BOX`: helm right-short, science side-left, security left, engineering bottom, others right; all three bridge crew scenes show the figure on the left today, Alex included). The owner should say which of these need a side.

## Tight head-and-shoulders pictures for Comms (owner, 2026-12-13)
`tools/contact_art.py` also writes `tablet/retro/assets/contacts/<file>_tight_original.jpg` (128x128, smooth) and `<file>_tight.png` (64x64 palette) for the four contacts, the six crew faces plus ARIA, and Manny. The crop box of each is in `CROP` / `CREW_SRC` in `contact_art.py` (face centre x, y and size in the source's own pixels): change a number and run the tool to tune one. Crew faces are already tight, so they use the whole 512 picture. `art.js`: `tightPicture(id)` = url for the current Pictures setting or `null` (no portrait yet); `tightImg(id, cls)` = an `<img>` that follows the setting (or `null`). Ids are the contact or crew ids (`operationsDirector`, `researchCoordinator`, `uoa_accounts`, `grey_net`, `yardForeman`, `communications`, `helm`, `sensors`, `executiveOfficer`, `science`, `engineering`, `security`). A new contact: add its `CROP` entry and its `TIGHT_IDS` line. Never flipped.

## New bridge frame, cut (owner, 2026-12-14; NOT wired into the game)
Source: `art_src/bridge2/bridge_frame_v2_original.png` (1448 x 1086, 4:3, kept as handed over). `python3 tools/cut_bridge2.py` makes `tablet/retro/assets/bridge2_original.webp` (1448 x 1086, alpha) and `bridge2.png` (320 x 240 Retro, palette, hard holes; `check_asset.py` ok). The old bridge files are untouched; `art.js`, `scene.js` and the tests are not changed (the owner's redesign is to come).
**The non-integer width:** 1448 / 320 = 1086 / 240 = 4.525, the same both ways, so nothing is stretched. The Original is NOT resampled (the stage scales it by 1920 / 1448 = 1.326, as it scales the other room pictures). The Retro copy is the whole picture resampled ONCE to 320 x 240 (Lanczos, then snapped to the palette), and its holes are cut on the 320 x 240 grid (a pixel is a hole when its centre is inside the opening), so a Retro hole is within half an art pixel (about 3 stage px) of the Original one. Place a screen behind the picture a few pixels bigger than the opening, so both holes are covered. The openings in stage pixels (1920 x 1440) = picture px x 1.326.
**Measured from the picture** (the generator drew the main screen wide, and the Captain's screen with perspective): the three flat-magenta openings are keyed exactly (1 px grown to remove the pink fringe); the four dim screens are polygons measured on the picture, kept clear of the crew in front of them and cut 2 px inside the glass.
| Opening | Picture px: x, y, w x h | Art px (320 x 240): x, y, w x h | Aspect (w : h) | Shape |
|---|---|---|---|---|
| MAIN | 148, 119, 1153 x 297 | 33, 26, 255 x 66 | 3.88 : 1 | rectangle |
| NOTIFICATION | 462, 22, 525 x 52 | 102, 5, 116 x 11 | 10.1 : 1 | rectangle |
| CAPTAIN screen | 518, 825, 413 x 158 | 114, 182, 92 x 35 | 2.61 : 1 as boxed; about 2.5 : 1 true | trapezoid: top-left 543,827, top-right 903,825, bottom-right 930,981, bottom-left 519,982 (the top is 360 wide, the bottom 411) |
| NICOLE's console screen | 242, 548, 127 x 92 | 53, 121, 29 x 20 | 1.38 : 1 | polygon (her shoulder and headset cover its lower left) |
| ALEX's console screen | 1080, 547, 111 x 93 | 239, 121, 24 x 20 | 1.19 : 1 | polygon (his shoulder and headset cover its lower right) |
| LEFT mini screen (Captain's console, left wing) | 138, 825, 227 x 100 | 31, 183, 49 x 21 | 2.27 : 1 | parallelogram, slants like the console |
| RIGHT mini screen (right wing) | 1084, 826, 228 x 101 | 240, 183, 49 x 22 | 2.26 : 1 | parallelogram |
Note for the design: **none of the three big screens is 4:3** (main 3.9 : 1, notification 10 : 1, Captain about 2.5 : 1 with perspective), so a 4:3 page does not fill them; the Captain's screen leans (use `slanted()` as for the other room screens). The 20 buttons around the Captain's screen are drawn in the frame (5 above, 5 below, 4 each side as drawn: 18 in all; the picture has 4 buttons down each side).

## Bridge frame v3, geometry fixed in code (owner, 2026-12-14; NOT wired into the game)
The generator did not hold the ratios, so `tools/cut_bridge3.py` retouches `art_src/bridge2/bridge_frame_v3_original.png` (1448 x 1086): for each flat-magenta opening it finds the **largest axis-aligned rectangle of the wanted exact ratio that fits inside the magenta** (centred), makes THAT the opening, and paints the leftover magenta with bezel (the colour of the steel beside it, row by row, a dark edge round the new opening). Output: `tablet/retro/assets/bridge3_original.webp` (1448 x 1086, alpha, not resampled) and `bridge3.png` (320 x 240 Retro, palette, hard holes; `check_asset.py` ok). Same resampling rule as bridge2 (whole picture once to 320 x 240, holes cut on that grid). `python3 tools/cut_bridge3.py --preview` writes `tools/shots/bridge3_holes.png` (green behind the holes) and `bridge3_retro_holes.png`.
| Opening | Generator's magenta (x, y, w x h) | Opening now: picture px (x, y, w x h) | Art px, 320 x 240 (x, y, w x h) | Exact aspect | Of the picture |
|---|---|---|---|---|---|
| MAIN | 156, 113, 1136 x 299 (3.80 : 1) | 327, 113, 792 x 297 | 72, 25, 175 x 66 | 8 : 3 | 54.7% wide, 27.3% tall |
| NOTIFICATION | 465, 23, 518 x 47 (11.0 : 1) | 540, 24, 368 x 46 | 119, 5, 82 x 10 | 8 : 1 | 25.4% wide, 4.2% tall |
| CAPTAIN screen | 536, 811, 376 x 161 (trapezoid, 2.3 : 1) | 618, 812, 212 x 159 | 137, 179, 46 x 36 | 4 : 3 | 14.6% wide, 14.6% tall |
| NICOLE console screen | polygon | 253, 545, 119 x 95 | 56, 120, 26 x 21 | 1.25 : 1 | cut round her shoulder and headset |
| ALEX console screen | polygon | 1073, 545, 116 x 95 | 237, 120, 26 x 21 | 1.22 : 1 | same |
| LEFT mini screen | polygon | 126, 804, 239 x 112 | 28, 178, 52 x 24 | 2.13 : 1 | parallelogram, slants like the console |
| RIGHT mini screen | polygon | 1081, 805, 237 x 111 | 239, 178, 52 x 24 | 2.13 : 1 | parallelogram |
(In picture px the three retouched openings are exact. The Retro hole rounds to the 320 x 240 grid, so its pixel counts are within one art pixel of the exact ratio.)
**The size cost:** the exact 8:3 main opening has to fit the generator's magenta height (297 px), so it is 792 px wide, 55% of the picture (a 3.8 : 1 opening could not be an 8:3 one without becoming shorter). The exact 4:3 Captain screen is 212 x 159. These are smaller than the 72.5% / 18.75% of the brief. Options if too small: (a) keep the wide opening and have UI fit 8:3 pages with side bars (the visible page is the same 792 px wide; the frame looks wider); (b) grow the retouched openings by a few px into the bezel (up and down) by hand; (c) ask the generator for a taller main screen (it needs to be about 430 px tall for 1150 px wide) or accept the smaller screens.
**The 20 buttons round the Captain screen:** counted on v3: **5 above, 5 below, 5 in the left column, 5 in the right column = 20**. The retouch does not move them. The new opening is 212 px wide inside a recess about 375 px wide, so the side buttons are about 100 px from it; the dark recess either side of the opening is painted (it reads as the screen's housing). If the owner wants the side buttons closer, the ten side buttons would be cut out and moved inward about 70 px (a code job, with the recess redrawn behind them): not needed for the frame to work.

## Bridge frame v4, cut the same way (owner's latest, 2026-12-14; NOT wired into the game)
Source `art_src/bridge2/bridge_frame_v4_original.jpg` (1152 x 864 JPEG, kept as handed over). `python3 tools/cut_bridge3.py v4 [--wide] [--preview]` (the tool now takes `v3` or `v4`; default v4) writes `tablet/retro/assets/bridge4_original.webp` (1152 x 864, alpha, quality 95) and `bridge4.png` (320 x 240 Retro, palette, hard holes; `check_asset` ok); with `--wide` it keeps MAIN as the generator's wide rectangle and writes `bridge4w_original.webp` / `bridge4w.png`. The opening of each retouch lies inside the magenta clear of the JPEG's pink fringe (3 x 3 erosion); the fringe itself is painted over. (v3 was re-cut with the same rule: its MAIN is now 331, 115, 784 x 294.)
**Resolution verdict:** 1152 x 864 is enough for the Original. The stage scales it by 1920 / 1152 = 1.667, a gentler scale than the room pictures get (1024 x 765, 1.875). The JPEG blocks are mild and soften at that scale; upscaling would only enlarge them, it adds no detail, so I do not upscale. The Retro copy (320 x 240, 3.6x smaller) hides them.
| Opening | Generator's magenta (x, y, w x h) | Opening now: picture px (x, y, w x h) | Art px, 320 x 240 | Exact aspect | Of the picture | At 1920 x 1440 |
|---|---|---|---|---|---|---|
| MAIN | 125, 91, 902 x 235 (3.84 : 1) | 263, 91, 624 x 234 | 73, 25, 173 x 65 | 8 : 3 | 54.2% wide, 27.1% tall | 1040 x 390 |
| NOTIFICATION | 371, 19, 410 x 36 (11.4 : 1) | 436, 20, 280 x 35 | 121, 6, 78 x 9 | 8 : 1 | 24.3% wide, 4.1% tall | 467 x 58 |
| CAPTAIN screen | 427, 646, 297 x 126 (trapezoid, 2.36 : 1) | 491, 646, 168 x 126 | 136, 179, 47 x 35 | 4 : 3 | 14.6% wide, 14.6% tall | 280 x 210 |
| NICOLE console screen | polygon | 198, 432, 97 x 75 | 55, 120, 27 x 21 | 1.29 : 1 | cut round her shoulder and headset | |
| ALEX console screen | polygon | 854, 432, 99 x 75 | 237, 120, 28 x 21 | 1.32 : 1 | same | |
| LEFT mini screen | polygon | 106, 639, 186 x 93 | 30, 178, 51 x 25 | 2.0 : 1 | parallelogram | |
| RIGHT mini screen | polygon | 862, 639, 189 x 92 | 240, 178, 52 x 25 | 2.05 : 1 | parallelogram | |
**Wide variant** (`bridge4w`): MAIN stays the generator's straight rectangle: 126, 92, 900 x 233 (3.86 : 1), art 35, 26, 250 x 64, 78% of the picture's width; UI fits 8:3 pages (up to 622 x 233 in the picture) with side bars.
**Verdict on the exact 8:3 main:** 624 x 234 picture px (54% of the width, 27% of the height; 1040 x 390 on the 1920 x 1440 stage). It is a clear, usable screen, but the generator's own opening is 902 wide. The wide variant gives the same visible 8:3 page and a frame that reads as one wide screen with dark margins; the exact variant reads as a smaller screen with steel wings. I recommend the exact opening for simplicity (the screen is the page, nothing fitted by UI) unless the owner wants the wide look; both files exist.
**Buttons:** counted on v4: **5 above, 5 below, 5 in the left column, 5 in the right column = 20**. The retouch does not move them; the side buttons end up about 70 px from the 168 px opening inside the painted dark recess.

## Which bridge frame is best (2026-12-14, for the owner)
Exact-ratio openings after the code retouch (largest rectangle that fits inside each generator's magenta), side by side. % of the picture; art px on 320 x 240.
| Frame | Picture | MAIN 8:3 | CAPTAIN 4:3 | NOTIFICATION 8:1 | Buttons round the Captain screen | Generator's own MAIN |
|---|---|---|---|---|---|---|
| v2 | 1448 x 1086 PNG | 51.9% x 26.0% (art 166 x 62) | 14.1% x 14.1% (45 x 34) | 26.5% x 4.4% (85 x 11) | **18** (4 per side) | 3.92 : 1, 79% wide |
| **v3** | 1448 x 1086 PNG | **54.1% x 27.1% (art 173 x 65)** | 14.4% x 14.4% (46 x 34) | 23.2% x 3.9% (74 x 9) | **20** | 3.84 : 1, 78% wide |
| v4 | 1152 x 864 JPEG | 54.2% x 27.1% (art 173 x 65) | 14.6% x 14.6% (47 x 35) | 24.3% x 4.1% (78 x 10) | **20** | 3.84 : 1, 78% wide |
**Rank: 1. v3, 2. v4, 3. v2.** v3 and v4 meet the same spec (20 buttons, flat main screen, crew Nicole left, Marcus centre low with real controls, Alex right, none covering the main screen) and give the same exact-ratio sizes (about 54% x 27% main, 14.5% Captain screen). v3 wins on quality: a lossless 1448 px PNG (the stage scales it down by 0.75, so it stays sharp) against v4's 1152 px JPEG (scaled up 1.67, softer, with blocks). v4 is a close second: its crew sit a little lower. v2 is last: only 18 buttons (4 per side) and the smallest exact screens.
**Can the best one be edited in code to meet the spec fully?** Yes for every shape in the spec: exact 8:3 main, exact 4:3 Captain screen, exact 8:1 notification, flat straight edges, dim screens as clean cut-outs, all with the bezel repainted. The retouch cannot make a screen bigger than the generator's magenta, move the crew, or add buttons. What it cannot give is a BIG main screen: the exact 8:3 main is limited by the generator's magenta height (295 px in v3), so it is 784 px wide (54% of the picture). By hand (really: more code) I can grow it into the housing's thin top and bottom rim: about 14 px each way (my estimate from the picture: not yet tried), so about 323 px tall = exact 8:3 861 px wide (59.5% of the picture, +10%), with the housing outline repainted round it. That costs one more pass of the tool (an hour of my work, low risk). Beyond that the main screen cannot get taller: the crew's heads sit right under the housing, so a taller main needs the crew moved, and only the generator can do that.
**Recommendation:** use v3, cut with the exact openings (done: `bridge3_*`), grow the main screen to about 59% wide by repainting the rim if the owner wants it bigger. Another generator attempt is worth one try only if the owner wants a clearly larger main screen, because we fix the ratios in code and only need the generator for size and crew position. The one-line change to ask for: **"make the main screen 30 percent taller and push the crew and consoles down to make room, keep everything else the same"** (a 30% taller main gives an exact 8:3 main about 70% of the picture's width).

## Bridge frame v5, cut and splice (owner, 2026-12-14): PREVIEW ONLY, final files NOT cut, nothing wired
Source `art_src/bridge2/bridge_frame_v5_original.png` (1448 x 1086; generator's magenta: MAIN 1142 x 336 = 3.40 : 1, CAPTAIN 385 x 152 = 2.53 : 1, NOTIFICATION 517 x 46 = 11.2 : 1). Tool `tools/cut_bridge5.py` (`python3 tools/cut_bridge5.py [p3|p1]` writes `docs/mockups/bridge5_<plan>_preview.png`: magenta kept, every opening labelled with its pixel size and ratio; `--final` writes `bridge5_original.webp` and `bridge5.png` but has NOT been run: it waits for the owner's word). `cut_bridge3.py`'s magenta classifier was changed to tell the three openings apart by size and place (v3 and v4 cut the same as before).
**What was spliced (plan p3, the default, `bridge5_p3_preview.png`):**
1. **Captain's console.** 120 columns taken out of the middle of the recess (flat magenta: no seam); the two halves slide together; the ten side buttons slide inward 60 px each; the five top and five bottom buttons close in by 15% about the centre; the plate they left is filled by inpainting. Still 20 buttons, side spacing unchanged, top and bottom rows evenly spaced.
2. **Main screen.** 92 rows inserted through the middle of the main magenta at y = 317, where the wing walls are vertically uniform (measured: row-to-row change 1 against an average of 11); the new rows are the band's own rows mirrored back and forth, so the wall texture continues.
3. **Back to 4:3.** 6 rows cropped off the top and 40 off the bottom (picture edge only), then the HEIGHT squeezed by 4% (1132 -> 1086 rows); the width is untouched. (Uniform scaling plus mirrored side padding was tried first: the mirrored corner lights made chevrons, so it was dropped.)
4. **Retouch** as before: the largest exact-ratio rectangle inside each magenta, leftover painted with bezel.
| Opening | Plan p3 (default): picture px (x, y, w x h) | Ratio | Of the picture | Plan p1 (46 rows, no scaling) | Retouch only, no splice |
|---|---|---|---|---|---|
| MAIN | 183, 103, 1080 x 405 | 8 : 3 exactly | 74.6% x 37.3% | 1008 x 378 (69.6% x 34.8%) | 880 x 330 (60.8% x 30.4%) |
| CAPTAIN screen | 630, 895, 188 x 141 | 4 : 3 exactly | 13.0% x 13.0% | 200 x 150 (13.8%) | 200 x 150 (13.8%) |
| NOTIFICATION | 555, 19, 336 x 42 | 8 : 1 exactly | 23.2% x 3.9% | 352 x 44 (24.3%) | 352 x 44 (24.3%) |
The splice makes the main screen 1080 wide instead of 880 (and the preview is the plan to approve). The Captain screen does NOT get bigger from the splice (its height is the limit): the splice only closes the ring of buttons round it; with the 4% squeeze it is 188 x 141 (p3) or 200 x 150 (p1).
**Seams and faults I can see (plainly):** (a) no seam is visible in the wing walls at the inserted rows at 1x or 2x; the dark wall panel is just taller. (b) The 4% vertical squeeze is not visible, but the crew and consoles are 4% shorter than drawn (plan p1 has none). (c) Round the Captain's buttons the plate is filled by inpainting, so it is a little smoother than the drawn grain; at 3x there are faint lighter wedges at the top corners of the recess. (d) The bottom 40 rows are cropped: the picture ends right under the bottom button row, and the console's lower rim and the armrest curves are cut by the picture edge. (e) The top 6 rows are cropped: the notification housing's top outline is close to the edge. (f) The notification opening is only 336 px wide (23%): the strip's magenta is 517 px wide but 46 px tall. (g) The dark side and crew screens are left as drawn, not cut (the owner's note).

### Bridge frame v5, plan "p4" (owner's markup of the p1 preview): carve rows, no squeeze. PREVIEW ONLY
Markup: `docs/mockups/bridge5_owner_markup.jpg` (green line through the main screen: add rows; red wavy band between the crew and the Captain console: cut rows; red scribble in the Captain recess: re-cut it). Previews: `docs/mockups/bridge5_a_preview.png`, `bridge5_b_preview.png`, `bridge5_s_preview.png` (magenta kept, each opening labelled with pixel size, ratio and %). `python3 tools/cut_bridge5.py a|b|s`; the finals (`--final`) are still not cut.
**Method.** The picture stays 4:3 with NO squeeze: rows added = rows removed. R rows are removed from the band between the crew and the console lip (source y 700 to 800; the owner's red band, 730 to 790 in source rows, widened a little so the paths can wander) by **horizontal seam carving**: each seam is one wavy path, one pixel per column, through the cheapest pixels; the keyboards, Alex's and Nicole's hands, Marcus's console ends and the console lip (the orange edge) are protected so no seam crosses them. M rows are added to the main screen (as before, at y 317), C rows to the Captain recess (inserted in the four gaps between the side buttons, C / 4 each, so the side buttons stay evenly spaced), and 6 rows (top) + 40 rows (bottom) are cropped off the edge. Budget: **R + 46 = M + C**.
**How many rows can the red band give?** About **60** before it damages the crew. At 60 (plans a and b) the heads, faces, arms, hands and keyboards stay whole; what gets shorter are the chairs (the seat backs lose about 40%) and the lower torsos. At **80** (tried, not kept) the chairs nearly vanish, the keyboards are squashed to strips and Marcus sits in the console: too far. At 40 (plan s) the crew look hardly touched.
| Plan | Rows: cut (R + 46) = added (main M + recess C) | MAIN 8:3 (picture px, x, y, w x h) | % of picture | CAPTAIN 4:3 | % | NOTIFICATION 8:1 |
|---|---|---|---|---|---|---|
| p3 (earlier: 4% squeeze) | 46 + squeeze | 183, 103, 1080 x 405 | 74.6% x 37.3% | 188 x 141 | 13.0% | 336 x 42 (23.2%) |
| **a: largest, crew whole** | 60 + 46 = 90 + 16 | 163, 108, 1120 x 420 | **77.3% x 38.7%** | 614, 869, 220 x 165 | **15.2%** | 352 x 44 (24.3%) |
| b: more Captain screen | 60 + 46 = 70 + 36 | 187, 107, 1072 x 402 | 74.0% x 37.0% | 608, 856, 232 x 174 | **16.0%** | 352 x 44 (24.3%) |
| s: smaller, gentlest on the crew | 40 + 46 = 70 + 16 | 187, 107, 1072 x 402 | 74.0% x 37.0% | 614, 869, 220 x 165 | 15.2% | 352 x 44 (24.3%) |
Plan a keeps the main screen at 77% of the width (the generator's magenta is 79%: that is the limit, so more main rows would not help) and adds a little to the Captain screen. Plan b gives the Captain screen more (232 x 174) and the main screen less. The notification stays 352 x 44: its magenta is only 46 px tall (cutting from the top, as the owner allows, would shift it off the housing; not done).
**Does the owner's drawn cut work?** Yes, with two changes: the straight 60-row band could not be cut as a plain band (the keyboards sit inside it), so the cut is a wavy path in a wider band (100 rows) with the keyboards and hands protected, which is what the owner drew it for; and the Captain recess cannot get more height by cutting its width alone, so the rows come from the band (inserted at the gaps between the side buttons, full width).
**Seams and faults (plainly).** At 1x I see no seam in the faces, hands, arms or consoles; the crew read as drawn, with lower chairs. At 3x: (a) the orange console lip shows a small kink (about 2 px) near the crew's chairs, at Nicole's seat (x about 320) and Alex's (x about 1100), where a seam leaves the lip; (b) Marcus's seat back is squat and Nicole's and Alex's seat backs are shorter than drawn: the chairs now sit almost on the console; (c) a short streaky horizontal orange line in each wing at the bottom (the armrest edge, from the row inserted at the lowest gap); (d) the plate round the moved buttons is smoother than the drawn grain (inpainting); (e) the extra recess rows come in at four seams across the whole width: the dark mini screens and the wing plates got 4 px taller, flat and not visible. No visible break in the main screen's side housing. Plan a and b look the same to me at 1x.
