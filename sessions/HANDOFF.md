# HANDOFF — rolling state log

Newest first. Append a block when a session ends. See `sessions/README.md`.

---

## S23 — Brace v0.5.0 / brace-hd 0.4.0: a fair, self-explanatory reveal — 2026-12-17 — status: merged, tagged locally

P033 (owner playtest of the HD artifact, desktop Chrome at phone size, five
screenshots): a building "failed" from parapet/sign and roof mass, types the
owner did not recall being taught; three red ✕ that meant two things; "43"
with no scale; no reward for bracing the only high-risk building (#3, 75);
"Space full" drawn next to the Park ghost (Park had room, School field was
the full one); Try again snapped; the dispatch "Here" hand did nothing. Built
on `feature/brace-reveal-clarity` (worktree off `b936e3f`), merged no-ff into
`claude/hopeful-goodall-dgplvg`. Design: `apps/brace/docs/design-reveal-clarity.md`.

**What changed (shared, `apps/brace/src`):**
- `reveal.js`: `taughtMask(game)` from the log (first ROUND skill + every
  round's types; all five without rounds); features carry `taught`, buildings
  `missed` (taught only) and `fresh`; honest `cardLine`s; `teachMask()`;
  `REASON` and `BRACE_CALL` texts.
- `adapt.js`: `skill.due` + `queueTeach()`; queued types are taught next, even
  before the gate opens; `beforeCams()`. ROUND bytes carry `due` in the pace
  byte (bits 2–6). `debrief.js`: `full`/`room` spaces, both fills, `trySame`,
  `nextFix()`. `tele.js`: log v4 (`DEBRIEF` what 5), `gameDump()`.
- `deck.js`: risk meter, NEW chips/callouts, overview cells + leader lines +
  remembered "Show links", legend, before-views sheet, good-call badge and
  confetti. `view.js`: `drawFailMark`, `drawBarrier`, `drawPulse`.
- Both clients: the above wired in; Try again replay; dispatch "Here" moves
  the token; Settings → Copy my last game; `brace.last` saved at the reveal.
- HD: `World.snapshot()` renders the standing district for the before views;
  build string `brace-hd 0.4.0 (sim 0.5.0)` (the HD artifact had none before).
- `scripts/brace-log-inspect.mjs` decodes a copied game.

**Surprises:**
- The legend's screen-reader line ("Marks: Failed, …") replaced the reveal's
  "1 failed" announcement inside the old test's 3 s window; the check is now
  case-insensitive.
- A partial dispatch fix can leave the score flat (an ICU group moved before
  its power truck scores nothing); `nextFix` points at the biggest gain first.
- The owner's "3" badge is the stage number (Earthquake = stage 3), not a level.

**Open / next:** whether parapet/roof mass had been taught in the owner's
game can only be read from their browser: ask them to use Settings → Copy my
last game and run `node scripts/brace-log-inspect.mjs`. Real-phone check of
the leader lines over the deck header and of the HD before-view render cost on
a low-end phone (three full-scene renders on open).

---

## S22 — Brace v0.4.0: show the ideal route and dispatch; Spot to 100% — 2026-12-17 — status: merged (MVP), HD on its own branch

P032 (owner, after v0.3.0: "Very good"): route planning and dispatch must show
the correct, ideal plan, intuitively, pointing at what the player should have
done; and Spot must let the player keep going to 100%. Built on
`feature/brace-ideal-debrief` (worktree), merged no-ff into
`claude/hopeful-goodall-dgplvg`; HD follows on `feature/brace-hd-ideal-debrief`.

**What changed (MVP, `apps/brace`):**
- `evac.js`: `candidateRoutes()` (every route a player can draw) and
  `idealRoutes()`, searched in the same integer flow sim; the player's plan is
  always compared (ideal ≥ player, tested), brute-force optimal on small graphs
  (tested). `triage.js`: `solve(sc, prefer)` returns the optimum nearest the
  player's plan. `debrief.js` (pure, shared): `routeDebrief`, `triageDebrief`.
- Route debrief: ghost ideal route, a hand at the first diverging corner with a
  2–3 word cue, You vs Ideal per neighbourhood (others on the ideal), Try again.
- Dispatch debrief: one arrow per misplaced token to a dashed slot, why as
  icons, You / ▶ Best replay, Try again with pulsing hints.
- Spot: +30 s / Keep looking / Show me / End round when time runs out or the
  player stops; `EVIDENCE` weights in `adapt.js`; `showCam()`.
- Log v3 (`ROUTE_TRY`, `DEBRIEF`, `REDO`, `EXTEND`); v0–2 decode.

**Surprises:**
- A per-neighbourhood "you vs ideal" count lies: routes share streets and open
  spaces, so the ideal route for one neighbourhood can save fewer of *its*
  people while saving more in total. Each card now compares everyone safe with
  your route there and the ideal elsewhere; Try again is scored the same way.
- An empty `.hand` (0×0, positioned by transform) is "not visible" to
  Playwright; tests read the rendered-state manifest instead.
- A loaded machine lets an idle auto-hint switch the tool between a test's
  check and its tap; the scripted expert now retries.

**HD (brace-hd 0.3.0, `feature/brace-hd-ideal-debrief`):** the same three
features on the shared sim; the ideal route is a pulsing ghost ribbon in the
3D scene (`World.setRibbons({ghost})`), the hand and a sparkle mark the
corner; the route and triage panels lost their instruction paragraphs
(example drawing, supply icons). worldlint: 0 errors.

**Open / next:** real-phone playtest of the debriefs; the ideal search is
~25 ms average, ~170 ms worst in Node (unmeasured on a low-end phone);
the dispatch arrows get busy above ~6 moves (only the focused one is solid).

---

## S21 — Brace v0.3.0: quake reveal, "show, don't tell" — 2026-12-16 — status: merged, tagged locally

P031 (owner playtest of v0.2.0 on iPhone): the post-quake sheet was a
paragraph over the map. "This needs to show me exactly which buildings were
at higher risk, and why." Built on `feature/brace-quake-reveal` (worktree off
`fba8131`), merged no-ff into `claude/hopeful-goodall-dgplvg`.

**What changed:**
- `apps/brace/src/reveal.js` (pure): `revealModel(game)` builds an overview
  card (every building by true risk band, and its outcome), one card per
  failed building and a braced-and-held card, from sim outputs only.
- `apps/brace/src/deck.js` (DOM, shared with HD): the card deck, stacked risk
  bar, weight diagram, supply icons; injects its own CSS.
- MVP client: no modal. Shake, then outcome marks on the map over a true-risk
  heat map; cards fly the camera and pulse features at their 3D positions.
- `REVEAL` event (kind 14), log version 2; older logs decode.
- Rule + checks: `apps/brace/docs/ux-principles.md`; the browser tests fail
  any overlay text block over 25 words and compare on-map markers with the
  sim outcome (`__brace.markers()`).

**Surprises:**
- A swipe test that aims at the card track misses after the first card: the
  track is translated by -100%·i, so its bounding box leaves the screen. Aim
  at the deck instead.
- At 360 px, a header that also counted closed streets truncated; the map's
  red × already shows them.

**HD (brace-hd 0.2.0, `feature/brace-hd-reveal-adaptive`, second merge):**
the same reveal in 3D (shared model and deck; heat tint, rings, silhouettes
over rubble, 3D-anchored callouts) and the adaptive Spot rounds wired through
`spotRoundConfig()` → `game.roundConfig()` + `adapt.js` (tutorial with a ring
and a 3D sparkle). The headless SwiftShader renders ~3–10 fps, so a 1.2 s hint
could vanish within two frames; the ring now also waits for 10 drawn frames.

**Next:** a real phone playtest of the reveal; the sim has no "damaged" state,
so the reveal has none either. HD's Route and Triage panels still use the
v0.2 wording (the MVP's animated route example and supply icons are not
ported yet).

---

## S20 — Brace v0.2.0: onboarding + adaptive difficulty — 2026-12-16 — status: merged, tagged locally

P030 (owner playtest of v0.1.0): Spot felt like 5/5 difficulty. Built on
`feature/brace-adaptive` (a worktree off `e26de9f`) and merged no-ff into
`claude/hopeful-goodall-dgplvg`. Local tag `brace-v0.2.0` is on the merge;
tag pushes are refused here, so push it from a machine with tag rights.
Merge `dadf253`. Measured: single-file bundle 52.4 KB gz (was 42.0),
deployed first visit 79.3 KB gz. `scripts/test.sh` on the merge: all green.
Brace logic tests 29/29 and browser tests 11/11; HD unit tests 21/21; HD
browser tier skipped (no `npm ci` in the worktree).

**What changed:**
- `apps/brace/src/adapt.js` (pure, integer-only) holds the skill model, round
  configs, planner, tutorial seed and camera framing.
- `Game` has three new events: ROUND (config + skill snapshot), HINT and
  END_ROUND. Telemetry is now v1; v0 logs still decode.
- The client runs a soft-storey tutorial with a hint flash, then adaptive
  rounds. Score, Route and Triage are unchanged after "Continue to the block".
- Design: `apps/brace/docs/design-onboarding-dda.md`.

**For the HD client (apps/brace-hd):** it still plays the open v0.1 hunt
(no ROUND events) and works unchanged. To adopt onboarding:
1. Call `nextRoundConfig(skill, roundSeed(seed, i))`.
2. Apply `[EV.ROUND, t, ...roundBytes(cfg, skill)]`.
3. Frame `game.round.focus` with `frameCam`.
4. Emit `EV.HINT` for flashes.
5. Call `updateSkill(skill, game.roundReport())` after each round.

**Surprises:**
- Soft storeys only read from their open side and from a lowish camera, so
  the planner keeps a round's soft storeys on one street front, and the
  client uses pitch 0.74 when one is a target.
- Only about half of generated districts can host a close tutorial.
  `tutorialSeed` advances a first-timer's seed until one can.
- Treating hinted finds as zero evidence stalled the introduction of new types
  (a new type's only target is often the flashed one). They now count as weak,
  half-weight evidence.
- A hint flash could expire while the camera was still gliding. Its 1.2 s now
  starts when the camera settles.

**Open:**
- The thresholds and the first-timer model are tuned on synthetic players only;
  a real first-timer phone playtest is needed.
- Districts can run thin on a type, which gives rounds of 2 targets.
- There are no purpose-built near-miss decoys yet.
- The expert browser test failed once in about ten runs and did not reproduce
  (timing-dependent; watch it).
- The v0.2.0 artifact has not been republished.

---

## S18 — Brace MVP (preventative game) — 2026-12-16 — status: playable prototype (not deployed)

Built `apps/brace/` for P028: the preventative counterpart to Rubble Run.
Display title "Brace: Before the Quake" (working name; collides with CDC BRACE
and "Learn to Brace" — rename in `apps/brace/src/config.js` only). Branch
`claude/hopeful-goodall-dgplvg`.

**Playable:** four touch-first stages on one seeded, generated district —
Spot (label risky features in a Canvas 2D perspective view), Score (change
event re-scores a building; block-level heat map; brace 3 buildings), Route
(tap corners to draw evacuation routes after a deterministic quake or flood;
integer crowd-flow sim), Triage ("herd the flock": patients and supply trucks
to hospitals/shelter under capacity, road and deadline rules, scored against
an exact solver). City and Grove skins; the sim never reads the skin
(ADR-010, proposed). Labels stay on device; COCO-style export marked synthetic.

**Measured 2026-12-16:** single-file bundle 42.1 KB gz; deployed first visit
67.2 KB gz. `scripts/test.sh`: Brace logic 18/18 (incl. 24 whole sessions
replayed bit-exactly from ~200–400-byte logs), browser 5/5 (all stages by
synthetic taps at 390x844 and 360x800, skin switch, pause, offline reload via
SW, single-file bundle with all network refused and localStorage blocked).

**Artifacts:** `python3 scripts/bundle-brace.py` → `dist-brace-single/index.html`
(no network, no SW; for a claude.ai artifact). `./scripts/build-pages-brace.sh`
→ `dist-brace/`. Both gitignored like `dist/`.

**Surprises:**
- Concatenating modules into one script means any two top-level names that
  collide break the bundle; `bundle-brace.py` runs `node --check` to catch it.
  Never use `import { x as y }` in Brace: the bundler strips imports.
- The first replay test failed: an off-screen tap quantised to >255 was scored
  live but stored `& 255`. `Game.apply` now refuses any event that would not
  survive byte encoding (quantise-first, same lesson as S02a).
- The portrait route map is width-limited; a square district leaves empty
  space above and below on tall phones.

**Open:** no real geometry or importer; tap resolution uses float trig (labels
near the hit radius could differ across engines, unmeasured); not tested on a
real phone; Brace's log is a draft outside `telemetry.v1` (needs an ADR under
C3 to join); P-154 items not modelled: short columns, URM, plan irregularity;
Rubble Run not yet on the skin interface; R-P028-10 (final name) open.

---

## S03d — publication hardening — 2026-12-16 — status: complete (not deployed)

Fixes every finding of the 2026-12-16 review (P027). Branch
`claude/hopeful-goodall-dgplvg`, built on S02a.

**Replay defect fixed (S02a next-step 1).** Both clients now call
`recordStep()` in `apps/game/src/tele.js`: quantise, record, step on the
quantised value. Probe `shipped` mode: **0/20 runs diverge** (was 20/20). The
`test.todo` is now a real test plus a static guard that neither `main.js` nor
`main3d.js` steps or records outside `recordStep`. ADR-002 stays proposed. Runs
recorded by earlier builds remain unreplayable.

**game3d made publishable.** Service worker (`apps/game3d/sw.js`; versioned,
caches the shared `../game/src` modules) — the live site currently serves
`index.html` for `/sw.js`, so registration fails there until redeployed. Icons
192/512, `robots.txt`, OG/Twitter meta, `og.png` rendered from a real in-game
frame (`scripts/make-og.mjs`). Copy: no codename, interiors stated as
simulated, NO GAP sentence corrected, "runs stay on this device". Accessibility:
zoom allowed, pause (button + P, auto on tab hide) that stops sim and battery,
live region, reduced-motion pulses, labelled canvas, intro no longer clips on
short screens. 2D client got the same copy, zoom, canvas-label and motion fixes
but **not** the pause button or live region.

**Measured 2026-12-16:** 3D bundle 18.6 KB gz; 2D 16.3 KB gz; deployed 3D
first visit (SW shell incl. icons) 56.4 KB gz. `scripts/test.sh`: logic 15/15,
replay 6/6, 3D browser 4/4 (Chromium 390x844, 360x800). Dist verified in
Chromium under its CSP with no console errors.

**Deploy (owner, not done):** `./scripts/build-pages.sh && npx wrangler pages
deploy dist --project-name rubble-run --branch main` — project name inferred
from the hostname; confirm first.

**Open:**
- **Cross-engine determinism.** Unchanged on purpose. The sim's
  `Math.sin/cos/hypot` are implementation-approximated in ECMAScript; replacing
  them changes every trajectory and the golden digest, and should follow
  measurement, not precede it. Compare on Android WebView and iOS Safari:
  `node packages/contract/replay-probe.mjs` prints **`3b3860d5`** (seed 7919,
  qfirst = shipped path, 3-minute run, V8 / Node v22.23.5). Same digest
  elsewhere → keep floats; different → S02 picks fixed-point or a pinned trig.
- **Rubble legibility (D3)** not attempted; L-effort research.
- ADR-002 and ADR-004 still proposed; P019–P024 still missing from the log.
- Licence: MIT on code is a default; docs/research text unlicensed.
- 2D browser test (`apps/game/test/dom.test.js`) still not wired into CI.

---

## S02a — replay-fidelity probe — 2026-12-16 — status: partial (S02 not frozen)

**Done:** `packages/contract/replay-probe.mjs` plus `test/replay.test.mjs`
(`node --test packages/contract/test/replay.test.mjs`). Findings appended to
ADR-002.

**Surprises:** **The shipped telemetry does not replay its own runs.** `main.js`
steps the sim on raw stick input but records a 5-bit copy. All 20/20 probe runs
diverge from tick 0, and 19/20 end with a different outcome. If you quantise
before stepping, replay is bit-exact and the 8 KB budget holds (max 5,536 B).

**Next:** (1) S03 fix: quantise before `sim.step` in both clients, then flip the
`test.todo`. (2) Run the probe digest on Android WebView and iOS Safari to settle
cross-engine determinism (trig in sim). (3) Then the schema itself,
`docs/contracts/telemetry.v1.md`.

**Unblocked:** nothing yet. S02 is not frozen.

---

## S00c — growth, consent challenge, training pivot — 2026-09-08 — status: complete

**Trigger:** user prompt P005.

**Done:** Added S13 (build in public / growth), S14 + ADR-006 (training &
screening product line), S01 thread R6 (addressable attention, minimum viable
harvest duration, and a check of the middle-schooler demographic assumption).
Launched S01 and S12 as parallel Opus 5 sub-agents; their handoffs land in
`HANDOFF-S01.md` and `HANDOFF-S12.md` for merging here.

**Decisions:**
- ADR-006 proposed — training/screening for real pilots and live-ready agencies
  treated as a first-class parallel product line, not a fallback. It routes
  around software assurance, airworthiness, airspace authority and slow
  procurement, while consuming the same corpus and telemetry contract.

**UNRESOLVED:** proceeding without verifiable parental consent was raised as an
option and **not adopted**. The counter-argument is recorded in ADR-004: the
objection is mechanical, not only ethical — unlawfully collected data is *inadmissible* as a training-data
source (S12/V3), so the life-saving data would not be usable for the
life-saving purpose, and the institutional path in R5/S10 closes permanently.
Three lawful routes to the same data are listed there. S01/R6 now tests whether
the middle-schooler premise is even true; if adults perform equivalently the
question largely dissolves. **Do not build player acquisition until resolved.**

**Surprises:** The demographic premise driving every ethical and legal
complication in this project — that middle-schoolers are the optimal pilots —
was inherited from `sources/` and has never been checked. R6 now checks it.
Separately, paid social ads and a 2G audience may be close to disjoint
populations, which would make Instagram the wrong channel for the reach
audience entirely (S13/G3 checks this before anything else in that thread).

**Next:** await S01 + S12 agent results; then S13, S14, S02.

---

## S00b — certification thread added — 2026-09-08 — status: complete

**Trigger:** user requirement P004 — identify testing/validation requirements
for SAR and risk-assessment drones, Japan and other regions, technical and
non-technical.

**Done:** Added `sessions/S12-certification-validation.md` (threads V1–V7 +
requirements matrix), ADR-005 (proposed — benchmark in recognized standard test
methods rather than invented metrics), and `docs/02-constraints.md` §C6 as a
placeholder for the constraints S12 will produce. Wired S12 into the DAG and
into the S03, S04, S08 and S09 briefs. Set the S01/S12 scope boundary so the
two research sessions don't duplicate.

**Decisions:** S12 runs **in parallel with S01**, immediately. It is upstream
research that can invalidate downstream specs; serializing it behind S01 means
finding out late.

**Surprises:** Four risks surfaced that the scaffold had silently assumed away,
now recorded in C6 —
1. our 2.5D sim is near-certainly inadmissible as certification evidence, so a
   separate narrow high-fidelity validation sim may be an unbudgeted component;
2. a learned policy may be fieldable only inside a deterministic safety
   envelope, which would grow S09's scope from "a policy" to "a policy plus a
   certified envelope";
3. whether anonymous minors' gameplay is an **admissible training-data source**
   under an assurance regime is open — this couples ADR-004 to certification and
   could be decisive for the entire approach;
4. disaster-zone airspace authority (manned rotary-wing dominance, controlled
   airspace, deconfliction) is a harder constraint than the project had
   acknowledged.

**Next:** Run `S01-research.md` and `S12-certification-validation.md` as two
parallel fresh sessions.

---

## S00 — bootstrap — 2026-09-08 — status: complete

**Done:** Repo scaffold, `CLAUDE.md` spine, constraints (C1–C5), vision,
architecture, glossary, ADR-001/003 accepted, ADR-002/004 proposed, session
protocol + briefs S01–S11.

**Decisions:**
- ADR-001 — client stack is Canvas 2D PWA, 2.5D slice navigation. This
  *overrides* the Unity/Unreal direction in `sources/`, driven by the user's
  2G/low-end-Android reach constraint. Do not revert without a superseding ADR.
- ADR-003 — Japan seeds data; cascade transferability is an architectural
  requirement, obligating a degraded-input tier in the ingest pipeline.

**Surprises:** The reach constraint inverted the project's own premise in a way
that strengthens it — the players are drawn from the populations the system
protects. That is now the lead of the pitch (`docs/00-vision.md`), and it is
load-bearing for S10.

**Open / unresolved:**
- Codename and public identity — not chosen. Needed before S10.
- ADR-002 (telemetry determinism) is unratified; S02 must confirm the
  fixed-point vs. pinned-float question. It is the main technical risk.
- ADR-004 (minors' governance) unratified; the offline verifiable-parental-
  consent problem may bind which markets can launch at all.
- No engineering estimate yet for the Tier-0 render budget on a real floor
  device. S03 should measure early, not late.

**Next:** Run `sessions/S01-research.md` in a fresh session. *(Superseded by
S00b: run S01 and S12 in parallel.)*

---

## S00d — S01 + S12 merged, synthesis report ingested — 2026-09-08 — status: complete

**Done:** Installed S12's §C6 into `docs/02-constraints.md`. Amended ADR-003
(two cascades), ADR-004 (representativeness outranks consent), ADR-005 (DECISIVE,
not WRS/RoboCup), ADR-006 (understated; has funded buyers). Corrected three
errors in `docs/00-vision.md`. Ingested `sources/source-synthesis-report.md` as
`docs/04-science-base.md`. Added S15 for the five items S12 left unowned.
Republished the Front Rose without the `db` capability so it can be made public.

**Full research detail:** `research/00-summary.md` (S01) and
`research/V0-summary.md` (S12); per-session handoffs in `HANDOFF-S01.md` and
`HANDOFF-S12.md`. Do not re-derive — read those.

**Surprises:**
- The vision's arrow chain was wrong in three places at once: it omitted the
  safety envelope, overstated "corpus", and assumed we operate the aircraft.
  We are never the operator; the milestone is a standing 防災協定.
- Representativeness (EASA DM-13-2) sits *above* consent. Even perfectly lawful
  minors' data would not make phone gameplay the input state space of a
  rotorcraft in rubble. Reframed as a navigation strategy prior.
- Both non-US standards leads were dead for aerial work. DECISIVE, which nobody
  had named, fits better than anything we proposed.
- Three of five shortlisted cascade regions gate at the border. The data cascade
  survives; the deployment cascade is closed, not slow, in several.
- Android Earthquake Alerts is a far closer precedent than anything in
  `sources/` — and its failure mode (magnitude saturation at the extreme,
  missing inland populations) is exactly the risk our crowd corpus carries.

**Next:** S02 (unblocked), S15, S13, S14.

---

## S03 — game core — 2026-09-08 — status: playable MVP, unverified visually

Built `apps/game/` — deterministic sim, 2.5D slice renderer, touch+keyboard,
telemetry tap, offline PWA. 11.1 KB gz (5.5% of budget), 0.98 KB telemetry per
run, 300/300 seeds winnable, deterministic replay passes. Three real bugs found
and fixed in test — see `HANDOFF-S03.md`, especially the telemetry codec change,
which S02 needs.

**Caveat that matters: nobody has looked at it.** The browser tooling was locked
all session, so the renderer is logically correct and visually unverified.

**Next:** open it, then S02.

---

## S03b — reach client deployed — 2026-09-11 — status: live

Rubble Run published as a standalone artifact and linked from the Front Rose
beacon. Single-file bundle, 13.9 KB gz, zero dependencies, no build step.

- Game: https://claude.ai/code/artifact/e8c9dc11-43e6-47d9-9c4c-d530d7bfc020
- Beacon: https://claude.ai/code/artifact/20e77c3e-b873-4c65-9ee4-54bab0d18742

Chain two link 03 "Played session" moves from *not yet built* to
**demonstrated** — the first demonstrated link in either chain.

**Drift risk to watch:** `apps/game/` is the source; the published artifact is a
concatenated bundle of it. They are not linked. Any change to the game must be
re-bundled and republished, or the beacon silently serves an old build. S07
should own this as a CI step rather than leaving it to memory.

**Still open on the game:** no survey mode, no audio, no floor-device frame
measurement, float rather than fixed-point sim math, no telemetry upload path.
And the S03 done-criteria remain unmet — five outside players wanting another
run has not been tested.

---

## S03c — twin-stick mobile controls — 2026-09-14 — status: live

Mobile control layout rebuilt to the user's spec (P018). Left stick yaw only,
right stick forward/reverse/strafe, floor button to the right of the right
stick. Sticks are now *visible* — faint at rest so a first-time player can see
they exist, then they float to the thumb. Left stick's knob is locked to the
horizontal axis so the control shows its own limits.

Removed the right-thumb flick for floor changes: the right stick's vertical
axis is forward/reverse now and would collide.

**Layout bug caught before publishing:** the 50% touch-zone split put the right
stick's own resting centre in the *left* zone on a 360px-wide viewport — Pixel
and most Androids. Split moved to 42%; geometry verified at 320/360/390/414/768
for stick-stick overlap, stick-button overlap, and resting-centre-in-own-zone.

Added `scripts/bundle-game.py` so the artifact bundle is reproducible rather
than hand-assembled. Still not wired into CI — the drift risk from S03b stands.

Payload 14.8 KB gz. Determinism PASS. Axis mapping verified by unit test on the
Input class with a stubbed touch surface.

---

## S00e — published publicly — 2026-09-15 — status: live

Repository: https://github.com/datazen123/structural-risk-platform (public)
67 files, 2 research programmes, 7 ADRs, a working prototype.

**Redactions made before publishing.** Three things could not go public:
1. `requirements/user-prompts.md` — the verbatim prompt log, which carries a
   personal email address and a private remark about proceeding without
   parental consent. Now gitignored; kept locally.
2. That remark, quoted and attributed in `ADR-004`.
3. Two research files referencing it as a stated position.

In each case the *analysis* was preserved and the *attribution* removed — the
argument that unlawfully obtained data is inadmissible under EASA DM-06 is worth
publishing; a private remark that reads badly out of context is not. A redacted
`requirements/requirements.md` keeps every requirement ID so ADR cross-references
still resolve.

**Left undecided on purpose:** no licence. Default copyright applies, so nobody
can legally build on this yet. The README states it. This is an owner decision
with commercial consequences and should not be made by default.

**Drift risk, third mention:** `apps/game/` is the source, the published
artifact is a bundle of it, and nothing enforces sync. `scripts/bundle-game.py`
makes it reproducible but not automatic. S07 should own it.

---

## S19 — Brace HD and the world-coherence gate — 2026-12-16 — status: prototype

Owner prompt P029 (logged with R-P029-1..9). Built `apps/brace-hd/`: the same
seeded Brace game as the MVP (sim imported unchanged from `apps/brace/src`),
drawn with three.js 0.187.0 + pmndrs postprocessing 6.39.6 from a kit modelled
in headless Blender (`tools/assets/`, bpy 5.3.1, meshopt). PWA first load
296.6 KB gz; single-file artifact 300.9 KB gz with no network requests.
ADR-011 (proposed) records the tier and the gate.

**World coherence (R-P029-7).** `tools/worldlint/`: 12 deterministic rules over
192 generated scenes, plus a match of the rendered three.js scene against the
linted manifest; 0 errors. Each rule has a mutation test. It caught real
incoherences the eye missed (tanks floating 3.2 m above roofs because the sim
places them at full height beside added storeys; Grove caps over neighbours;
z-fighting decals). Screenshot rubric: 5 rounds, final City 4/4/3/4/4/4/4/3,
Grove 4/4/4/4/4/4/5/3 (`docs/qa/`). Below 4: City scale (the generator's 25-45 m
slab footprints; needs a sim change) and "would a premium studio ship" (primitive
kit; needs authored hero assets through the same pipeline).

**Tests.** `scripts/test.sh` now runs worldlint and HD unit tests always, and
HD builds + browser tests where `apps/brace-hd/node_modules` and Playwright
exist. Browser test replays the HD event log through the MVP sim and requires an
identical summary.

**Open / next.**
1. Wire the adaptive Spot round from `feature/brace-adaptive` through
   `spotRoundConfig()` in `apps/brace-hd/src/main.js` (the only seam).
2. Measure on real phones; Capacitor wrapper for the App Store path.
3. WebGPU path is not built (WebGL only).
4. "Pacific Guardian" still undefined; README rates against written constraints.
5. Run `tools/worldlint/shots.mjs` before releases (not in CI: slow).
