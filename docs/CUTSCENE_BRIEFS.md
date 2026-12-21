# Cut scenes: briefs for the image generator (owner, 2026-12-21)

Two cut scenes first, like the short automated cut scenes of a 90s retro PC game:
1. **FLY BY**: the Aqua Nova travelling from one place to another, shown from outside (played while the ship makes a long passage, or on leaving and arriving).
2. **ON STATION**: the Aqua Nova holding position, her lights scanning the dark, an AURA streaking past.

Written by the assets session. Nothing here is built into the game yet: the pictures come first, then I build the player.

## How a cut scene is made (read this first)
Image generators draw good stills and poor motion, and they do not hold the Retro palette. So the plan is **layers, animated by the game** (route A, recommended):
- You make a few **still layers** with the generator: a wide background picture, the ship, the AURA, the light beams.
- **The game moves them**: it pans the camera across the background, slides the ship along a path, sweeps the light beams and flies the AURA past, for about 6 to 10 seconds, with sound. Tap to skip.
- Because the game draws the motion, the Retro look is exact (64-colour palette, 320 x 240) and the HD look is smooth, from the same layers; the files are small.
Route B (a generator that makes short video clips): send me the clip (MP4 or a numbered frame folder) and I turn it into a frame strip at 320 x 240 for Retro and a smaller HD strip. It looks less consistent (frames wobble) and is heavier, so I prefer route A; tell me if your tool only does video.

**What to send me:** each layer as a PNG, in this chat, named as in the tables. **Where a layer needs see-through, ask the generator for a FLAT SOLID MAGENTA (#FF00FF) background**: I key the magenta out (same as for the bridge frame). Ships and AURAs on magenta; light beams on pure black (the game adds them as glow).

## Style paragraph (put this in front of every prompt)
> 90s sci-fi PC game cut-scene art, painterly pixel art with visible chunky pixels and a thin dark outline, deep-sea setting: dark navy and cobalt water, teal and cyan highlights, warm amber rim light and amber lamps, light from the upper left, marine snow drifting. The submarine is the **Aqua Nova**: a long, smooth, dark blue-grey hull with a rounded blunt nose, a wide wing on each side with a hydro-jet intake underneath, a slim tail with a small vertical fin and two small horizontal fins, panel lines and a few small amber and cyan lights. Calm, believable, a little lonely (the feeling of SeaQuest DSV, not a monster movie). No readable text anywhere: no letters, numbers, logos or watermark.

Reference pictures to attach: for the AURA, `art_src/concept/aura_reference_photo.jpg` (the boxy orange AURA); for the ship `art_src/concept/aqua_nova_concept_original.png` (the ship on transparency), `art_src/concept/aqua_nova_canyon_concept.jpg` (the ship in a canyon with lights), `tablet/retro/assets/drydock_original.jpg` (the painterly look of the current art).

## Cut scene 1: FLY BY
**What the player sees (about 8 seconds):** the camera looks across a deep canyon in the dark. The Aqua Nova enters small and far on the left, glides across the frame, passing nearer the camera as she goes, and leaves on the right. The background drifts slowly the other way (parallax), marine snow streams past, her tail jets leave a faint bubble trail. The same cut scene works for any "from one place to another" trip.
**Layers to make:**
| # | File name | What | Format |
|---|---|---|---|
| F1 | `flyby_far` | the far background: open dark water fading to a distant canyon wall | wide panorama 3:1 (as wide as the tool allows, at least 2400 x 800) |
| F2 | `flyby_mid` | the nearer canyon walls and rock shelves, on flat magenta where it is open water | same size as F1 |
| F3 | `flyby_ship` | the Aqua Nova, side view, nose to the RIGHT | about 1600 px long, on flat magenta |
| F4 | `flyby_ship_far` | the same ship in a three-quarter view nose to the right and slightly toward us (for the pass) | about 1600 px long, on flat magenta |
Prompts (each block is complete; add the style paragraph in front):
```
[style paragraph] A very wide panoramic background for a cut scene, 3:1, no ship in it. Deep ocean at depth, almost black at the top fading to dark navy, a far canyon wall disappearing into haze on the right, soft shafts of faint light from above, drifting marine snow. Calm and empty, nothing in the centre, nothing that looks like a figure or an object. No text.
```
```
[style paragraph] A wide panoramic foreground layer, 3:1: dark canyon rock walls and shelves along the bottom and left and right edges with a big open gap in the middle, everything in the open gap and the whole top half filled with FLAT SOLID MAGENTA (#FF00FF). Painted dark navy rock with cyan edge light, a few small amber lamps far apart. No ship. No text.
```
```
[style paragraph] The Aqua Nova submarine alone, in side view, nose pointing to the RIGHT, centred, the whole ship in frame, on a FLAT SOLID MAGENTA (#FF00FF) background with nothing else. Small amber and cyan lights on the hull, glowing hydro-jet intakes under the wings, faint cyan glow at the tail. 1600 px long. No text.
```
```
[style paragraph] The same Aqua Nova submarine in a three-quarter view from the front left: nose pointing toward the RIGHT and slightly toward the camera, wing intakes visible, centred, the whole ship in frame, on a FLAT SOLID MAGENTA (#FF00FF) background. No text.
```
**How the game plays it:** F1 pans slowly left (8 px per second), F2 pans faster (parallax); the ship slides left to right along a gentle curve and crossfades from F3 to F4 as she passes; code adds marine snow, tail bubbles, a soft engine hum (`shipHum`, `hullFlow`) and a last low "ping". Tap skips.

## Cut scene 2: ON STATION
**What the player sees (about 10 seconds):** the Aqua Nova hangs motionless over a dark sea floor at the edge of a canyon. Two searchlights on her nose sweep slowly left and right across the dark, picking out rock, a wreck's ribs, a startled fish. A small AURA slides through the foreground from right to left (fast, close to the camera, out of focus at first, trailing a thin line of bubbles) and disappears into the dark ahead.
**Layers to make:**
| # | File name | What | Format |
|---|---|---|---|
| S1 | `station_plate` | the sea floor and canyon edge, the Aqua Nova hovering centre left, lights OFF, a little of the floor lit by her hull lamps | 4:3 (1920 x 1440 if the tool allows) |
| S2 | `station_beams` | two light cones (searchlight beams) from the nose, pointing forward-left and forward-right, on pure black | 4:3, black background |
| S3 | `station_aura` | an AURA seen from the side, nose to the LEFT, on flat magenta | about 600 px long |
| S4 | `station_aura_blur` | the same AURA stretched into a motion streak, nose to the left | about 900 px long, on flat magenta |
| S5 | `station_floor_lit` | the same sea floor as S1 but brightly lit as if by the searchlights (rocks, a wreck's ribs, silt cloud) | 4:3, same framing as S1 |
Prompts:
```
[style paragraph] A cut-scene picture, 4:3: the Aqua Nova submarine hangs motionless in the dark water just above a rocky sea floor at the edge of a canyon, seen from the side and slightly from the front, she sits in the centre-left, nose toward the right. Her searchlights are OFF; only small amber and cyan hull lights and a faint glow from the hull lamps light the floor beneath her. Marine snow, deep navy and teal, rock outcrops, silt. Empty dark water on the right where the beams will sweep. No text.
```
```
[style paragraph] Two searchlight beams on a PURE BLACK background, 4:3: two soft cones of pale cyan-white light starting at one point on the left-centre (where a ship's nose would be) and fanning out to the RIGHT, one pointing slightly up and one slightly down, with floating particles caught in the light. Nothing else in the picture, pure black everywhere else. No text.
```
```
[style paragraph] A small autonomous underwater vehicle called an AURA, alone, side view, front pointing LEFT, centred, on a FLAT SOLID MAGENTA (#FF00FF) background: a compact boxy machine about 2.5 metres long, a rounded-box body in bright safety orange with a darker panel on top and a few small black vent squares, a black open frame at the front holding a camera and sensor cluster with two glowing cyan lenses, a big round ducted thruster on each side at the rear (a shrouded fan with a glowing cyan hub), a black skid frame underneath. Chunky pixels, thin dark outline. No text.
```
```
[style paragraph] The same boxy orange AURA vehicle (rounded orange body, black front frame with two cyan lenses, a round ducted thruster with a cyan hub on each side) shown as a fast motion streak, front pointing LEFT, a long soft blur trailing behind it from the thrusters with a thin line of bubbles, on a FLAT SOLID MAGENTA (#FF00FF) background. No text.
```
```
[style paragraph] A cut-scene picture, 4:3, the same sea floor as the previous picture (the Aqua Nova hovering centre-left, nose toward the right) but now brightly lit by two searchlights sweeping across the floor on the right: rocks, the curved ribs of an old wreck, a drifting silt cloud, one small startled fish, everything beyond the beams still black. No text.
```
**How the game plays it:** the camera drifts in very slowly (3% over the scene); S2 is added as glow (blend mode) and swings left and right with a soft ease; where the beams pass, S5 shows through (a mask follows the beam) so the floor is "revealed" by the light; the AURA crosses from right to left in about 1.2 seconds, first as the blurred streak (S4) then as the clean sprite (S3) as it slows, bubbles trailing; sound: `shipHum` low, `sonarPing` once when the beam hits the wreck, a quick `bubbles` as the AURA passes. Tap skips.

## What I need to know from the owner
1. **The AURA's look: settled** (the owner's picture of 2026-12-21, kept as `art_src/concept/aura_reference_photo.jpg`, a photo of the launch bay screen): a compact **boxy orange vehicle**, not a torpedo: rounded-box orange body, black open frame at the front with a camera and sensor cluster (cyan lenses), a round ducted thruster with a glowing cyan hub on each side at the rear, a black skid frame; it sits on a white cradle in the bay. The two AURA prompts above use it. Attach that picture as a reference for them.
2. **Route A (layers) or route B (video clips)?** I recommend A.
3. **Where the cut scenes play:** my suggestion is (1) on undocking and on arriving at a port, and during a long passage under time warp; (2) when the ship stops on a point of interest or a search, and when the Captain gives "hold position". The integration session decides the hooks.
4. **More cut scenes later?** Candidates: docking at the pier, diving and surfacing, launching an AURA from the bay, the Tern leaving. Say which, and I write them the same way.

## When the pictures arrive
Send each layer in this chat. I keep the originals in `art_src/cutscenes/`, key out the magenta, make the Retro versions (palette, 320 x 240 window), register them, and build the small cut scene player (layers, motion path, beam sweep, sound cues, tap to skip) with a test and screenshots. I will not wire it to game events until the integration session says where it plays.
