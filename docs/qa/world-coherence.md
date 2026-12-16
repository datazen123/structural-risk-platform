# World coherence: the Brace HD quality gate

Requirement R-P029-7 (owner, P029): "everything in the 3D world that we create ...
makes sense. ... if anything is incongruous or way too fantastical, ... that's
unacceptable." This page records how that is checked, and the latest results.
The decision to make it a release gate is ADR-011.

The loop has two layers, in this order (research
`research/R-brace-02-viral-ai3d-qa.md` §4: deterministic rules first; vision
review is a second opinion, because vision models are weak on clipping and
common-sense errors):

1. **Rules** (`tools/worldlint/`): deterministic checks on the scene manifest
   that `apps/brace-hd/src/world/compose.js` builds and the renderer instances.
   Any error fails `scripts/test.sh`.
2. **Screenshot rubric** (`tools/worldlint/shots.mjs`): fixed camera poses per
   stage, both skins, 390x844 at deviceScaleFactor 1, reviewed by eye against
   eight items; each shot is also diffed against a low-resolution
   last-known-good baseline in `apps/brace-hd/test/baseline/`.

## 1. Scene-graph rules

Run: `node tools/worldlint/cli.mjs` (24 seeds x 2 skins x 4 cases: before the
event, after the change event, after a quake with nothing braced, after a flood).

| # | Rule | What fails |
|---|---|---|
| 1 | `grounded` | A free-standing object more than 2 cm off its surface (ground, sidewalk, carriageway); a roof object not resting on a roof. A roof tank raised above the main roof (the sim puts it at full height beside an added storey) must stand on legs that reach a roof. Safe auto-fix: snap to the surface under the footprint, counted and reported. |
| 2 | `no_interpenetration` | Solids of different objects overlapping by more than 2 cm (grid broad phase; trees are trunk + canopy, lamps and poles are post + arm). Allowed: rubble, parts of one building, a pounding seam across the joint it marks. Also: overlapping ground decals of different colour less than 3 cm apart (z-fighting), unless a decal above covers them. |
| 3 | `scale` | Storey 2.7-4.2 m; door 1.9-2.4 m; window 0.9-2.2 m; person or villager 1.5-1.9 m; car 3.3-5.2 m (a kei van is 3.4 m); truck 5-8.5 m; tree 4-15 m; lamp, pole, bench, sheep, bird, tank and goal ranges in `apps/brace-hd/src/world/artbible.js`. |
| 4 | `structural` | An added storey overhanging its roof by more than 0.5 m or not sitting on it; a soft storey without a core, with fewer than 2 columns, columns that do not reach the floor above, or more than 7.5 m between columns; a tank anywhere but a roof; an AC unit not on a bracket; a wall part with no wall behind it; two roof objects (tank, added storey, sign, stair bulkhead) running into each other. |
| 5 | `label_truth` | A ground-truth risk feature with no part tagged with its id; a tagged part whose class differs; a feature point outside its depicted part (0.8 m reach); a part showing a risk class with no feature (a decoy the game cannot score); a feature not visible (in frustum, ray not blocked by any building) from at least one of the game's camera poses (the opening camera at 8 yaws, plus closer looks over each block). |
| 6 | `road_graph` | Before: district not connected. After: a key place cut off, a neighbourhood with no route to open space, a closed street with no debris or water drawn on it, debris on an open street, a failed building with no rubble. |
| 7 | `facility` | A hospital missing from the scene, or tagged with beds, accepts, needs, ICU, surgery or dialysis figures that differ from the triage data the game scores with; the shelter's tags differ; no supply depot. |
| 8 | `palette` | A colour in the scene, or in a kit part used, more than dE 10 (CIE76) from the skin's art bible. |
| 9 | `setting` | A part from the other skin's kit; a real-world class forbidden in this skin (no cars, poles, AC units or rooftop signs in the Grove; no honey pots, sheep or mushroom roofs in the City). The Grove's fantasy obeys rules 1-4 and 6-7 exactly as the City does. |
| 10 | `ethics` | A figure standing in the rubble of a failed building (figures near collapses are removed; there is no casualty depiction). |
| 11 | `perf_budget` | More than 150 draw calls, 300,000 triangles or 20,000 instances (estimated from the manifest; and, for the rendered scene, measured from three.js). |
| 12 | `licence` | A part used without a licence or source in `assets/kit.json`, or a kit file with no entry in `apps/brace-hd/ASSETS.md`. |
| + | `scene_match` | The three.js scene, exported from the running app (`window.__braceHD.scene()`), differs from the linted manifest: a different instance count per part, or any instance AABB more than 6 cm off. Checked in the browser test, so the linter judges the world the player actually sees. |

Every rule has a mutation test in `apps/brace-hd/test/unit.test.mjs`: the test
breaks a clean world on purpose (a floating tree, a car driven into a building,
a 6 m storey, a soft storey with its columns removed, a hidden feature, a decoy,
a feature walled in, a closed street with no debris, a hospital with the wrong
capability, an off-palette colour, a honey pot in the City, a pitch 4 mm above
its track, a blown triangle budget, an unlicensed part, a tank pushed into a
stair bulkhead) and requires the right rule to fire.

**Latest run (2026-12-16):** 192 scenes, 12 rules: **0 errors, 0 warnings, 0
auto-fixes**. Worst case 32 draw calls (estimate), 292,498 triangles. The
rendered scene at seed 12345 matched the manifest for every instanced part.

What the rules caught during this build, before a person saw it: rooftop tanks
floating 3.2 m above the roof next to an added storey (the sim places them at
full building height); Grove leaf and mushroom caps reaching over neighbouring
huts; trees growing into balconies; utility-pole cross-arms through shop
awnings; slab lips poking into attached neighbours; about 3,900 debris placements resting
12 cm in the air; and, after a new check was added, the school pitch z-fighting
its running track.

## 2. Screenshot rubric

Run: `node tools/worldlint/shots.mjs <outDir> [--update-baseline]` after
`npm run build` in `apps/brace-hd`. Poses: Spot (game camera), Spot close-up,
Score, Route, Evacuation in progress, rubble close-up, Triage, final card.

| # | Item | Question |
|---|---|---|
| 1 | Art-direction fit | Does it match the skin's art bible (palette, shapes, light)? |
| 2 | Readability | Is it clear what can be tapped and what cannot; are heat map, routes, closures and crowds legible at phone size? |
| 3 | Scale plausibility | Do buildings, doors, windows, people and cars look right against each other? |
| 4 | Grounding | Anything floating, sunk, clipping or flickering? |
| 5 | Clutter | Is the scene busy enough to feel alive and calm enough to read? |
| 6 | Lighting and colour | Is the light warm and coherent; are colours harmonious, not muddy or washed out? |
| 7 | Setting congruence | Does every object belong in this place and this skin; is the Grove's fantasy internally consistent? |
| 8 | Would a premium studio ship it | Honest overall verdict. |

Scores 1-5 (3 = acceptable prototype, 4 = good). Full notes per round:
`docs/qa/rubric-log.json`.

| Round | City (items 1-8) | Grove (items 1-8) | Worst items fixed next |
|---|---|---|---|
| 0 | 2 2 3 4 4 2 4 2 | 3 2 3 4 4 2 4 2 | double sRGB conversion (muddy colour); heat map and route ribbons invisible; overview washed out |
| 1 | 3 3 3 4 4 3 4 3 | 3 3 3 4 4 3 4 3 | crowd unreadable from overview; marker clipped; façades read as warehouses |
| 2 | 3 4 3 4 4 3 4 3 | 4 3 3 4 4 4 4 3 | evacuation camera off-centre; faint pilasters; small windows |
| 3 | 3 4 3 4 4 3 4 3 | 4 3 3 4 4 4 4 3 | tilt-shift too strong; empty roofs; flat light |
| 4 | 4 4 3 3 4 4 4 3 | 4 3 3 4 4 4 4 3 | pitch z-fights track; Grove heat map hidden under caps |
| 5 | **4 4 3 4 4 4 4 3** | **4 4 4 4 4 4 5 3** | final for this session |

Before (round 0) and after (round 5), City, Spot / close-up / Score / Route:

![Round 0](img/r0-city-a.jpg)
![Round 5, City](img/r5-city-a.jpg)
![Round 5, City, Evacuation / rubble / Triage / card](img/r5-city-b.jpg)
![Round 5, Grove](img/r5-grove-a.jpg)

**Items still below 4, and why.**

- *City scale plausibility (3).* The sim's district generator makes 25-45 m
  wide, 2-7 storey footprints on 100 m blocks. They read as slab blocks.
  ADR-010 and ADR-011 forbid the presentation from changing the sim, so the
  look cannot split them into finer buildings; pilasters, base courses, roof
  bulkheads and wider windows give them a human grain. The real fix is in the
  generator (or a real-data importer), coordinated with the adaptive-difficulty
  work on `feature/brace-adaptive`.
- *Would a premium studio ship it (3 in both skins).* The kit is built from
  primitives with flat colours: no textures, no character animation, no
  authored hero props. A studio would keep the pipeline and the gates and
  replace the assets: hand-authored or Rodin/Meshy hero props through the same
  tagging and lint pipeline (research §2c), then a person's art-director
  sign-off on a sampled gallery each week.

**Baseline diff.** 16 low-resolution baselines (130x281, 264 KB in all) live in
`apps/brace-hd/test/baseline/`. `shots.mjs` reports the mean absolute pixel
difference per shot and exits non-zero above 6 %, so an unintended visual
change is reviewed before `--update-baseline`. It is not yet in `scripts/test.sh`
(a full run takes several minutes under SwiftShader); run it before a release.

## Known limits of the gate

- Collision shapes are boxes (with a few compound shapes); a curved overhang
  that clears a box by less than its corner could pass.
- Visibility is a ray to the feature's point, against building boxes only
  (props and trees do not occlude).
- The vision review is one reviewer (an agent) by eye, not a VLM run twice
  with a minimum score, and not yet a human art director.
- Headless SwiftShader is not a phone GPU: shading and frame rate on real
  devices are unmeasured.
