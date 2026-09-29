# S17b — 3D client — 2026-09-29 — status: playable prototype

**Built:** `apps/game3d/` — Canvas 2D perspective projection of a voxel point
cloud. No WebGL. Artifact:
https://claude.ai/code/artifact/8aa582b8-9e62-4942-95c2-0bb1cba82b6b

**The sim is untouched.** `git diff HEAD -- apps/game/` is empty: `sim.js`,
`level.js`, `tele.js`, `rng.js` and `input.js` are byte-identical and imported
across, not copied. The 3D client is `cloud.js` + `render3d.js` + a main loop
derived from the 2D one. ADR-001's sim/render split held under its first real
test.

**Measured**
| | 3D client | Budget (C1) |
|---|---|---|
| Payload | **16.9 KB gz** | 200 KB |
| Frame rate, desktop | 120 fps @ ~2,000 pts | 30 fps |
| Frame rate, mobile emulation | 118–120 fps @ ~830 pts | 30 fps |
| Cloud build | 22,098 points in ~50 ms | — |
| Logic tests | 15/15 pass | must not regress |
| `position:fixed` in any CSS rule | none | none |

**Two real bugs found by looking at it**

1. **Splats up to ~850 px.** `size = focal/depth` is correct projection, but at
   the near plane one voxel filled the screen. Fixed with a near plane outside
   the drone's hull (1.05 cells), a wider focal length (0.58·H), and a hard cap
   of 0.042·H on any single splat.
2. **No ground plane.** The cloud emitted faces from *solid* voxels, so storey
   0's floor — whose solid neighbour is out of bounds — was never generated and
   the drone flew over nothing. Rewritten to iterate *air* voxels and emit every
   face they share with something solid; out-of-bounds counts as solid. 2,505
   ground points now exist where there were zero.

**Design notes**
- Three surface classes (wall / floor / ceiling), each with its own seven-step
  depth ramp, distinct in hue as well as brightness. Depth legibility was the
  stated hard problem and this is the mechanism.
- Draw order is far-band-first, and within a band ceiling → wall → floor, so a
  lit floor edge survives overdraw.
- Visibility *is* the draw distance — no fog mask. The drone carries its light.
- All five S03 playtest lessons carried over: off-floor survivors are dashed and
  labelled, the floor button shows `NO GAP` rather than hiding, the objective
  banner always names the next action, an edge arrow points at a survivor the
  camera is not facing.

**Not done**
- Not tested on real hardware. Emulation has no browser chrome, and that class
  of bug cost this project three rounds — see HANDOFF-S03 playtest 5.
- No 3D-specific browser test file yet; verification this session was by
  synthetic touch in devtools (thrust 0.97, zero yaw cross-talk, drone moved
  4.71 cells from spawn), not yet codified into `test/`.
- Rubble reads as voxel noise rather than structure at distance. D3's Noto
  morphology work is what should fix that, not more renderer tuning.
- ADR-008 still unwritten: Tier-2 remains unevaluated, so there is no decision
  to record yet.

**Contract finding (ADR-009).** A second renderer emitting the same telemetry
surfaced no schema leakage: the camera needs only `(p.x, p.y, p.z, yaw)`, which
the sim already publishes. The one renderer-specific assumption found is
`ZSCALE` — metres per storey — which lives in the *client*, not the schema, and
should stay there.
