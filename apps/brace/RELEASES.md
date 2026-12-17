# Brace releases

Semantic versions: MAJOR.MINOR.PATCH. Every release names its exact commit, so any
build can be rebuilt (`git checkout <sha> && python3 scripts/bundle-brace.py`).
Git tags of the same name are created locally; push them from a machine with tag
rights: `git push origin --tags`.

| Version | Commit | Date | What | Where it was published |
|---|---|---|---|---|
| brace-v0.1.0 | `b95eb6e` | 2026-12-16 | First playable MVP: Spot (5 risk types at once), Score + heat map, Route, Triage; City + Grove skins | claude.ai artifact "Brace: Before the Quake (prototype)", version 1797428022-d274 |
| brace-v0.2.0 | `dadf253` (merge of `feature/brace-adaptive`) | 2026-12-16 | Onboarding + adaptive difficulty: 15–20 s one-type tutorial with hint flash, short rounds adding one risk type at a time, per-type skill model (levels 1–5, persisted), telemetry v1 | claude.ai artifact "Brace: Before the Quake (prototype)", version 1797433915-5871 (2026-12-16) |
| brace-v0.3.0 | `ca5aa12` (merge of `feature/brace-quake-reveal`) | 2026-12-16 | In-world quake reveal replaces the paragraph modal: outcome marks on a true-risk heat map, overview + per-building cards that fly the camera and pulse risk features in 3D, Before/After compare; show-don't-tell pass (risk bars, weight diagram, animated route example, supply icons); 25-word overlay limit in tests; REVEAL event (log v2). 64.2 KB gz single file, 92.6 KB gz deployed first visit | claude.ai artifact "Brace: Before the Quake (prototype)", version 1797465289-f0dd (2026-12-17) |
| brace-v0.4.0 | `3324537` (merge of `feature/brace-ideal-debrief`) | 2026-12-17 | Ideal-route and dispatch debriefs that point at the fix (ghost route + hand at the first wrong corner; one arrow per misplaced group; best replay; Try again); Spot can always reach 100% (+30 s, Keep looking, Show me); weaker skill evidence for finds after the timer; log v3. 79.5 KB gz single file, 108.5 KB gz deployed first visit | artifact `1797479551-54be` |
| brace-v0.5.0 | `69e706d` (merge of `feature/brace-reveal-clarity`) | 2026-12-17 | A fair, self-explanatory reveal (P033): untaught types shown as NEW and queued for teaching; honest lines below the flag line; 0–100 risk meter; ring and barrier marks with a one-time legend; overview pulses and leader lines (remembered Show links); good-call badges; before views; full space named in the route debrief; Try again replay; actionable dispatch Here; Copy my last game; log v4. 93.7 KB gz single file, 122.9 KB gz deployed first visit | artifact `1797504640-f3d0` |

## Playtest log

- **2026-12-16, owner, iPhone, v0.1.0:** "So far I think it's fun." Spot asks for all
  five risk types at once, which feels like 5/5 difficulty. Wanted: hints first,
  start at about 1/5, a first level of 15–20 s that teaches the controls, then
  difficulty that adapts to detected skill. Logged as P030; addressed in v0.2.0
  (`docs/design-onboarding-dda.md`). Next: a real first-timer playtest on a phone
  to replace the synthetic timing model.
- **2026-12-16, owner, iPhone, v0.2.0:** the post-quake sheet was a paragraph over
  the map. "This needs to show me exactly which buildings were at higher risk, and
  why." Logged as P031; addressed in v0.3.0 (`docs/design-quake-reveal.md`,
  `docs/ux-principles.md`).
- **2026-12-17, owner, v0.3.0:** "Very good." Wanted the route planning and the
  dispatch to show the ideal and point at what to do instead, with minimal
  words; and in Spot a way to keep going until 100%. Logged as P032; addressed
  in v0.4.0 (`docs/design-ideal-debrief.md`).
- **2026-12-17, owner, desktop Chrome at phone size, brace-hd 0.3.0:** a building
  "failed" from parapet/sign and roof mass, which the owner did not recall being
  taught; three red ✕ meant different things; "43" had no scale; bracing the
  one high-risk building (#3, 75) went unrewarded; "Space full" sat next to the
  Park ghost; Try again snapped; the dispatch "Here" hand did nothing. Logged as
  P033; addressed in v0.5.0 / brace-hd 0.4.0 (`docs/design-reveal-clarity.md`).

## HD presentation tier (unversioned preview)

| Build | Commit | Date | Where it was published |
|---|---|---|---|
| Brace HD preview | `51c5453` | 2026-12-16 | claude.ai artifact "Brace: Before the Quake — HD prototype", version 1797433339-889a (built before v0.2.0 merged; Spot is still the all-five hunt) |
| brace-hd 0.2.0 | `4afcc52` (merge of `feature/brace-hd-reveal-adaptive`) | 2026-12-16 | claude.ai artifact "Brace: Before the Quake — HD prototype", version 1797465291-3c99 (2026-12-17) (quake reveal in 3D, adaptive Spot rounds; 310.1 KB gz PWA first load, 314.5 KB gz single file) |
| brace-hd 0.3.0 | `a283745` (merge of `feature/brace-hd-ideal-debrief`) | 2026-12-17 | artifact `1797479552-4c85` (P032 in 3D: ghost ideal-route ribbon + pointer, dispatch arrows + best replay, Spot +30 s / Keep looking / Show me; route and triage panels brought to the show-don't-tell rule) |
| brace-hd 0.4.0 | `69e706d` (same merge, with brace-v0.5.0) | 2026-12-17 | artifact `1797504642-376a` (P033 in 3D; before views rendered by three.js; build string `brace-hd 0.4.0 (sim 0.5.0)` in Settings, earlier HD builds showed none; 330.1 KB gz PWA first load, 334.6 KB gz single file) |

# Related releases in this repo

| Version | Commit | Date | What |
|---|---|---|---|
| rubble-run-v0.2.0 | `7d8926e` | 2026-12-16 | Publish readiness: replay fix (quantise-first), working service worker + icons, honest copy, accessibility, test.sh covers game3d, Pages build |
