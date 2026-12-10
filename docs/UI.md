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
