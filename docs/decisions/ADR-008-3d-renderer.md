# ADR-008: The Tier-0 3D client renders a Canvas 2D perspective point cloud

**Status:** accepted (Tier-0 only; Tier-2 undecided)
**Date:** 2026-12-16
**Session:** S17 (D1 evidence), S17b (implementation); recorded 2026-12-16 at the
owner's request (R-P027-12)

## Context

S17 asked for a 3D client that reuses the existing sim. Its brief reserved this
ADR number for the renderer decision (`sessions/S17-3d-client.md`). (S01's
handoff had earlier proposed "ADR-008 — revised device and network floor"; that
ADR was never written, and its substance remains open in `research/R2-devices.md`
§6. This ADR does not decide it.)

The constraints were C1 (Android-class floor, **no WebGL assumed**, 200 KB gz
payload) and ADR-007 (plain ES modules, no build step).

D1 (`research/D1-references.md`) reproduced the three references the owner
supplied. Two were the same technique — CSS 3D transforms on rigid planes —
which cannot express a volume: no depth buffer, no camera rotation, geometry
frozen at build time. Reference 3, the kirupa Canvas 2D perspective projection
[kirupa.com, https://www.kirupa.com/animations/animated_3d_starfield_effect.htm],
performs the actual perspective divide and needs no WebGL. D1's probe extended
it to a working void renderer at 3.64 KB gz, holding 120 fps at 6x CPU throttle
in desktop emulation.

S17b built `apps/game3d/` on that technique (`sessions/HANDOFF-S17b.md`): a voxel
point cloud (`cloud.js`) projected by yaw rotation and focal/depth, drawn with a
bucketed painter's algorithm in three surface classes (wall, floor, ceiling),
each with its own depth ramp. The sim, level generator, input and telemetry tap
are imported from `apps/game/src/` unmodified. Measured at S17b: 16.9 KB gz,
118–120 fps at about 830 points in mobile emulation.

## Decision

**The Tier-0 3D client renders with Canvas 2D perspective projection of a voxel
point cloud, D1 reference 3's technique class.** Specifically:

1. No WebGL on the Tier-0 path.
2. The renderer reads only `(p.x, p.y, p.z, yaw)` and level geometry from the
   sim. It never writes sim state and never changes the telemetry contract.
3. Renderer-specific constants (e.g. `ZSCALE`, world units per storey) live in
   the client, not in the schema.
4. The sim stays shared, imported from `apps/game/src/`, not forked.

## Consequences

- Same sim, same telemetry, same replay rule (R5, ADR-002) in both clients; a
  second renderer surfaced no schema leakage (S17b).
- Payload stays far inside C1: 18.6 KB gz single-file bundle, measured
  2026-12-16 by `scripts/test.sh`.
- **Legibility is the hard problem**, not speed. Rubble at distance reads as
  voxel noise; D3 (Noto morphology) is the intended fix and has not been done.
- **Not measured on real hardware.** All frame rates are desktop emulation.
  `[UNVERIFIED]` on floor-class Android and on iOS Safari.
- Raycast column rendering, hand-written WebGL1 and Three.js were **never
  evaluated** (D2 not run). This ADR is accepted on the elimination D1 performed
  and on a working build, not on a full bake-off. If D2 later shows a better
  Tier-0 technique, supersede this ADR; do not edit it.
- Tier-2 (capable devices, WebGL allowed) is out of scope here and undecided.

## Alternatives rejected

- **CSS 3D transforms (D1 references 1 and 2)** — cannot render a volume; also
  would introduce a Sass build step, against ADR-007.
- **WebGL (raw or Three.js) for Tier-0** — fails C1's no-WebGL floor; on Android
  WebGL is hardware-backed or fails outright (D1, citing the Chromium SwiftShader
  removal notice). Not evaluated for Tier-2.
- **Raycast columns** — not evaluated (D2). Not rejected on evidence; deferred.
