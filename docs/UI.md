# UI and displays (handoff for the UI session)

Branch `ui` (off `tablet`); the integration session merges it. Read `CLAUDE.md` (**the screen, scaling and design-grid rules are the owner's: follow them exactly**) and `docs/SESSIONS.md` first, then `docs/RETRO_SKIN_PLAN.md` (Console pages: HD or retro; Design order; Readability rules), `docs/SCREENS.md`, `docs/UI_NOTES.md`. Never edit `temp_backup/`. The owner tests on an iPad (1180 x 820 CSS, n = 6). **Show the owner a mockup before any big layout change** (a picture in the chat or `tools/shots/`, not a code change).

## Owns
`tablet/js/px*.js` (the pixel pages: `pxPage.js`, `pxNav.js`, `pxSnr.js`, `pxMain.js`, `pxCraft.js`, `pxComms.js`, `pxNavFill.js` for the look only), `pxcanvas.js`, `tablet/js/levels.js`, the HD console pages in `tablet/js/stations/`, `tablet.css`, `docs/SCREENS.md`, `docs/UI_NOTES.md`. The land fill and coast logic belong to the mapping session; ask before changing how the fill is computed.

## Know this
- **Design grid:** every screen is laid out on 320 x 240: boxes, labels and tap areas in art pixels, text in 6 x 8 cells (about 50 characters across). Judge the look in HD (`createScreen(..., { hd: true })`, 1920 x 1440). Retro (`{ hd: false }`) is the same layout drawn in pixels, parked under PED > Settings > Developer. Keep content clear of the corner buttons (art x 30 to 276 on the top line). Everything outside the picture is bezel: draw nothing there.
- **Touch first**, tap targets at least 15 art px high, short labels, one idea per box, drop what does not fit (the Readability rules).
- **No popups** for crew questions and reports (the communicator). The depth keypad and the NAV DEST and ROUTE dialogs stay as modals (owner's decision).
- Palette: only the 64 colours in `data/palette.json`; `python3 tools/palette_audit.py` shows where the code leaves it.
- State of the consoles (RETRO_SKIN_PLAN table): the Main display (NAV, HLM, SNR) and the engineering computer, launch bay diagram and ship map are pixel screens; TAC, VW, SYS on the Main display, and Helm, Navigation, Sensors, Comms, AURAs, Remora, Science lab, Systems, Logbook, PED and Manual are still HD pages to redesign on the grid.

## Do, in this order (ask the owner if the order is not clear)
1. Audit the screens against the Readability rules and the grid: a table in this file (screen, state, problems: text over 50 characters, tap targets under 15 px, content under the corner buttons, own colours outside the palette, own warning numbers instead of `levels.js`).
2. Mockups for the first screen the owner picks (propose TAC, VW or SYS on the Main display, the unfinished tabs). Wait for the owner's pick; work on the audit's cheap fixes meanwhile.
3. Redesign one screen at a time, with its test (`bay_test.py` checks the tap-target size for the Main display), screenshots in `tools/shots/` looked at, and the manual updated if a player would notice.

## Test and finish
`python3 tools/smoke.py`, the related tests (`main_display nav_view bay pictures retro hlm snr`), the full `python3 tools/run_all.py` before the end (about 26 minutes; do not edit game code while it runs). `python3 tools/update_sw.py` before each commit. Commit with the two trailer lines from the session instructions, push `ui`, never open a PR. Keep a "Needs the owner" list in this file.

## Audit (2026-12-10, `python3 tools/ui_audit.py`)
The tool opens every station and every drawn tab and lists tap areas under 15 art px and areas under the corner buttons. Pixel = one 320 x 240 canvas; HTML = DOM page still to redesign. The state list under "Know this" is out of date: most consoles are pixel pages now.

| Screen | State | Problems found |
|---|---|---|
| Nav (station) | HTML | still a DOM page (12 controls) |
| Helm, Sys, Remora, Bay, Eng, Aura, Comms LNK/CTL/MAL, Sensors AUR/ESM | pixel | none by the tool's tests (Sys and Remora show 0 and 1 tap areas: pictures, check by eye) |
| Sensors SNR | pixel | `snr.lines` 59x11 |
| Comms CON | pixel | `dirbar.up/down` 11x9 |
| Ship map | pixel | room walkways 4 high (`room.walkway`, `walkway2`, `aft`), list rows 12 high (`list.*`) |
| Log, Lab, Manual | HTML | still DOM pages (15, 7, 23 controls) |

Fixed in this pass: three colours outside the palette (`pxNavLog.js` val, `pxSys.js` OK strip, `engShip.js` mask is a work canvas, left as is); own warning numbers in `bridge.js` (battery 25, oxygen 30) and `eng.js` (battery 25, hull 50/80) now use `levels.js`. Note the bridge battery bar turns red at 15 (was 25) and the oxygen bar at 15 (was 30). The SYS OK strip is now dark teal `#0E3B4A` (the palette has no dark green).

Not done (small, needs a look at the picture first): the tap areas listed above; text-width check (50 characters) is not automated yet.

## Needs the owner
- Pick the first screen to redesign: Nav station, Log, Lab or Manual (the HTML pages), or the small tap targets on the Ship map.
- OK that warning bars now follow `levels.js` (red at critical, not caution)?
