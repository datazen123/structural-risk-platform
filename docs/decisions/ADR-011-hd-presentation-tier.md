# ADR-011: An HD presentation tier on the shared deterministic sim, with world coherence as a release gate

**Status:** proposed
**Date:** 2026-12-16
**Session:** S19 (Brace HD); requirements R-P029-3, -4, -5, -7, -8

## Context

The owner (P029) finds the Brace MVP (Canvas 2D, 42 KB) "a little too 8-bit"
and asks for a second, much better-looking version to compare: a larger
download is acceptable, an App Store release is possible, and the target is a
"Nintendo Switch 2"-class stylised look. The same prompt adds a hard
requirement: a quality checker so that nothing in the 3D world is incongruous
or too fantastical, as part of the self-improving loop.

Constraints in force: C1 (Tier-0 is 200 KB gz, no WebGL) and ADR-007 (no build
step) govern **Tier-0**; ADR-008 left Tier-2 open; ADR-010 says skins are data
the sim never reads. Research (`research/R-brace-02-viral-ai3d-qa.md` §2-4)
recommends three.js + Vite + pmndrs postprocessing + gltf-transform, a headless
bpy pipeline with risk features as tagged parts, and deterministic scene-graph
rules before any vision review.

## Decision

1. **A separate HD tier, not a fork.** `apps/brace-hd/` imports the MVP sim
   (`apps/brace/src`: district, scoring, hazard, flow, triage, telemetry,
   replay) unchanged. Only presentation differs. A session recorded by either
   client replays to the identical result in the other; the browser test
   enforces it. HD never edits the sim; where it needs something from the sim
   (e.g. the adaptive Spot round), it asks through one seam
   (`spotRoundConfig()` in `apps/brace-hd/src/main.js`).
2. **Tier-0 constraints do not apply to HD; its own budgets do.** HD uses WebGL
   (WebGPU later, behind a flag), three.js (pinned 0.187.0) and pmndrs
   postprocessing (pinned 6.39.6), and a Vite build step: ADR-007 still governs
   Tier-0 and is not superseded. HD budgets: first load <= 3 MB gz (measured
   297 KB), <= 150 draw calls, <= 300k triangles, 60 fps target on mid-range
   phones with adaptive resolution. Both builds ship: a PWA with a service
   worker, and a single HTML file with everything inlined and no network
   access, for sandboxed artifacts.
3. **The world is data first.** A pure composer turns the district into a scene
   manifest; the renderer instances that manifest and nothing else. Every risk
   feature is drawn by a kit part tagged with the feature's id and its
   FEMA P-154 / GEM class, and the kit carries those tags in its glTF extras.
4. **World coherence is a release gate.** `tools/worldlint` runs 12
   deterministic rules (grounding, interpenetration, scale, structure, label
   truth and visibility, road graph, facility tags, palette, setting, ethics,
   performance, licence) over many seeds and both skins, plus a check that the
   rendered three.js scene equals the linted manifest. Any error fails
   `scripts/test.sh`. Every rule has a mutation test. A screenshot rubric
   (8 items, fixed poses, last-known-good diff) follows the rules; scores and
   reasons are logged in `docs/qa/`. A fantasy skin obeys the same physical
   rules as the realistic one.
5. **Assets are generated, tagged and licensed in-repo.** Headless Blender
   (`bpy`) scripts build the kits from primitives; gltf-transform compresses
   them (meshopt). Third-party or AI-generated assets may join only through the
   same tagging, provenance (`ASSETS.md`) and lint path.

## Consequences

- Two looks, one game: a comparison the owner can play, and one corpus of
  labels whichever client recorded it (the skin byte in the log header still
  records which one was shown, ADR-010).
- HD needs `npm ci` and a build; Tier-0 does not. CI runs HD's browser tests
  only where Node modules and Playwright are installed.
- The gate catches classes of error a person would call "incongruous" (floating
  tanks, roofs through neighbours, decoy features, z-fighting) but not taste;
  the rubric and, later, a human art director cover taste.
- Presentation cannot fix what the sim generates (e.g. 25-45 m slab
  footprints); such fixes need a sim change and their own review.

## Alternatives rejected

- **Upgrade the MVP in place.** Breaks C1/ADR-007 for the Tier-0 audience.
- **Babylon.js, Godot, Unity Web.** Heavier downloads or weaker mobile-web
  paths (research §3); three.js keeps everything headless-testable.
- **WebGPU by default.** Not yet faster for many-mesh scenes on phones, and the
  postprocessing chain is WebGL-only.
- **Vision-model review as the first line.** Benchmarks show frontier models
  miss clipping and common-sense errors; rules first, VLM second.
- **Downloaded CC0 kits now.** Fine in principle, but the procedural kit gives
  per-part risk tags and zero licence risk; kits can join later through the gate.
