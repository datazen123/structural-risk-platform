# Changelog — Brace

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow SemVer.

## [Unreleased]

## [0.4.0] — 2026-12-17 (merge `3324537`)
Owner playtest P032: "the dispatch and the route planning must also show the
correct, ideal route ... pointing at what they should've done", and Spot gave
no chance to reach 100%. Design: `docs/design-ideal-debrief.md`.
### Added
- Route debrief after Evacuate: the ideal plan (`idealRoutes()` in
  `src/evac.js`, searched in the same flow sim; never worse than the player's,
  the brute-force optimum on small graphs) drawn as a glowing animated ghost
  over the player's routes; a pointing hand at the first corner where they
  part, labelled Turn here / Narrow = slow / Space full / Start here; one card
  per neighbourhood (You vs Ideal bars, everyone else on the ideal route) and
  an overview; the camera frames each. Try again redraws a neighbourhood with
  the hint (`ROUTE_TRY`, practice only); "✓ Ideal route!" when it matches.
- Dispatch debrief after Dispatch: You → Best bar; one arrow per misplaced
  group or truck, from its pin to a dashed slot at the right destination, with
  the hand on the focused one and the reason as icons (⏱ late, ⚡/💧 ✕, no
  bed, waited); You / ▶ Best flies the pins to the best plan; Try again
  reopens the dispatch with the misplaced ones pulsing (`REDO`; first score
  kept, attempts logged). `solve(sc, prefer)` returns the optimum nearest the
  player's plan, so only what must move is shown.
- Spot to 100%: when the timer ends or the player taps End round with targets
  left, a card with a progress ring offers +30 s, Keep looking (untimed
  practice), Show me (camera flies to each, hand + feature icon, the player
  taps to confirm) and End round. 100% celebration with the ring. Finds after
  the timer are weaker skill evidence (`EVIDENCE`), marked in the log (`mode`)
  and the COCO export (`assist`, `practice`). `showCam()`; a unit test checks
  every feature of 200 districts is tappable from it.
- Pure `src/debrief.js` (`routeDebrief`, `triageDebrief`, `divergence`),
  shared with HD; `deckVs`, `deckHand`, `deckRing` and their CSS in `deck.js`.
- Log version 3: `ROUTE_TRY` (15), `DEBRIEF` (16), `REDO` (17), `EXTEND` (18);
  versions 0–2 still decode; replay exact.
### Changed
- The evacuation and dispatch result sheets are replaced by the debriefs.
- End round with targets left asks first (the four options).
- The reveal `Deck` takes a renderer, so the route debrief reuses it.

## [0.3.0] — 2026-12-16 (merge `ca5aa12`)
Owner playtest P031: the post-quake paragraph modal covered the map and did
not show which buildings were at higher risk, or why.
### Added
- In-world quake reveal: short shake (none under reduced motion), buildings
  tinted by true pre-quake risk with heat rings, failed buildings as rubble
  under a red dashed silhouette with a ✕ pin, braced-and-held buildings with
  a shield, closed streets with the red ×. One-line header chip, no zeros.
- Reveal deck (`src/deck.js`, shared with HD): overview card (every building
  in its risk band and its outcome), one card per failed building (feature
  icons with ✓/?, stacked risk bar, ≤ 8 words), braced-and-held card. Cards
  move the camera and pulse each risk feature at its 3D position. Swipe,
  buttons, arrow keys, map taps; Before/After compare; Skip / Plan the routes.
- Pure `src/reveal.js` (`revealModel`, `cardLine`); `REVEAL` telemetry event
  (kind 14, log version 2; older logs decode); `views` in the summary.
- UX rule "Show, don't tell" (`docs/ux-principles.md`) with automated checks:
  25-word limit per overlay text block, 8 words per card, on-map marker per
  outcome via `__brace.markers()`.
- Screenshots for the reveal and panels in `test/shots.mjs` (390x844, 360x800).
### Changed
- Score: the selected building and the change event are stacked risk bars;
  "How it's scored" is a weight diagram with a worked example.
- Route: the instruction is an animated example path plus one short line.
- Triage: lost power/water, patient needs and destination supplies are icons;
  lost groups are chips. End-screen paragraphs shortened.
### Removed
- The post-quake paragraph sheet.

## [0.2.0] — 2026-12-16 (merge `dadf253`)
Owner playtest P030: v0.1.0's Spot felt like 5/5 difficulty.
### Added
- 15–20 s tutorial: one risk type (soft storey), 2–3 targets, a close low
  camera, coach line, 1.2 s "Like this" hint flash (a static ring under reduced
  motion), a check burst on success.
- Short adaptive rounds: at most one new type per round (two for a fast
  player), each with its own flash; learned types mixed in, weakest first;
  auto-hints after idle time or two wrong taps.
- Per-type Elo-style skill model, levels 1–5 with hysteresis, shown as pips,
  persisted in `localStorage`. Pure shared API in `src/adapt.js`:
  `nextRoundConfig`, `planRound`, `updateSkill`.
- Telemetry v1: `ROUND` (config + skill snapshot), `HINT`, `END_ROUND`;
  `hinted` flag on labels and COCO annotations.
- Settings → Training: level, Reset training, Skip to the block. Version in About.
- Design doc `docs/design-onboarding-dda.md`; synthetic-player tuning report in
  `scripts/test.sh`; unit and browser tests for tutorial, expert, novice,
  determinism, persistence, layout; `test/shots.mjs`.
### Changed
- Spot's 90 s all-types hunt is now the level-5 round.
- "Continue to the block" (from round 3) leads to Score, Route and Triage, which
  are otherwise unchanged; the camera pulls back to the district for scoring.

## [0.1.0] — 2026-12-16 (`b95eb6e`)
### Added
- Deterministic district generator in an importer-ready format; scoring, hazard,
  crowd-flow and triage cores; replayable event log.
- Phone-first PWA client (Canvas 2D, no WebGL) with City and Grove skins.
- Single-file artifact bundle, Pages build, CI size budget and tests.
