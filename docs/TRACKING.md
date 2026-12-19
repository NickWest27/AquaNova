# Contacts, tracks and TMA (handoff for the tracking session)

Branch `tracking` (off `tablet`); the integration session merges it. Read `CLAUDE.md`, `docs/SESSIONS.md` and `docs/CONTACT_TRACKING.md` first (the owner's 2026-11-25 rules: detection is a chance, a name belongs to a track). Never edit `temp_backup/`.

## Why this session exists (owner, 2026-12-10)
"Contacts, track files, updates and TMA resolutions are a vital part of the game. This needs a detailed review. A session should be dedicated to it."

## Owns
Detection and track logic in `tablet/js/traffic.js`, `sonar.js`, `contacts.js`, `plot.js`, `plotmath.js`, the ESM logic behind `esmView.js` and `pxEsm.js` (the look of the pages stays with the `ui` session: agree changes in your handoff), `data/world/traffic.json` (`sensing`), `docs/CONTACT_TRACKING.md`, `docs/SONAR_PAGE.md`.

## First job: a review, before any change
Write `docs/handoffs/tracking.md` with: how a contact becomes a track today, what keeps or drops it, how its position error grows, how TMA (target motion analysis) narrows it, and where the code differs from `docs/CONTACT_TRACKING.md`. Then propose fixes. Small and certain ones, do now with tests. Anything that changes how the game plays, put under "Needs the owner".

## Owner reports to start with
- **B-007 (main display):** "I'm stationary at the surface and I get good ID and positions on contacts. Then I increase speed and I lose all the contacts. Shouldn't my contacts remain? How fast does position accuracy deteriorate?" Find out whether this is by design (own noise at speed) or a bug. A lost contact should become a stale track (last known position, growing uncertainty, name kept for a while), not vanish.
- **B-003 (sensors):** "When I do an ESM sweep, make contacts appear as the correct radio band sweeps over their bearing." Contacts show up when the sweep passes their band and bearing, not all at once.

## Test
Add `tools/tracking_test.py` (stationary, then fast: tracks must persist; staleness; ESM sweep order). Run `python3 tools/run_all.py contact sonar esm traffic track`, then push. Do NOT run the full suite (owner, 2026-12-10: the integration session runs it once on the merged build).

## Contacts page facts (for the Comms contacts page: B-067, B-070; written 2026-12-19)
The Comms contacts page lists only vessels and stations that are **MET**: identified (`rec.ident`) and alive (`rec.alive`, not `rec.disabled`). It must show only what the ship can know. Read everything from the shared record (`contactsFor('ship')` entries and their `rec`, or `chartShips()` entries and their `rec`). **Never read `a.lat`, `a.lon`, `a.nm`, `a.brg`, `v.A`, `v.B`, `v.det[...]` or `posAt(v)` of a traffic entry: those are the vessel's TRUE place and range (the simulation's own working), not what the ship knows.** `c.ref` is the true vessel: its `name`, `label` and `faction` are fine only once `rec.ident` is true, and use `idName(v)` / `c.name` (it gives the name AIS declares while only her AIS says who she is; `rec.mismatch` means do not trust it).

What the ship knows, by source (`rec.src` letters; `rec.srcBy` says who holds each):
| source | bearing | range | place | identity |
|---|---|---|---|---|
| A: AIS | exact (from the place) | exact (from the place) | `rec.pos` with err 0.02 nm | what her AIS declares; `rec.mismatch` or a spoof flag means it may be false |
| S: sonar, a bearing only | yes: `rec.lines[]` (`brg`, `from`, `sig`) | **none** | none (`rec.fix === 'bearing'`, `rec.pos` null) | only if identified some other way |
| S: sonar with two bearings, or an active echo | yes | from `rec.pos` (err grows with range); an active echo (`rec.active`) gives range and bearing from the pinging listener only | `rec.pos`, err 0.15 nm or more | as above |
| S: TMA estimate | yes | from `rec.pos` (`rec.fix === 'tma'`), shown as "~" with its `err`; poor until the ship has manoeuvred | an estimate | as above |
| V: the Aqua Nova's eyes | yes | yes | `rec.pos` err 0.05 nm | yes, inside `ident_nm` (4 nm) |
| C: an AURA's camera | yes | yes | `rec.pos` err 0.03 nm | yes (the AURA's position, not the ship's: compute range and bearing from the ship) |
| E: ESM | yes: `rec.esmLines[]` (`brg`, `from`) | **none** | none | an emitter, not a ship: not MET until a sweep or a sighting identifies it |
| a lost track (`c.lost`, `rec.stale`, `rec.ageS`) | from the last place carried forward | from `rec.pos` as it was carried forward, with its growing `err` (and `pos.worst`) | dead reckoning from the last real fix | kept 15 minutes (5 if not identified) |

Rules for the page:
- A range or bearing is shown only if it comes from `rec.pos` (or `rec.lines` / `rec.esmLines` for a bearing alone), computed from the page's own centre. No `rec.pos` means "no range", never a guess. If `rec.pos.err` is large (over 0.3 nm) or `rec.fix` is `'tma'`, show it as approximate ("~"). If `rec.stale`, show "last known" and its age.
- VHF voice (hailing) needs the AURA or ship within `vhfNm` of the listener (`commsModel.js`); a contact that is on the list but beyond it can be seen but not hailed. A hail is not a way to find a range.
- Only MET contacts: `rec.ident && rec.alive`. A probable match (`rec.probable`) is not MET. A natural sound (`rec.nature`) is never a vessel. Stations (installations) are `kind: 'inst'` entries: MET when `c.ident` (named).
- The sound line for the box is `rec.sound`, one consistent sentence (B-045).
