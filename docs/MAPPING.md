# Mapping: coast, depth grid, contours (handoff for the mapping session)

Owner's words and decisions, 2026-12-09. Work on branch `mapping` (off `tablet`); the main session merges it into `tablet` after the tests pass. Read `CLAUDE.md` first (rules, tests, commit trailers, no PRs). Never edit `temp_backup/`.

## What the owner wants
- Coastlines must come from the **most detailed source**, with **no fog of war** (the coast is well known and is always drawn).
- The NAV land fill must meet the orange coast line **pixel for pixel**, built from the same polylines that draw the line, not from the depth grid. Ponds may be filled.
- **Better bathymetry, small footprint.** The owner argues: accuracy matters **where contours are close (steep ground), at any depth**, because this is a submarine (canyon walls, seamounts, the shelf break). So refine by **slope**, not by depth. The owner does not want a huge file.
- AURAs, the ship and route plotting must respect the drawn coast line.

## Done (all on `tablet`, tested; full run 116/116 on 2026-12-09)
- **Coast = OpenStreetMap** (level 0 of `data/seafloor/rough.json`), made by `tools/make_coast.py` from `land-polygons-split-4326` (osmdata.openstreetmap.de, about 930 MB zip: `curl -L -o land.zip https://osmdata.openstreetmap.de/download/land-polygons-split-4326.zip`, unzip it; the host is allowed). Needs `pip install pyshp shapely numpy`. Polygons are joined, cut to the map box, outline simplified (0.0003 degrees in the detail box, 0.004 outside), loops under 0.0006 degrees dropped. `make_seafloor.py` still writes the old GEBCO coast: run `make_coast.py` after it.
- **Land fill** (`tablet/js/pxNavFill.js`, `landMask`): the coast segments (shared generator `forSegs` in `pxNav.js`) are a wall; the sea is flood-filled from seeds that are deep on the grid (10 m, or 3 m if a view has no deeper seed) and outside every closed coast ring; what the sea does not reach is land. Test: `tools/land_fill_test.py`.
- **Craft stop at the coast line:** `cutsCoast` and the ship check in `tablet/js/sim.js` (AURA movement and routes, and the ship, use `seafloor.crossesCoast`). Ships near any dock (1 nm; 2 nm at the home dock) are exempt because piers are drawn on land.
- **Ports:** `tools/fix_ports.py` checks `data/world/places.json` against the OSM land; Bermuda and Horta were moved into the water.

## Facts to know
- The depth grid is `data/seafloor/depth.bin` (detail box W -74.63, E -69.0, S 37.0, N 42.4, 0.005 degree cells, about 550 m) and `depth_wide.bin` (whole map, 0.02 degree). Uint16 decimetres, 0 = land, 65535 = no data, row 0 = north. `seafloor.depthAt()` (`tablet/js/seafloor.js`) answers from the finest grid that holds the point, then corrects with the fine tile contours (10 m lines in `data/seafloor/fine/`).
- The grid and contours are GEBCO (about 450 m cells), made by `tools/make_seafloor.py` from GeoJSON contour files that are **not in the repo** (`--src /path/to/bathymetry`). The grid reads about 2 m at the old coast line; near the new, finer OSM coast the grid and coast no longer meet exactly.
- Ship rules (`sim.js`): keel 8 m, so water under 8 m is a shoal; `shipPassable` uses the grid. Route planning (`tablet/js/route.js`) uses 0.3 nm cells widened by one cell, snaps a destination to the nearest safe cell (up to 8 cells), arrival radius 0.3 nm (`POI_RADIUS_NM`). Narrow harbours (Horta's marina is about 100 m wide) are smaller than one cell: ships stop near the entrance.
- Route check on 2026-12-09: routes plan to Woods Hole, New York, Newport, Bermuda, Horta, Ponta Delgada and Funchal (some snapped). Boston could not be tested (no passable start point 3 nm out). Final approach and docking were not tested.

## Mapping session log (branch `mapping`, 2026-12-09)
- **Step 1 done for the US East Coast (37 to 42.4 N, -74.63 to -69 W).** NOAA Coastal Relief Model volumes 1 and 2 (about 90 m) over OPeNDAP, host `www.ngdc.noaa.gov` (`tools/fetch_crm.py`, resumable; NOAA answers 503 at times, just rerun). `tools/make_fine_dem.py` keeps 0.025 degree blocks where the CRM slope is over 0.05 (about 3 degrees) or the grid is off by more than max(25 m, 10 %): 9,432 of 28,573 water blocks, 98 tiles, **0.82 MB deflated** in `data/seafloor/fine/<ix>_<iy>.dem` (index key `dem`). Game side: `seafloor.js` (`loadDem`, `demAt`), loaded with the contour tiles near the ship and blended into the grid at the edge of a kept block. A random check against the CRM: p90 error 15 m with the layer against 36 m with the grid alone (only part of the layer was loaded in that check). Test: `tools/fine_dem_test.py`. Where fine and grid differ by more than 8 m: `docs/MAPPING_ERRORS.md` (32 % of water cells differ by more than 8 m; 2.7 % by more than 100 m).
- **Step 2 done (2026-12-10).** `tools/coastmask.py` rasterises the drawn coast (rough.json level 0) as a wall (0.001 degree in the detail box, 0.008 over the map) and floods the sea from the piece with most deep (60 m or more) grid points; the rest is land. A 10 m seed rule is wrong for the tools: the GEBCO grid reads 10 m or more in the Hudson and floods the land. `tools/fit_to_coast.py` (last pipeline step, safe to run twice): land nodes of both grids become 0, water nodes the grid read as land get 3 m at the coast rising to 5 m at 1 km, contour lines are cut where they cross land. `make_fine_dem.py` applies the same rule to its nodes. Test: `tools/fit_coast_test.py`. 23 related game tests pass. Data size: 13.48 to 14.27 MB raw, 6.19 to 6.98 MB gzipped (+0.8 MB, all of it the fine layer; the fit changes nothing in size).
- Needs `scipy` and `pillow` for the tools (`pip install scipy`).
- Pipeline order now: `make_seafloor.py`, `make_coast.py`, `make_fine_dem.py`, `fit_to_coast.py` (make_fine_dem rewrites `index.json`, so run it last; `make_seafloor.py` drops the `dem` key).
- Contour spacing by slope is **not done**: the 10 m lines stay as they are.
- Not done yet: Bermuda and the Azores/Madeira (EMODnet WCS at `ows.emodnet-bathymetry.eu` answers, no download tried yet); marking GEBCO-only areas as less certain.
- Seam check: the worst CRM-versus-grid blocks include 40.004 N, -69.006 (the volume 1 / volume 2 join at 40.0 N and the box corner). Look at it by eye.
- The fine layer needs `DecompressionStream('deflate-raw')` (Safari 16.4 and later). Without it the game uses the grid alone.

## Needs the owner
- Hosts blocked for this session: `www.ncei.noaa.gov`, `gis.ngdc.noaa.gov`, `coastwatch.pfeg.noaa.gov` (NOAA harbour surveys and ERDDAP). Allow them if you want those sources.
- Is the 0.82 MB for the US coast fine? Adding EMODnet (Azores, Madeira) will add a little more.

## To do, in this order
1. **Better bathymetry by slope.** Sources: **NOAA NCEI Coastal Relief Model** (about 90 m; US East Coast down the slope: Hudson Canyon, the shelf break, Cape Cod, Boston, New York, Newport), **NOAA harbour surveys / chart soundings**, **EMODnet Bathymetry** (about 115 m: Azores, Madeira; the host `erddap.emodnet.eu` or `ows.emodnet-bathymetry.eu` may need adding by the owner). Bermuda and the open Atlantic stay on GEBCO and should be marked as less certain. First find out which download services this session can reach (test with `curl -I`; do not try to bypass the proxy; if a host is blocked, say so and ask the owner to allow it).
   - Compute slope and roughness from the current grid to find the steep ground. Fine cells there, coarse elsewhere; load fine tiles only near the ship (the game already loads fine tiles on demand). Quantise (about 0.5 m near the shore, coarser deep), delta-encode.
   - Report where the fine data and GEBCO differ by more than 8 m: that is the list of real errors.
   - Contour spacing follows the same rule (tight on steep ground, relaxed on flat).
   - Keep the footprint small: report file sizes (raw and gzipped) before and after. Ask before adding more than about 5 MB.
2. **Fit the grid and contours to the coast** (`tools/fit_to_coast.py`, last step of the pipeline): cells whose centre is on OSM land become 0; water cells GEBCO reads as land get 3 to 5 m, rising with distance; contours are clipped to the water side; a test samples the grid along the coast.
3. **Harbour rule:** within about 1.5 nm of any dock, 3 m of water or more is passable, the coast check is off, and arrival is wider (as at the home dock now). Then test the approach and docking at every dock.
4. Check by eye (screenshots at Woods Hole, Boston, Newport) and document: `docs/SEAFLOOR_MAPS_PLAN.md`, `docs/HANDOFF.md` (short; move finished sections to the archive), and the manual if a player would notice.

## How to test and finish
`python3 tools/smoke.py`, then `python3 tools/run_all.py <words>` for the related tests (`land_fill seafloor aura route cruise ao sonar nav main_display plot limits dock quote`), the full `python3 tools/run_all.py` before the end (about 26 minutes; do not edit game code while it runs). Run `python3 tools/update_sw.py` before each commit. Commit with the two trailer lines from the session instructions, push `mapping`, never open a PR. Update this file when something changes.
