# Brace: Before the Quake (working name)

The preventative counterpart to Rubble Run (P028). Rubble Run is reactive: find
people in rubble after the event. Brace is played *before* the event: spot the
visible building features that raise collapse risk, turn them into a screening
score, brace the worst buildings, then plan evacuation routes and move patients
and supplies once the simulated earthquake or flood arrives.

**Brace is a game. Its risk scores are not engineering assessments. Labels stay
on your device.** The district, its buildings, residents and patients are all
procedurally generated. No real place is modelled in this MVP.

The display name lives in one place, `src/config.js` (`NAME`, `TITLE`), because
"Brace" collides with the CDC's BRACE framework and an existing "Learn to Brace"
app. `index.html`'s `<title>` and `manifest.webmanifest` must match `TITLE`; a
unit test fails if they drift. The folder stays `apps/brace`.

## Run it

```sh
npx http-server apps -p 8080      # then open http://localhost:8080/brace/
node --test apps/brace/test/logic.test.mjs
node --test apps/brace/test/browser.test.mjs     # needs playwright + chromium
python3 scripts/bundle-brace.py                  # -> dist-brace-single/index.html
./scripts/build-pages-brace.sh                   # -> dist-brace/
```

`?seed=N` pins the first district (tests, shared challenges).

Measured 2026-12-17 at v0.4.0 (`3324537`): single-file bundle 79.5 KB gz; deployed
first visit (the service-worker shell, icons included) 108.5 KB gz. C1 budget is
200 KB. (v0.3.0: 64.2 and 92.6 KB gz; v0.2.0: 52.4 and 79.3; v0.1.0: 42.0 and 67.1.)

## Design

Four short stages, all touch-first, each about a minute or two.

| Stage | Player does | Game does |
|---|---|---|
| 1 Spot (short rounds) | A 15–20 s tutorial with one risk type and a flashed example, then rounds of about 20–40 s that each add at most one new type. Picks a type, taps it on the 3D block. Drag to pan; pinch/twist or the buttons to zoom/rotate. | Plans each round from a per-type skill estimate (levels 1–5, persisted). Hints after idle time or wrong taps. Resolves each tap against ground truth. Every tap is a label. Level 5 is the v0.1 full hunt. |
| 2 Score | Acknowledges a change (new imagery: a rooftop tank appeared), inspects buildings, braces up to 3. | Re-scores the changed building (S16, "continuous integration for buildings"). Heat map by block average; neighbourhood averages; "detailed evaluation suggested" flag at 60+. |
| 3 Route | Taps street corners from each neighbourhood's meeting point to an open space. | Deterministic hazard: buildings fail by their *true* score (found or not), bracing cuts that by 60%; debris closes the streets they face. A crowd-flow sim runs 10 minutes, then shows the ideal plan and points at the first wrong corner (v0.4.0). |
| 4 Triage ("herd the flock") | Drags or taps patient groups and supply trucks to two hospitals and a shelter. | Capacity, road closures, deadlines (ICU 15 min, surgery 25, dialysis 40), ICU needs power and dialysis needs water where the destination lacks them. Score is shown against the exact optimum, with an arrow for every group that should have gone elsewhere (v0.4.0). |

Why these numbers: scores rank features roughly as FEMA P-154 rapid visual
screening does (soft storey worst; vertical irregularity and pounding next;
parapets a falling hazard). Heavy rooftop mass is not a P-154 item and its
evidence is weaker, so it weighs least (6). Everything else is a game number and
is labelled as such on screen. A screening can only suggest a closer look; the
game never says a building is safe.

### Show the ideal; Spot to 100% (v0.4.0)

Design: [`docs/design-ideal-debrief.md`](docs/design-ideal-debrief.md) (P032).

- **Route debrief.** After Evacuate, the ideal plan (`idealRoutes()`, searched
  in the same flow sim, never worse than yours) glows over your routes as an
  animated ghost, and a hand points at the first corner where yours went
  another way: Turn here, Narrow = slow, Space full, or Start here. One card
  per neighbourhood with You vs Ideal bars; Try again redraws it with the hint
  (practice; the result stands).
- **Dispatch debrief.** After Dispatch, You → Best; one arrow per misplaced
  group or truck to a dashed slot where it should have gone, the reason as
  icons; ▶ Best flies the pins to the best plan; Try again pulses the hints.
- **Spot to 100%.** When time runs out (or you stop) with risks unfound:
  +30 s, Keep looking (no clock), Show me (the camera flies to each, you tap
  it) or End round. Help counts as weaker evidence in the skill model.

### The quake reveal and "show, don't tell" (v0.3.0)

Design: [`docs/design-quake-reveal.md`](docs/design-quake-reveal.md). Standing
UX rule with measurable limits: [`docs/ux-principles.md`](docs/ux-principles.md).

- After the quake the map stays visible. Buildings are tinted by their true
  pre-quake risk with heat rings; failed ones are rubble under a red dashed
  silhouette and a ✕ pin; braced ones that held get a shield. Header chip:
  `✕ 2 failed · ⛨ 3 held` (no zeros).
- A bottom card deck: an overview (every building in its risk band, and what
  happened to it), one card per failed building (its risk features as the
  Spot icons with ✓ spotted / ? missed, a stacked risk bar, one ≤ 8-word
  line), then the braced buildings that held. Each card flies the camera to
  the building and pulses its features at their 3D positions. Swipe, ‹ ›,
  arrow keys, or tap a building on the map. Before/After compares the map
  you knew with the true risk. Skip, or "Plan the routes →" once all are seen.
- Score, Route and Triage explanations became bars, a weight diagram, an
  animated example path and supply icons.
- Browser tests fail any overlay text block over 25 words (About and
  `.honest` excepted) and check that every failed building, held brace and
  closed street has an on-map marker (`__brace.markers()`).

### Onboarding and adaptive difficulty (v0.2.0)

Full design, maths, tuning table and sources: [`docs/design-onboarding-dda.md`](docs/design-onboarding-dda.md).

- **Tutorial:** soft storey only, 2–3 targets, a close low camera, a 1.2 s "Like
  this" flash (a static ring under reduced motion), coach line, 45 s timer. It
  ends on the last find.
- **Teaching order:** soft storey → parapet/sign → roof mass → added storey →
  pounding. One new type per round; two for a fast player; none, with more
  hints, for a struggling one.
- **API:** `nextRoundConfig(skill, seed)`, `planRound(d, cfg, found, seed)` and
  `updateSkill(skill, roundReport)` in `src/adapt.js`. They are pure and
  integer-only, and shared with the HD client.
- **Persistence:** the skill is kept in `localStorage['brace.skill']`. Settings →
  Training shows the level and has Reset training and Skip to the block.
- **Tuning report:** `node apps/brace/test/players.mjs`.
- **Screenshots:** `node apps/brace/test/shots.mjs <dir>` captures tutorial,
  success, round 2 and level-4 shots at 390×844.

## Code map

| File | Pure? | Holds |
|---|---|---|
| `src/config.js` | yes | Product name, label schema (GEM-style class names, P-154 flag) |
| `src/district.js` | yes | Generator, district format, graph helpers |
| `src/risk.js` | yes | Weights, scores, aggregates, change event, hazard outcome |
| `src/evac.js` | yes | Route validation, integer crowd-flow sim, drawable-route candidates, `idealRoutes()` |
| `src/triage.js` | yes | Scenario, placement rules, evaluation, exact solver |
| `src/cam.js` | yes | Orbit camera, projection, quantisation, tap resolution |
| `src/tele.js` | yes | Binary event log, base64, COCO-style export |
| `src/adapt.js` | yes | Skill model, round configs, round planner, tutorial seed, camera framing |
| `src/game.js` | yes | The state machine; `apply(event)` and `replay(bytes)` |
| `src/reveal.js` | yes | Quake reveal model from sim outputs: overview bands, failed and held cards, card lines |
| `src/debrief.js` | yes | Route debrief (ideal vs player, divergence corner and cue) and dispatch debrief (misplaced tokens, why) |
| `src/deck.js` | DOM | Reveal deck, stacked risk bar, weight diagram, supply icons (shared with HD; injects its CSS) |
| `src/skins.js` | yes | City and Grove skins |
| `src/view.js` | DOM | Canvas 2D renderer |
| `src/main.js` | DOM | Input, UI, loop |

The sim never calls `Math.random`, never reads the clock, and never reads the
skin. Seeded randomness is `apps/game/src/rng.js` (shared with Rubble Run).

## District format (`brace.district.v0`)

Plain JSON, metres, x east, y north, z up. Small integer ids so telemetry stays
compact. A later importer (PLATEAU CityGML LOD1/2, OSM `building=*` +
`building:levels`, imagery labels) fills the same shape.

```js
{
  format: 'brace.district.v0', seed, name, cols, rows, P,   // P = block pitch (m)
  nodes:     [{ id, x, y, elev }],                 // street intersections; elev drives floods
  edges:     [{ id, a, b, w, cap, len }],          // streets: width (m), walking capacity (people/s, game number)
  blocks:    [{ id, bi, bj, x0, y0, x1, y1, kind }],   // kind: built | hospital | park | school
  buildings: [{ id, blk, x0, y0, x1, y1,          // footprint (axis-aligned box in MVP; polygon later)
                storeys, added,                    // base storeys; informal added storey (bool)
                soft, gf,                          // open ground floor; ground-floor height (m)
                tank, parapet,                     // rooftop mass; heavy parapet/signage
                use, front, fronts,                // res|mixed|hospital; facing side; street edge ids it faces
                adj, attached, h, hBase }],        // neighbours; touching neighbours (pounding); heights
  features:  [{ id, bid, cls, x, y, z }],          // GROUND TRUTH for the spot stage (synthetic)
  spaces:    [{ id, kind, x0, y0, x1, y1, cap, entry }],   // open spaces / evacuation sites
  hospitals: [{ id, name, node, offmap, beds, accepts, needs, icu?, surgery?, dialysis? }],
  depot:     { name, node, offmap },
  hoods:     [{ id, name, node, pop, blocks }],    // neighbourhood clusters and their meeting point
  extent:    { x0, y0, x1, y1 }
}
```

Feature classes (telemetry `cls`, export `category_id = cls + 1`):

| cls | key | GEM-style code | P-154 item | weight |
|---|---|---|---|---|
| 0 | `roof_mass` | `~ROOF:heavy_equipment` | no | 6 |
| 1 | `vertical_irregularity.added_storey` | `IRVP:CHV` | yes | 18 |
| 2 | `vertical_irregularity.soft_storey` | `IRVP:SOS` | yes | 25 |
| 3 | `falling_hazard.parapet_signage` | `~NSTR:parapet` | yes | 8 |
| 4 | `pounding.adjacent_height_difference` | `BP1\|BP2+height_diff` | yes | 14 |

`~` marks our nearest analogue, not an official GEM value. Short columns,
unreinforced masonry and plan irregularity (also P-154 items) are not modelled
yet.

## Skin interface

A skin is a plain object; nothing in the game reads it. Rubble Run could adopt
the same shape.

```js
{
  id, name,                      // stable id (stored in localStorage and the log header), display name
  font,                          // CSS font-family stack, system fonts only (no fetch)
  ui:    { '--bg', '--panel', '--panel2', '--ink', '--ink2', '--ink3', '--line', '--accent',
           '--accent-ink', '--good', '--bad', '--warn', '--chip', '--radius' },   // applied to :root
  world: { sky, ground, street, streetWide, kerb, block, park, school, tree, water, blocked,
           void, col, added, tank, sign, hospital, cross, rubble, braced, edge, heat: [lo, mid, hi],
           glow, node, label },  // canvas colours; glow: risk features glow before they are found
  wall(building) -> colour,      // facade colour
  roof(building) -> null | { color, dots },   // optional cap roof (tree canopy, mushroom)
  words: { tagline, feature[5], featureHint[5], building, residents, hazard{quake,flood}, hoods[3],
           space{park,school}, patient{icu,surgery,dialysis,general}, truck{water,food,power},
           dest[3], origin, brace, braced, stage[4] }
}
```

**City**: muted concrete palette, system UI font, realistic nouns.
**Grove**: meadow palette, rounded font stack; buildings become tree-houses with
leafy caps and mushroom huts; features are honey pots, wobbly lofts, stilt
floors, heavy banners and bumping huts, and glow until found; patients become
lambs, rams, ewes and a woolly flock; hospitals become healers. Same district,
same events, same score. Unit tests check every skin defines the same keys.

## Telemetry (on device only)

The Rubble Run Tap idea applied to labels: integer events, quantised first,
resolved from the quantised values, so the log replays to the identical result.

```
header  'B' 'R' ver(1) flags(bit0 flood) seed:u32le skin:u8        9 bytes
event   kind:u8 t:u16le(deciseconds) payload:u8*
  1 LABEL     cls su sv  yaw pitch dist tx ty aspect     tap (u,v in 0..255) + camera (6 bytes)
  2 END_SPOT  3 ACK  5 QUAKE  8 EVAC  10 DISPATCH         (no payload)
  4 BRACE     bid                                          toggle
  6 ROUTE     hood space n node*n
  7 CLEAR     hood
  9 ASSIGN    token dest+1                                 0 = back to the yard
 11 ROUND     cfg(11) skill(15)                            round config + skill snapshot it came from
 12 HINT      fid why                                      0 flash for a new type, 1 idle, 2 wrong taps
 13 END_ROUND why                                          1 timeout, 2 player
 14 REVEAL    bid                                          quake-reveal card viewed (254 overview, 255 held); no state change
 15 ROUTE_TRY hood space n node*n                          practice redraw after the route debrief; never changes the result
 16 DEBRIEF   what idx                                     debrief card viewed (0/1 route, 2/3 dispatch, 4 best replay)
 17 REDO                                                   re-open the dispatch with hints (first score kept)
 18 EXTEND    mode                                         Spot round past its timer: 1 +30 s, 2 practice, 3 show me
```

Labels and COCO annotations carry `hinted: true` when the game showed that
feature first; weight those lower as training signal. v0 logs still decode.

Log version 2 (v0.3.0) adds REVEAL; version 3 (v0.4.0) adds ROUTE_TRY,
DEBRIEF, REDO and EXTEND, and labels found after the timer carry `mode`
(COCO: `assist`, `practice`). Versions 0–2 still decode.
A full session is about 200–400 bytes (C1 allows 8 KB). `replay(bytes)`
rebuilds the game; a unit test replays 24 whole sessions bit-exactly. The
skin is recorded in the header as metadata only.

**Export.** Settings → Export labels gives a COCO-style JSON: each distinct
quantised camera is an `image` (described by pose; no pixels), each tap an
`annotation` with a point, a projected `bbox` when it hit a feature, the true
category, the building id and world position, plus the district's ground truth.
`info.synthetic = true`. These are **synthetic demo labels** for a generated
district. Brace is designed so labels like these could one day help train
models that screen buildings, with consent; it does not do so today, and
nothing is uploaded. Last session and labels are kept in `localStorage`
(`brace.last`, `brace.labels`), wrapped in try/catch for sandboxed iframes.

## Known gaps

- No real coordinates. The format is importer-ready; no importer exists.
- Footprints are boxes; occlusion is ignored when resolving taps.
- Flood mode is a cheap variant: low streets close, unbraced soft-storey
  buildings on them fail. No water depth or timing.
- Cross-engine determinism: the event log and flow sim are integer; tap
  resolution uses `Math.sin/cos/exp`, so a label near a hit-radius edge could
  in principle resolve differently on another engine. Unmeasured.
- Not measured on real phones. Desktop Chromium emulation only.
- Adaptive thresholds and the first-timer timing model are tuned on synthetic
  players only, not real first-time players.
- Telemetry is a draft; it is not part of `telemetry.v1` (S02) and would need
  an ADR to join it (C3).
