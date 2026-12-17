# Brace HD: Before the Quake (high-fidelity prototype)

The second version the owner asked for in P029: the same game as
`apps/brace/` (the 42 KB Canvas 2D MVP), drawn in a stylised 3D "premium
handheld" look. **Same seed, same events, same score**: HD imports the MVP's sim
unchanged and only the presentation differs (ADR-010, ADR-011). The display name
comes from `apps/brace/src/config.js` (`NAME`, `TITLE`).

**Brace is a game. Its risk scores are screening prompts, not engineering
assessments. Labels stay on your device.**

## Run and build

```sh
cd apps/brace-hd && npm ci
npm run dev                      # http://localhost:5173/?seed=12345[&skin=grove][&q=low|high]
npm run build                    # -> dist-brace-hd/          PWA + service worker
npm run build:single             # -> dist-brace-hd-single/index.html  one file, no network (artifact)
npm run assets                   # rebuild the kit: bpy -> gltf-transform -> ASSETS.md
node --test test/unit.test.mjs
node --test test/browser.test.mjs          # after both builds; needs playwright
node ../../tools/worldlint/cli.mjs         # world-coherence gate (also in scripts/test.sh)
node ../../tools/worldlint/shots.mjs DIR   # screenshot rubric poses + baseline diff
```

Measured 2026-12-16 at HD 0.2.0 (`4afcc52`): PWA first load **310.1 KB gz**, single file 1,173.9 KB raw, 314.5 KB gz. Before (HD preview): PWA first load **296.6 KB gz** (8 files: HTML, JS, two
kits, manifest, icons, sw; budget 3 MB). Single file **1,134 KB raw, 300.9 KB
gz**. Headless Chromium with SwiftShader (no GPU) at 390x844: ~10 fps, which says
nothing about phones (unmeasured). worldlint: 192 scenes, 0 errors, <= 32
estimated draw calls, <= 292,498 triangles.

## What is in it

| Stage | What HD adds over the MVP |
|---|---|
| 1 Spot | 3D district built from a Blender kit (storey bays, shopfronts, open ground floors on columns, informal added storeys in a different material, rooftop tanks on legs where needed, parapets, signs, balconies, pilasters, stair bulkheads), people walking, cars driving on the left, birds, swaying trees. Tap bursts, synthesised sounds (off by default). |
| 2 Score | Heat-map tint on every building (and Grove roof caps); the change event draws the new roof tank in the world; brace sparkle. |
| 3 Route | Camera pulls back; shake; failed buildings pancake under a rubble mound; closed streets get debris piles (or flood water); glowing route ribbons; evacuees as figures and dots, coloured by neighbourhood. After Evacuate (0.3.0): the ideal route as a pulsing ghost ribbon, a hand at the first wrong corner, Try again. |
| 4 Triage | Dusk light with windows and lamps lit; ambulances and supply trucks drive the open roads to each destination on Dispatch. After Dispatch (0.3.0): an arrow per misplaced group to where it should have gone, ▶ Best replay, Try again. |
| End | Share card (canvas image of your district + stats), spoiler-free result text, "Daily #N" seed from the date (the Wordle loop), copy link with seed, copy labels JSON (downloads do not work in sandboxed artifacts). |

**Skins.** City (temperate Japanese mid-rise: utility poles, kei vans, zebra
crossings) and Grove (tree-house village: leaf and mushroom roofs, honey pots,
banners, stilts, carts, villagers, sheep). The Grove is fantasy that obeys the
same rules: honey pots sit on decks on roofs, caps stay inside their own
footprint, carts have wheels on the ground, nobody floats.

**Look.** three.js 0.187.0 WebGL, pmndrs postprocessing 6.39.6: MSAA, soft
shadows from one sun, sky gradient, per-stage time of day, mipmap bloom, AgX
tone map, saturation/contrast grade, vignette, tilt-shift diorama blur that
relaxes on map-like views, adaptive pixel ratio (0.75-2). `?q=low` drops the
post chain.

## Code map

| File | Holds |
|---|---|
| `src/world/compose.js` | Pure: district (+ outcome, + change) -> scene manifest. No three.js. |
| `src/world/artbible.js` | Palettes, scale ranges, forbidden classes per skin, budgets. |
| `src/render/world.js` | three.js renderer: merged boxes, instanced kit parts, building-state texture (collapse, heat), effects, post chain, scene export for the linter. |
| `src/render/kit.js` | Loads a kit .glb (meshopt) into one geometry per part. |
| `src/main.js` | UI, input, stage flow (from the MVP), 2D overlay, test hooks, **`spotRoundConfig()` seam** (wired to `game.roundConfig()` and the shared `adapt.js` since HD 0.2.0), quake reveal (shared `reveal.js` + `deck.js`). |
| `src/audio.js`, `src/share.js` | WebAudio synth; daily seed and share card. |
| `../../tools/assets/` | bpy kit generator, gltf-transform compression, ASSETS.md writer. |
| `../../tools/worldlint/` | 12-rule linter, CLI, screenshot rubric pass. |

## How it meets the project's requirements (self-rating, 2026-12-16)

"Pacific Guardian" is still not defined in this repository (R-P026-3,
R-P029-9), so this rates the prototype against the constraints and
requirements that are written down. 1 = not met, 5 = fully met.

| Requirement | Rating | Evidence |
|---|---|---|
| P028/P029 preventative game: spot risks, score, routes, triage | 5 | All four stages playable by touch in both skins (browser test). |
| R-P029-4 a better-looking second version to compare | 4 | Screenshots in `docs/qa/world-coherence.md`; rubric 4/4/3/4/4/4/4/3 (City). Not Switch-2 level yet: primitive kit, no textures or character animation. |
| R-P029-3 responsive, bigger build allowed, App Store path | 3 | 297 KB gz, adaptive resolution, PWA + single file. No Capacitor wrapper or store build yet; phone frame rates unmeasured. |
| R-P029-5/-6 Blender and current AI 3D tooling | 4 | Headless bpy 5.3.1 kit with tagged parts; research on Blender MCP, Rodin/Meshy/TRELLIS. No AI-generated assets used (licence review first). |
| R-P029-7 world-coherence checker in the loop | 4 | 12 rules + scene match + mutation tests + 5 rubric rounds, gate in `scripts/test.sh`. Taste still needs a human art director. |
| C3 one telemetry contract / replay | 5 | HD logs replay bit-exactly through the MVP sim (browser test). |
| C4 minors' data / privacy | 4 | No network, no PII, labels on device, share text has no location. Consent flow for any upload not built (nothing uploads). |
| C2 offline-first | 4 | Service worker precaches the exact build; single file needs no network. Offline reload of the PWA not yet browser-tested. |
| C1 reach (Tier-0) | n/a | HD is not Tier-0; the 42 KB MVP still is. |

**A game for good.** It trains the eye for the building features that
screening checklists such as FEMA P-154 look for (soft storeys, added storeys,
pounding, heavy parapets), shows what bracing changes, and teaches that routes
and hospital capacity matter after a quake. Every tap is a synthetic label of
the kind that could one day help screening models, with consent. Honesty copy
is not skinnable. No casualties are drawn. It never says a building is safe.

## Known gaps

- WebGPU is not implemented; the renderer is WebGL only (ADR-011 keeps the door open).
- Not measured on real phones (iOS Safari, Android WebView); the fps figure is SwiftShader.
- City footprints come from the sim's generator: 25-45 m slab buildings; finer grain needs a sim change.
- Kit is primitives with flat colours; no textures, no rigged characters, no authored hero props.
- The adaptive Spot round (feature/brace-adaptive) is not wired yet; `spotRoundConfig()` is the seam.
- Screenshot diff (`shots.mjs`) runs by hand before a release, not in `scripts/test.sh` (slow under SwiftShader).
- Share link points to the page it was played on; in an artifact it falls back to a placeholder origin.
