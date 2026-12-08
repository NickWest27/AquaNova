# Aqua Nova: 90s retro tablet plan

Decided: 2026-11-24 (owner). Updated 2026-11-25. The palette is in `RETRO_PALETTE.md` and `data/palette.json`; art rules for artists and AI tools are in `Guides/ASSET_SPEC.md`.

## Direction (owner, 2026-11-24)
- The **tablet branch** (`tablet`) gets a **90s retro look** for its art: **320 x 240 art, 4:3, drawn with the 64-color master palette**, scaled up by whole numbers.
- The old 16:9 stage (1920 x 1080, higher resolution) is on **`main`** and carries on as the **desktop version**.
- Two targets, two looks (this replaces an earlier idea of a skin flag on one codebase).

## RESKIN, NOT REDESIGN (owner, 2026-11-25)
The owner wants the **same game**: same screens, buttons, layout and info displays. Only the **frames and art assets** change to the retro look. Making the info displays (charts, text, canvases) more retro is a possible **later, separate step**, only when the owner asks. A first attempt (2026-11-24) rebuilt the bridge as a native 320 x 240 pixel screen with its own layout; the owner rejected it as a redesign. That code is kept as an experiment in `tablet/retro/` and is not built on.

How the reskin works in code (bridge done first): the AI-made 320 x 240 PNG frame, with transparent holes where the live screens go, is shown at 6x with hard pixels (`tablet/retro/assets/bridge.png`, used in `tablet/js/scene.js`). The original screens and buttons are placed behind it or on top of it at the hole positions. The bridge stage is 1920 x 1440 (4:3); other scenes stay 16:9 until their frames are replaced. See `HANDOFF.md`.

## Why retro (owner, 2026-11-25)
The retro look is **not** about purism (no NES, PlayStation or DOS pastiche). It removes production problems that kept costing immersion:
1. **Art consistency.** Room frames came out looking like they belonged to different games. A fixed palette with fewer colors makes every asset look like one set.
2. **People you can see and talk to.** Realistic animation is too hard and voice audio is large and complex. The 90s answer is the **static portrait with a speech bubble or text box**, which fits the communicator and crew dialogue.
3. **Believable cut scenes and animation.** A low-resolution style makes believable cut scenes and animation possible, where high-definition assets were out of reach.
4. **Believable sound.** Retro-style sound is easier to make convincingly than high-definition sound.
5. **Programmatic animation and sound.** Both can be generated in code, so the game can do more and still feel believable. The owner called this a big deal.
6. **Immersion.** Visuals, sound and interaction were being compromised by programming and asset-making limits. A style that matches what can actually be made well should fix that.

Test for later decisions: does a choice make assets **more consistent** and **cheaper to make or generate in code**, **without changing the game itself**? If not, it works against the reason for the retro look.

## Notes for the work
- Art is drawn at 320 x 240 native and scaled by whole numbers only (6x = 1920 x 1440 stage pixels; the page then scales that to fit the screen). Frames have fully transparent holes for the live screens.
- Reserved meanings (keep stable): amber = mission, red = error or alert, green (slot 14) = known contour or OK, blue (slot 13) = interpolated. Do not use these colors for decoration on panels. The water ramp (slots 16-25) is not reserved.
- AI-generated art: generators cannot make true pixel grids. Generate larger at 4:3, shrink to exactly 320 x 240, snap to the palette, then clean by hand (see `Guides/ASSET_SPEC.md`). The bridge frame of 2026-11-25 came out palette-only at 320 x 240 with transparent holes.
- Git: the owner does not use git; Claude works on `tablet`, tests, runs `tools/update_sw.py`, commits and pushes. `main` is the desktop version and is not touched unless asked.
- Deferred ideas (not started): programmatic sound, programmatic animation and cut scenes, static crew portraits with speech boxes, more-retro info displays (pixel-native chart, small font for dense pages).

## Picture consistency (2026-11-27)
- Colour and brightness: every room is matched to Engineering (`tools/even_palette.py`, CIE Lab: lightness histogram, colour mean and spread, 85% strength). Originals in `art_src/rooms/`.
- Pixel size: Engineering, quarters, science and the launch bay are crisp pixel art (an art pixel about 5.6 stage px). Walkway A1, walkway AN-1 and the medbay are soft, noisy paintings. Rebuilding them as pixel art by filter (REPIXEL in the script) and sharpening were both tried on 2026-11-27: the owner found the rebuild smudged, and sharpening only adds noise. They stay as they are until they are redrawn.
- Retro copies: 320x240, the 64-colour palette, no dithering, then stray single pixels removed (noisy sources used to turn into speckle).
- For new art: ask for pixel art at 1024x768 with a 3 px pixel grid (about 341x256 art pixels), flat cel shading, cool blue-grey steel with amber and cyan accents, Engineering as the reference. Then put the file in `art_src/rooms/` and run the script.

## Console pages: HD or retro (owner, 2026-12-06)
The owner likes the **original** portraits, crew sprites and room frames. The pages a console opens get a setting of their own:
**PED > Settings > Display: consoles**, *HD* (default) or *Retro pixels* (`getConsoles`, `setConsoles`, `retroConsole(name)` in `art.js`).
Retro console pages are native 320 x 240 screens (`pxcanvas.js`, the 64 palette colours, the AQ Pixel glyphs, whole-device-pixel scaling), as
the engineering computer. The plan is to draw a retro version of every console page, one at a time, keeping its HD version.

| Console | HD | Retro | Notes |
|---|---|---|---|
| Launch bay (port diagram) | yes | yes | `drawBayHD` / `drawBay` in `bayDiagram.js`; the cards and panel around it are still HD |
| Engineering computer | no | yes | `RETRO_ONLY`: shows retro in both settings until an HD version exists |
| Ship map (hub wall) | no | yes | `RETRO_ONLY` |
| Main display | yes | NAV, HLM, SNR | `pxMain.js` (HLM), `pxNav.js` (NAV), `pxSnr.js` (SNR; actions shared with the HD page through `snrAct` in `sonarView.js`), `PX_PAGES`: a page listed there is one pixel screen with the tabs and keys drawn in; TAC, VW, SYS still open HD |
| Launch bay (panel and cards), Helm, Navigation, Sensors, Comms, AURAs, Remora, Science lab, Systems, Logbook, PED, Manual | yes | to do | add the name to `RETRO_READY` when its retro version lands |

The whole game is one 4:3 picture: 320 x 240 times the biggest whole number n that fits the screen in device pixels, centred (owner, 2026-12-07; the rules are in CLAUDE.md, "Screen and scaling"). On the owner's 11-inch iPad Air n = 6: 1920 x 1440 device pixels, 960 x 720 CSS. Rooms, HD pages and pixel consoles all fill that box; HD is smooth-scaled into it, never given more room. Outside it is the monitor bezel (`#bezel`, drawn by `app.js` with `drawBezel` from `tablet/js/pxFit.js`) or plain dark, and nothing else: every control floats inside the picture.

### Design order (owner, 2026-12-08)
HD is the standard console look; retro comes later from the same code. Lay a screen out on the 320 x 240 grid (every box, label and tap area in art pixels: the grid is the real limit, about 50 characters across), then judge the look in HD (`createScreen(..., { hd: true })`, 1920 x 1440). The retro version is the same layout drawn in pixels, with hand touches where a pixel version needs them.

### Readability rules for 320 x 240 console pages (first set on the Main display, 2026-12-06)
- **One screen holds the whole console**: tabs along the top (16 px), the page, the keys along the bottom (rows of 21 px). No HTML chrome around it.
- **Numbers that matter at 2x** (`scr.text(..., 'right', 2)`: 12 px a digit): speed, depth, heading. Labels, scales and units at 1x.
- **Short labels**: SPD, DEP, HDG; ordered values in amber (`>150`) beside the actual value in yellow.
- **Tap targets at least 15 art px high** (about 7 mm on an iPad at 3 device px per art px). `bay_test.py` checks this for the Main display.
- **One idea per box**, a 1 px frame with its title cut into the top line.
- **Drop what does not fit** rather than shrink it.
- **Follow the owner's reference photos** where there is one (HLM: bracket scales with ringed markers, oval tanks and lamps; the triangle was tried and dropped).
- **Chart labels**: placed last, on a dark backing, clear of every mark; each tries spots round its mark and is left off if none is free (the NAV page).
- Gauges that move (horizon, compass card) redraw about 20 times a second while the page is open; the rest of the game ticks at 5.

