# Brace releases

Semantic versions: MAJOR.MINOR.PATCH. Every release names its exact commit, so any
build can be rebuilt (`git checkout <sha> && python3 scripts/bundle-brace.py`).
Git tags of the same name are created locally; push them from a machine with tag
rights: `git push origin --tags`.

| Version | Commit | Date | What | Where it was published |
|---|---|---|---|---|
| brace-v0.1.0 | `b95eb6e` | 2026-12-16 | First playable MVP: Spot (5 risk types at once), Score + heat map, Route, Triage; City + Grove skins | claude.ai artifact "Brace: Before the Quake (prototype)", version 1797428022-d274 |
| brace-v0.2.0 | `dadf253` (merge of `feature/brace-adaptive`) | 2026-12-16 | Onboarding + adaptive difficulty: 15–20 s one-type tutorial with hint flash, short rounds adding one risk type at a time, per-type skill model (levels 1–5, persisted), telemetry v1 | claude.ai artifact "Brace: Before the Quake (prototype)", version 1797433915-5871 (2026-12-16) |

## Playtest log

- **2026-12-16, owner, iPhone, v0.1.0:** "So far I think it's fun." Spot asks for all
  five risk types at once, which feels like 5/5 difficulty. Wanted: hints first,
  start at about 1/5, a first level of 15–20 s that teaches the controls, then
  difficulty that adapts to detected skill. Logged as P030; addressed in v0.2.0
  (`docs/design-onboarding-dda.md`). Next: a real first-timer playtest on a phone
  to replace the synthetic timing model.

## HD presentation tier (unversioned preview)

| Build | Commit | Date | Where it was published |
|---|---|---|---|
| Brace HD preview | `51c5453` | 2026-12-16 | claude.ai artifact "Brace: Before the Quake — HD prototype", version 1797433339-889a (built before v0.2.0 merged; Spot is still the all-five hunt) |

# Related releases in this repo

| Version | Commit | Date | What |
|---|---|---|---|
| rubble-run-v0.2.0 | `7d8926e` | 2026-12-16 | Publish readiness: replay fix (quantise-first), working service worker + icons, honest copy, accessibility, test.sh covers game3d, Pages build |
