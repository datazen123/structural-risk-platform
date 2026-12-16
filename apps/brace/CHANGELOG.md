# Changelog — Brace

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow SemVer.

## [Unreleased]

## [0.2.0] — 2026-12-16 (merge `MERGE_SHA`)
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
