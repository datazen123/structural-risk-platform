# Changelog: Brace HD

## [0.4.0] — 2026-12-17 (with brace-v0.5.0)
P033 in HD on the shared model and deck (`apps/brace/docs/design-reveal-clarity.md`).
### Added
- Everything in brace-v0.5.0's reveal, route and dispatch changes: NEW (untaught)
  features, honest lines, risk meter, ring + barrier marks with a one-time legend
  and "?" chip, pulsing braced/failed buildings and leader lines on the overview
  ("Show links", remembered), good-call badges with a chime and a 3D burst,
  named full space with your/ideal fills, Try again replay, actionable "Here".
- Before views rendered by three.js: `World.snapshot()` draws the district
  standing (no collapse, rubble or heat tint) from 2–3 cameras into the sheet's
  canvases and restores the live scene at once.
- The build string (`brace-hd 0.4.0 (sim 0.5.0)`, from package.json via Vite
  `define`) in Settings and in "Copy my last game". Earlier HD builds showed
  no version anywhere.

## [0.3.0] — 2026-12-17 (with brace-v0.4.0)
P032 (show the ideal route and dispatch, point at the fix; let Spot reach 100%) in HD, on the shared
sim and debrief model (`apps/brace/src/evac.js` `idealRoutes()`, `debrief.js`, `adapt.js` `showCam()`).
### Added
- Route debrief in 3D: the ideal route as a glowing, pulsing ribbon above the player's (steady under
  reduced motion) with flowing dashes and an arrowhead on the 2D layer; a pointing hand anchored at the
  first wrong corner (Turn here / Narrow = slow / Space full / Start here) and a 3D sparkle there; one
  card per neighbourhood (You vs Ideal, Try again with the ghost still shown, "✓ Ideal route!").
- Dispatch debrief: You → Best, one arrow per misplaced group or truck to a dashed slot, the hand on the
  focused one, reasons as icons, You / ▶ Best replay, Try again with pulsing hints (REDO).
- Spot to 100%: +30 s, Keep looking, Show me (camera flies to each target, 3D sparkle, hand + icon),
  End round, progress ring and 100% celebration; same events and skill weights as the MVP.
- Browser tests for all three, word limits, 44 px targets, MVP replay parity with the new events.
### Changed
- Route and triage panels brought in line with `apps/brace/docs/ux-principles.md`: an animated example
  drawing and one short line instead of the instruction paragraph; lost supplies, patient needs and
  destination supplies as icons; trucks show their supply icon.
- The evacuation and dispatch result sheets are replaced by the debriefs.

## [0.2.0] — 2026-12-16 (merge `4afcc52`, with brace-v0.3.0)
P031 (show which buildings were at risk, and why) and P030 (start easy, adapt) in HD.
### Added
- Quake reveal in 3D on the shared model and deck (`apps/brace/src/reveal.js`, `deck.js`): after the
  collapse plays, true-risk heat tint on every building, heat rings on the ground, dashed red
  silhouettes over the rubble with ✕ pins, shields on braced buildings that held, feature callouts
  anchored at their 3D positions, Before/After heat compare, REVEAL events, `__brace.markers()`.
- Adaptive Spot rounds through the `spotRoundConfig()` seam (`game.roundConfig()` + shared
  `adapt.js`): soft-storey tutorial with a "Like this" ring and a 3D sparkle, one new type per round,
  auto-hints, level pips, round result cards, Settings → Training (Reset, Skip to the block); the skill
  persists in `localStorage['brace.skill']`, shared with the MVP. The daily seed is never swapped for a
  tutorial seed.
### Changed
- Score panel and "How it's scored" use the shared stacked risk bar and weight diagram.
- The hint ring stays for at least 10 drawn frames as well as 1.2 s, so a slow first frame does not
  swallow it.
### Removed
- The 90 s all-types hunt as the default Spot (it is now the level-5 round) and the post-quake
  paragraph sheet.


## Unreleased → HD

### Added
- `apps/brace-hd/`: high-fidelity presentation tier of Brace on the unchanged MVP sim (ADR-011, proposed):
  three.js 0.187.0 + pmndrs postprocessing 6.39.6, City and Grove skins, all four stages, quake/flood
  sequence with collapse and debris, evacuee crowds, convoys, synthesised sound (off by default),
  daily seed, share card, copy labels JSON.
- Builds: PWA (`dist-brace-hd/`, 296.6 KB gz first load) and single-file artifact
  (`dist-brace-hd-single/index.html`, 300.9 KB gz, no network).
- `tools/assets/`: headless Blender kit generator with FEMA/GEM-tagged parts, gltf-transform meshopt
  compression, ASSETS.md provenance (all CC0-1.0, generated in-repo).
- `tools/worldlint/`: 12-rule world-coherence linter (release gate in `scripts/test.sh`), rendered-scene
  match, screenshot rubric pass with baseline diff; `docs/qa/world-coherence.md`, `docs/qa/rubric-log.json`.
- Tests: unit (composer, kit, a mutation test per lint rule, daily seed, replay) and browser
  (every stage by touch at 390x844 and 360x800, MVP replay parity, single file offline).
- `spotRoundConfig()` seam for the adaptive Spot round from `feature/brace-adaptive`.
