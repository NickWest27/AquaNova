# Asset prompts: what to make next

**How to use:** copy one whole grey box into the image generator. Attach `tablet/retro/assets/drydock_original.jpg` as the style reference unless the item says otherwise. Attach the result in the Assets chat with the file name shown.

## What matters most
| Order | What | Why |
|---|---|---|
| 1 | Title screen | It is the first thing every player sees. Today it is a green contour map with no ship and no sea. |
| 2 | Cut scene backgrounds (fly by, on station) | With these, the fly by needs no new drawing of the ship. |
| 3 | Harbour pictures | Nice to have. The game shows **no** picture at these docks yet; the integration session must add the screen first. |
| 4 | Places at sea | Optional. No screen uses them yet. |

Not listed: walk sheets and back views. Image generators handle them badly. The three crew pictures have their own second-pass boxes in `docs/CREW_SCENE_BRIEFS.md`.

## Keeping the Aqua Nova the same ship
- **Best: do not let the generator draw it.** `art_src/concept/aqua_nova_concept_original.png` is already on a transparent background. I can put it into any background in code. Generate backgrounds **without** a ship.
- **If it must draw the ship:** attach that picture AND `art_src/ship/aqua_nova_blueprint.jpg` (four views of the same hull). Attach `art_src/concept/aqua_nova_canyon_concept.jpg` for mood. Add: "Copy the hull shape exactly from the references. Do not add a sail or tower, extra fins, windows or propellers. Do not copy the labels on the blueprint."
- **Approve one picture, then edit it.** Ask for changes to that picture ("same ship, same angle, only the lights off"). A new request from nothing gives a new ship.
- **Movement from one picture (done in code, no generator):** glide along a path; grow or shrink to come closer or go away; tilt a few degrees; flip once when the files are made, so the nose points the other way; lights blink and pulse; searchlight beams sweep; bubbles and jet glow at the intakes and tail; drifting marine snow; water shimmer; background layers that move at different speeds.
- **What code cannot do:** turn the ship to show a side that is not in the picture. That needs a second approved picture. Use the blueprint views for it.

## 1. Title screen
File: `splash.png`. Attach the canyon concept, the ship picture and the blueprint.

```
A title screen picture: the submarine from the attached references cruises slowly past a deep canyon wall, seen from the front left, small enough that there is open dark water around it, placed in the lower half. Searchlights cutting through drifting marine snow, faint light from the surface far above. Copy the hull shape exactly from the references: rounded blunt nose, one wide wing on each side with a hydro-jet intake underneath, slim tail with small fins, no sail or tower. Do not copy any labels from the references. The top third and the middle are dark and quiet, for the title and a button.

Style: 90s sci-fi PC game art, painterly pixel art with visible chunky pixels and thin dark outlines. Rich dark navy and cobalt blues, teal highlights, warm orange and amber lamps, light from the upper left. Calm, believable near future, not a war film and not a monster film.

Wide 4:3 picture, about 1920 x 1440 pixels. No readable text anywhere: no letters, numbers, signs, flags, logos or watermark. No weapons firing. Original designs only.
```

## 2. Cut scene backgrounds (no ship)
These replace the background boxes in `docs/CUTSCENE_BRIEFS.md`. The AURA boxes there still apply.

File: `flyby_far.png`

```
A very wide panoramic background with no vehicle in it. Deep ocean, almost black at the top fading to dark navy, a far canyon wall disappearing into haze on the right, soft faint shafts of light from above, drifting marine snow. Nothing in the centre.

Style: 90s sci-fi PC game art, painterly pixel art with visible chunky pixels and thin dark outlines. Rich dark navy and cobalt blues, teal highlights, warm orange and amber lamps, light from the upper left. Calm, believable near future, not a war film and not a monster film.

Very wide 3:1 picture, at least 2400 x 800 pixels. No readable text anywhere: no letters, numbers, signs, flags, logos or watermark. No weapons firing. Original designs only.
```

File: `flyby_mid.png`

```
A foreground layer: dark canyon rock walls and shelves along the bottom, left and right edges, with a big open gap. The open gap and the whole top half are FLAT SOLID MAGENTA (#FF00FF). Dark navy rock with cyan edge light and a few small amber lamps far apart. No vehicle.

Style: 90s sci-fi PC game art, painterly pixel art with visible chunky pixels and thin dark outlines. Rich dark navy and cobalt blues, teal highlights, warm orange and amber lamps, light from the upper left. Calm, believable near future, not a war film and not a monster film.

Very wide 3:1 picture, the same size as the previous one. No readable text anywhere: no letters, numbers, signs, flags, logos or watermark. No weapons firing. Original designs only.
```

File: `station_plate.png`

```
A rocky sea floor at the edge of a deep canyon, dim, only a soft pool of light on the floor centre left. The broken ribs of an old wooden wreck barely visible on the right. Silt and marine snow. Empty dark water in the upper half. No vehicle.

Style: 90s sci-fi PC game art, painterly pixel art with visible chunky pixels and thin dark outlines. Rich dark navy and cobalt blues, teal highlights, warm orange and amber lamps, light from the upper left. Calm, believable near future, not a war film and not a monster film.

Wide 4:3 picture, about 1920 x 1440 pixels. No readable text anywhere: no letters, numbers, signs, flags, logos or watermark. No weapons firing. Original designs only.
```

File: `station_floor_lit.png`. Attach the approved `station_plate` picture.

```
The same picture, same framing and same rocks, but the right half is brightly lit as if by searchlights: the wreck ribs, rock detail, a small silt cloud, one small startled fish. Change nothing else. No vehicle.

Style: 90s sci-fi PC game art, painterly pixel art with visible chunky pixels and thin dark outlines. Rich dark navy and cobalt blues, teal highlights, warm orange and amber lamps, light from the upper left. Calm, believable near future, not a war film and not a monster film.

Wide 4:3 picture, about 1920 x 1440 pixels. No readable text anywhere: no letters, numbers, signs, flags, logos or watermark. No weapons firing. Original designs only.
```

## 3. Harbour pictures

### Northern port (Boston, New York)
File: `port_north.png`

```
A working North Atlantic harbour at dusk: a stone and timber quay, bollards and fenders, one dockside crane, brick warehouses with warm windows, grey-blue sky. Leave the water in the lower third open and empty: a submarine is added there later. Do not draw any submarine. No large figures in the foreground.

Style: 90s sci-fi PC game art, painterly pixel art with visible chunky pixels and thin dark outlines. Rich dark navy and cobalt blues, teal highlights, warm orange and amber lamps, light from the upper left. Calm, believable near future, not a war film and not a monster film.

Wide 4:3 picture, about 1920 x 1440 pixels. No readable text anywhere: no letters, numbers, signs, flags, logos or watermark. No weapons firing. Original designs only.
```

### Island port (Azores, Madeira, Bermuda)
File: `port_island.png`

```
A small volcanic island harbour in early evening: a black stone breakwater, whitewashed houses with terracotta roofs climbing a green hill, small fishing boats at one side, warm lamps along the quay. Leave the water in the lower third open and empty: a submarine is added there later. Do not draw any submarine. No large figures in the foreground.

Style: 90s sci-fi PC game art, painterly pixel art with visible chunky pixels and thin dark outlines. Rich dark navy and cobalt blues, teal highlights, warm orange and amber lamps, light from the upper left. Calm, believable near future, not a war film and not a monster film.

Wide 4:3 picture, about 1920 x 1440 pixels. No readable text anywhere: no letters, numbers, signs, flags, logos or watermark. No weapons firing. Original designs only.
```

### Naval base (Newport, Concord Station)
File: `naval_base.png`

```
A quiet naval pier at blue hour: a long grey concrete berth, floodlights on masts, low plain service buildings, a grey patrol ship far in the background. Leave the water in the lower third open and empty: a submarine is added there later. Do not draw any submarine. No large figures in the foreground.

Style: 90s sci-fi PC game art, painterly pixel art with visible chunky pixels and thin dark outlines. Rich dark navy and cobalt blues, teal highlights, warm orange and amber lamps, light from the upper left. Calm, believable near future, not a war film and not a monster film.

Wide 4:3 picture, about 1920 x 1440 pixels. No readable text anywhere: no letters, numbers, signs, flags, logos or watermark. No weapons firing. Original designs only.
```

### Meridian colony
File: `colony_dock.png`

```
The inside of an undersea colony docking hall: a large moon pool of dark water, a curved glass ceiling with blue ocean and fish beyond, gantries, hanging plants, warm lamps. A lived-in, home-made feel. Leave the water in the lower third open and empty: a submarine is added there later. Do not draw any submarine. No large figures in the foreground.

Style: 90s sci-fi PC game art, painterly pixel art with visible chunky pixels and thin dark outlines. Rich dark navy and cobalt blues, teal highlights, warm orange and amber lamps, light from the upper left. Calm, believable near future, not a war film and not a monster film.

Wide 4:3 picture, about 1920 x 1440 pixels. No readable text anywhere: no letters, numbers, signs, flags, logos or watermark. No weapons firing. Original designs only.
```

### Mining station (Deepcut and the other works)
File: `mine_dock.png`

```
The inside of a deep seabed mining station dock: a rough steel moon pool, ore hoppers and pipes, yellow work gantries, orange work lamps, silt stains, a small round window onto black water. Leave the water in the lower third open and empty: a submarine is added there later. Do not draw any submarine. No large figures in the foreground.

Style: 90s sci-fi PC game art, painterly pixel art with visible chunky pixels and thin dark outlines. Rich dark navy and cobalt blues, teal highlights, warm orange and amber lamps, light from the upper left. Calm, believable near future, not a war film and not a monster film.

Wide 4:3 picture, about 1920 x 1440 pixels. No readable text anywhere: no letters, numbers, signs, flags, logos or watermark. No weapons firing. Original designs only.
```

### Offshore platform (Sable Shelf)
File: `platform.png`

```
The foot of an offshore energy platform in a grey swell: huge steel legs, a boat landing with ladders and tyre fenders, yellow lamps high above, spray, overcast sky. Leave the water in the lower third open and empty: a submarine is added there later. Do not draw any submarine. No large figures in the foreground.

Style: 90s sci-fi PC game art, painterly pixel art with visible chunky pixels and thin dark outlines. Rich dark navy and cobalt blues, teal highlights, warm orange and amber lamps, light from the upper left. Calm, believable near future, not a war film and not a monster film.

Wide 4:3 picture, about 1920 x 1440 pixels. No readable text anywhere: no letters, numbers, signs, flags, logos or watermark. No weapons firing. Original designs only.
```

## 4. Places at sea (optional)

### Wreck site
File: `wreck.png`

```
A large old steel shipwreck lying on a dim sea floor, draped in growth, silt and fish, seen from some distance, quiet and respectful. No vehicle and no people.

Style: 90s sci-fi PC game art, painterly pixel art with visible chunky pixels and thin dark outlines. Rich dark navy and cobalt blues, teal highlights, warm orange and amber lamps, light from the upper left. Calm, believable near future, not a war film and not a monster film.

Wide 4:3 picture, about 1920 x 1440 pixels. No readable text anywhere: no letters, numbers, signs, flags, logos or watermark. No weapons firing. Original designs only.
```

### Vent field
File: `vents.png`

```
A hydrothermal vent field in total darkness: tall mineral chimneys giving off dark shimmering plumes, pale tube worms and crabs, faint orange glow only at the vent mouths. No vehicle and no people.

Style: 90s sci-fi PC game art, painterly pixel art with visible chunky pixels and thin dark outlines. Rich dark navy and cobalt blues, teal highlights, warm orange and amber lamps, light from the upper left. Calm, believable near future, not a war film and not a monster film.

Wide 4:3 picture, about 1920 x 1440 pixels. No readable text anywhere: no letters, numbers, signs, flags, logos or watermark. No weapons firing. Original designs only.
```

### Canyon sanctuary
File: `sanctuary.png`

```
A protected deep canyon wall full of cold-water corals, sponges and small fish, soft teal light, rich but calm colours. No vehicle and no people.

Style: 90s sci-fi PC game art, painterly pixel art with visible chunky pixels and thin dark outlines. Rich dark navy and cobalt blues, teal highlights, warm orange and amber lamps, light from the upper left. Calm, believable near future, not a war film and not a monster film.

Wide 4:3 picture, about 1920 x 1440 pixels. No readable text anywhere: no letters, numbers, signs, flags, logos or watermark. No weapons firing. Original designs only.
```
