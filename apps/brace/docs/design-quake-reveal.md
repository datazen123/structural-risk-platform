# Brace v0.3.0 — Quake reveal (design note)

Status: brace-v0.3.0, 2026-12-16. Requirement: P031. Rule: [`ux-principles.md`](ux-principles.md) §1.
Code: `src/reveal.js` (pure model), `src/deck.js` (DOM deck, shared with HD), `src/main.js`, `src/view.js`.

## Problem

v0.2.0 ended the Score stage with a paragraph sheet over the map: "2 buildings
failed / 0 streets are closed … 2 of the failures had not been flagged from what
you spotted". The player cannot see *which* buildings failed, which were at
higher risk, or *why*. The owner: show it, don't say it.

## What the player sees

1. **Shake** (0.6 s; none under reduced motion). The map stays visible.
2. **Outcome on the map.** Every building is tinted by its *true* pre-quake
   risk (the heat colours from Score) with a heat ring on the ground around
   high-risk ones. Failed buildings drop to rubble under a red dashed
   silhouette of what stood there and a red ✕ pin. Braced buildings that held
   get a green shield pin. Closed streets get the red × they already had. No
   text count of zeros.
3. **Header chip** (one line, in the top bar): `✕ 2 failed · ⛨ 3 held`.
4. **Reveal deck** (bottom, ≤ 40% of the screen): one card per failed
   building, worst risk first, then one "braced and held" card.
   A failed card shows:
   - `✕ Building 14` and a tag `Failed` (or `Braced · failed`);
   - the risk features it actually had, as the Spot buttons' icons, each
     badged ✓ (you spotted it) or ? (missed);
   - a stacked risk bar: grey height base + one coloured segment per feature
     (solid if spotted, striped if missed), with the flag line at 60 and the
     score at the end;
   - at most one short line, e.g. "Missed 2 · never flagged".
   Swiping, tapping ‹ ›, arrow keys or tapping a card moves the camera to the
   building (facing its front) and pulses each feature **at its 3D position on
   the model**, with its icon.
5. **Before / After** toggle: the heat map as the player knew it (spotted
   features only) versus the true risk. The gap is exactly what was missed.
6. **Skip** until every card is seen, then **Plan the routes →**.

DAMAGED: the sim has only failed/standing, so there is no damaged state. Not
invented in the client (the reveal reads only sim outputs).

## Determinism

`revealModel(game)` is a pure function of the district, the found set, the
braced set and `hazardOutcome`; it never touches the clock or the skin.
Viewing a card is logged once per card as `REVEAL` (kind 14, payload: building
id, 255 for the held card), a no-op for the sim, so replays stay bit-exact and
the log says which explanations a player looked at (telemetry VER 2,
additive; VER 0/1 logs still decode).

## Show-don't-tell pass on the rest of Brace

| Where | Was | Now |
|---|---|---|
| Score: selected building | "Height 4 storeys +20 · Soft storey +25 · …" text | the same stacked risk bar as the reveal |
| Score: "How it's scored" | table + 50-word paragraph | weight diagram: one bar per feature, length = points, plus base and flag line |
| Score: change event | 25-word sentence | before → after bar for that building |
| Route | 25-word instruction | animated example path (meeting point → corners → open space) + 6-word line |
| Triage | 25-word lead | hospital with ⚡✕ 💧✕ icons; need icons on each patient group and destination |
| End screens | paragraphs | icon rows and short lines |
