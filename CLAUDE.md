# AquaNova: working notes for Claude

Browser game: a deep-sea research submarine, the Aqua Nova. Plain HTML, CSS and ES modules. No build step yet.
Read `ProjectNorms.txt` for code style and `DEVELOPMENT.md` for decisions and known problems.

## Branches (set 2026-11-24)
- `main`: the desktop version, 16:9 at 1920x1080. It started as a copy of the tablet game and will be reworked.
- `tablet`: **the branch we work on with the owner.** 90s retro look, 4:3, 320x240 art (frames 6x on the stage), scaled as below, only the 64 colors in `data/palette.json` (see `docs/RETRO_PALETTE.md`). Most displays will need redesigning to stay readable and usable. The owner tests on an iPad.
- **Screen and scaling (owner, 2026-12-07):**
  - The whole game is one 4:3 picture. Pixel art is 320x240. HD consoles are 1920x1440 (the same size as the room stage).
  - Scale the picture by the biggest whole number n where 320×n and 240×n fit the screen in real device pixels (CSS size × devicePixelRatio, inside the safe area). Centre the picture.
  - On the owner's iPad Air 11-inch (M3, 2360x1640, which is 1180x820 in CSS), n = 6. The picture is 1920x1440 device pixels (960x720 CSS).
  - Everything outside the picture is the bezel, edge to edge. When the bezel is off, that area is plain dark. Do not draw anything else in the bezel area: no titles, buttons, PED, pin or crew lines.
  - All controls go inside the picture. The back button, ?, PED and pin float over the picture's corners.
  - HD consoles fill the same box as the pixel art, smooth-scaled. Do not give HD a bigger box.
  - Different screen sizes get their own n. Do not stretch the picture and do not use fractional scales for pixel art.
  - Show the owner a mockup before any big layout change.
- **Design grid (owner, 2026-12-08):** every screen is laid out on the 320x240 grid: boxes, labels and tap areas in art pixels, text in 6x8 cells (about 50 characters across). Judge the look in HD (`createScreen(..., { hd: true })`, 1920x1440, the standard for consoles). Retro is the same layout drawn in pixels (`{ hd: false }`), parked under PED > Settings > Developer for now. Keep screen content clear of the corner buttons (art x 30 to 276 on the top line).
- The owner does not use git. Claude does all of it: work on `tablet`, run the tests, run `python3 tools/update_sw.py`, commit, push `tablet`.
- **Before parking** (end of a session): update `docs/HANDOFF.md` (what is done, what is half done, what is next, how to test), and make sure everything is committed and pushed.
- **Starting a session:** read `docs/HANDOFF.md` and `docs/RETRO_SKIN_PLAN.md` first, then `git status` and `git log -5`. `docs/HANDOFF.md` is kept short (what is done, half done, next, how to test); the old history is in `docs/HANDOFF_ARCHIVE.md`. Keep it short: move finished sections to the archive.

## Several sessions
Topic sessions (mapping, assets, bugs) work on their own branches and never push `tablet`; this session merges them. **Read `docs/SESSIONS.md`** (branches, who owns what, merge routine, handoff files).

## Docs
- **The Captain's Manual is `docs/MANUAL.md`** (player-facing, chapters per system; also our reference for how the systems work). It is also the in-game book on the bridge (`tablet/js/stations/manual.js` sets its pages from the file). **Any change a player would notice updates the manual in the same session.** It is a game manual: a Prologue (story, ship, crew), an `### Overview` at the start of each chapter teaching the system and its theory, and `[Picture: ...]` / `[Diagram: ...]` lines where the owner's screen pictures and drawings will go. (The crew's how-to guides were retired on 2026-11-29; the crew point to their chapter instead.)
- All project docs live in the repo, in `docs/` (the hub is `docs/DEVELOPMENT.md`; the root `DEVELOPMENT.md` is an old stub). Keep the Claude Project copy (`claude/...`) the same when you change one. Art guide: `Guides/ASSET_SPEC.md`.
- **Retro is a RESKIN, not a redesign.** Same game, same screens; only frames and art change. Read `docs/RETRO_SKIN_PLAN.md` before touching art.

## Rules
- **Use relative paths only.** Never start a path with `/`. The game is hosted at `/AquaNova/` on GitHub Pages.
  - Imports: `../game/state.js`
  - Files loaded by JS: `fetch(new URL('../data/x.json', import.meta.url))`
  - CSS images: relative to the CSS file.
- **File names are case-sensitive.** Pages is case-sensitive. A Mac is not. Match the case exactly.
- **Logging:** use `dlog()` from `utils/log.js` for routine messages. It is silent unless debug mode is on (`?debug=1`). Use `console.warn` or `console.error` only for real problems.
- **Every page's entry script imports `utils/debugPanel.js` first.** It must run before other code to catch early errors.
- **No popups.** The owner does not like popups or modal dialogs: they break immersion (2026-12-05). Anything a crew member asks or reports goes through the communicator: a held line with answer orders (`say(..., { choices: [...] })` in `notify.js`, orders in `stations/crew.js`). Use `modal()` only for real out-of-game things (settings, save, sleep).
- **Touch first.** The owner plays on an iPad. Every action needs a tap path. Do not add keyboard-only or hover-only controls.
- **Do not edit `temp_backup/`.** Old files, kept for reference.
- Work on a branch. Do not push to `main` unless asked.

## Test before you push
```
python3 tools/smoke.py
```
This loads each screen at iPad size from a `/AquaNova/` subpath. It fails on console errors, uncaught errors, 404s and a broken debug panel. Screenshots go to `tools/shots/`. Look at them.

## Debug on the iPad
- Tap three times in the top-left corner (or press `` ` ``) to open the log panel. It has Copy and Clear buttons.
- Add `?debug=1` to a page URL to see routine logs. `?debug=0` turns it off.

## Hosting
GitHub Pages serves the repo at `https://nickwest27.github.io/AquaNova/` (a menu; `.github/workflows/pages.yml` puts branch `tablet` under `/tablet/` and `main` under `/desktop/`). **The iPhone PED companion is `https://nickwest27.github.io/AquaNova/tablet/ped/`** (not `/AquaNova/ped/`: that is a 404). Local option: `start_server.command` (Mac).
