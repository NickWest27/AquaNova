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
Tests: `tools/pictures_test.py`, `crew_sprite_test.py`, `retro_test.py`, `quarters_screen_test.py`.

## Where things are
- Originals and sources: `art_src/` (crew, rooms, ship; 40 MB, outside the served folders). Served art: `tablet/retro/assets/` (rooms: `<room>_original.jpg` plus `<room>.png`; crew: `crew/`; sprite frames: `crew/sprites/`) and `tablet/assets/`.
- Registration: `PORTRAITS`, `SCENES`, `SCENE_BOX` in `tablet/js/art.js` (keyed by crew id from `data/contacts.json`); sprites and `WALK` in `tablet/js/scene.js`.
- Previews of the sprite sheets: `tools/shots/sprites/`.

## What is missing (owner's list; do these in this order unless the owner says otherwise)
1. **Manny Furtado, yard foreman** (new, 2026-12-09): portrait (face for lists, 512x512 and a 64x64 Retro copy) and later a 1024x765 scene picture. The look is in `docs/STORY_BIBLE.md` (Appearance) and the art brief in `Guides/ASSET_SPEC.md`. Planned file: `images/contacts/manny_furtado.png` (the path in `data/contacts.json`; check how `art.js` finds contact pictures, because he is a contact and not a crew id yet; the main session decides whether he becomes a caller on the communicator).
2. **Lt. Washington without his vest**, and **back views** of the standing crew.
3. **Walk sequences:** the generated sheets had the wrong order of movements, so walk cycles are off (`WALK` in `scene.js` is empty; the saved Patel table is `WALK_SAVED`; `crew_sprite_test` expects no walk frames). Doyle, Washington and Dr. Patel need correct sheets. Turn walking back on only when they exist, and update the test.
4. **Nicole Brooks:** the dialogue picture is a stand-in; the owner wants an over-the-shoulder pose at the comms station like Marcus.
5. **Manual pictures:** `docs/MANUAL.md` has 30 `[Picture: ...]` / `[Diagram: ...]` placeholders. `docs/manual/` holds 10 screens made by `manual_shots.py`. List which placeholders are still open and which can be made from the game; the owner draws the rest.
6. Anything the owner attaches. For each picture: keep the original in `art_src/`, make the Retro copy, run `check_asset.py`, register it in `art.js`, look at a screenshot (`python3 tools/smoke.py`, shots in `tools/shots/`).

## Open decisions for the owner (do not block on them)
- `art_src/` (40 MB) and `temp_backup/` (45 MB) are in the repo: keep or move out? (Check that the Pages workflow does not need `art_src/` first.)
- Delete the unused `tablet/retro/` prototype app?

## Finish
`python3 tools/smoke.py`, then the related tests (`pictures crew_sprite retro quarters_screen palette`), and the full `python3 tools/run_all.py` before the end (about 26 minutes; do not edit game code while it runs). Run `python3 tools/update_sw.py` before each commit (new art files change the service-worker list). Commit with the two trailer lines from the session instructions, push `assets`, never open a PR. Update this file and `docs/HANDOFF.md` (short) when something changes. Anything that needs the owner goes in a "Needs the owner" list in this file.
