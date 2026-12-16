# Changelog: Brace HD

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
