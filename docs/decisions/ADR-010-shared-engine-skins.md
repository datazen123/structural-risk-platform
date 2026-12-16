# ADR-010: One engine, many skins — the sim never reads the skin

**Status:** proposed
**Date:** 2026-12-16
**Session:** S18 (Brace MVP); requirement R-P028-6

## Context

The owner (P028) describes Rubble Run as "a backend game": the engine is the
product and "we can put any type of skin or shell on top of it" — a forest
treasure hunt with elves and dragons over a physically modelled Noto or San
Andreas, aimed at a friendlier demographic, while the underlying task and data
stay the same. ADR-009 already makes the telemetry contract the product and the
game a reference implementation. What was missing is a rule for how far a
"skin" may reach.

Brace (`apps/brace/`), the preventative counterpart, was built with a skin
system from the start: a City skin (realistic, muted) and a Grove skin
(tree-houses, glowing items, sheep). Building it showed where the line falls.

## Decision

1. **A skin is data, not code paths in the sim.** A skin is a plain object of
   palette, shape hints and a word dictionary (`apps/brace/README.md`, "Skin
   interface"). The sim, scoring, hazard, flow, triage, telemetry and replay
   never import or read it.
2. **Same events, same result, any skin.** A session's event log replays to the
   identical outcome whichever skin was showing. The skin id is recorded in the
   log header as metadata only, so analysis can stratify by skin.
3. **A skin may change what is drawn and named, never what is asked.** It may
   restyle a feature (a rooftop tank becomes a honey pot) and add affordances
   (glow), but the feature classes, their positions and the scoring are
   unchanged. If a skin makes a task easier (Grove's glow does), that is a
   difficulty setting the data must record — hence the skin id in the header.
4. **Honesty copy is not skinnable.** The "this is a game, not an engineering
   assessment; labels stay on your device" statement and the synthetic-data
   notices render identically in every skin.
5. **Rubble Run should adopt the same interface** when it is next touched, so a
   studio integrating under ADR-009 can ship its own skin without forking a sim.

## Consequences

- A partner studio can reskin without touching determinism (ADR-002) or the
  contract (C3).
- Labels gathered under a glowing skin are not equivalent to labels gathered
  under a plain one. The header field makes that visible; weighting is an
  analysis decision for S08, not settled here.
- Skins cannot fetch fonts or images (C1/C2); system font stacks only.
- Not yet applied to Rubble Run; until it is, Rubble Run's palette and copy are
  hard-coded.

## Alternatives rejected

- **Skins as forks of the client.** Two codebases drift; replay parity would
  have to be proven per fork.
- **Skins that may alter difficulty silently.** Makes the corpus uninterpretable.
- **One "neutral" look only.** Loses the younger audience the owner wants
  without any gain in data quality.
