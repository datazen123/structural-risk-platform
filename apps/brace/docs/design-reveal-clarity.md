# Design: a fair, self-explanatory reveal (P033, brace v0.5.0 / brace-hd 0.4.0)

Owner playtest of the HD build, 2026-12-17 (requirements P033). Five
screenshots: the reveal overview, a failed building's card, the braced card,
the route debrief "Space full", the dispatch "Here" hand. The questions behind
each change, and the answers the code gives.

## Goals

1. Never blame the player for what the game never taught.
2. Every mark on the map explains itself, once, and the focus is unmistakable.
3. A number (43) always shows its scale; a correct choice is rewarded.
4. Debrief labels say whose plan a number is, and what is full.
5. Feedback never snaps: after an action the player sees what happened.
6. Anything that looks tappable acts; the play can be inspected afterwards.

## Fairness (R-P033-1)

`taughtMask(game)` (`src/reveal.js`) is the set of types taught by the end of
Spot: the skill snapshot in the first `ROUND` event plus every type a round of
this game asked for (all five for a game without rounds). It is derived from
the log, so a replay rebuilds it. Each reveal feature carries `taught`; a
building's `missed` counts only taught features, `fresh` the untaught ones.

- Chips and map callouts: ✓ spotted, ? missed, **NEW** (grey, solid border,
  no pulse) for an untaught type.
- `cardLine`: below the flag line the line never implies fault ("Moderate risk
  · failed anyway", "Low risk · failed by chance"); at or above it, "Missed N ·
  never flagged" only when spotting every taught feature would have reached
  the flag line, else "Missed N · plus new types"; all-new is "New risk types ·
  coming next".
- `teachMask()`: an unbraced failure whose only unspotted features are
  untaught queues those types. The client stores them as `skill.due`
  (`adapt.js queueTeach`); `nextRoundConfig` puts queued types first and
  teaches one even before the skill gate opens. The queue rides in the ROUND
  snapshot (pace byte bits 2–6) and in the summary (`teachNext`).

## Marks and legend (R-P033-2)

- Failed building: a large red ring around a ✕ pin (`drawFailMark`); the card's
  building pulses slowly (2.4 s), red and white trading places, unlike the
  feature icons' 0.9 s scale pulse.
- Closed street: a small striped road barrier (`drawBarrier`), in every stage,
  never the ✕. The route panel's "Avoid" shows the same barrier.
- Legend: the first time a marker kind is on screen in the reveal, a one-to-two
  word tag points at one example (Failed, Street closed, Braced · held, Risk
  feature) with "Got it"; the kinds explained are remembered
  (`brace.pref.legend`); the "?" chip next to Before/After shows all again.

## Overview links (R-P033-3)

Braced and failed buildings pulse on the map while the overview shows. Each
band cell is a building: tapping a cell, or a building on the map, draws a
dotted leader line between them and highlights both (a second map tap opens
that building's card). "Show links" (on by default) draws lines for every
braced and failed building; the choice is stored as `brace.pref.links` and the
dispatch debrief's arrows follow it (off: only the focused arrow).

## The number (R-P033-4)

`riskBar()` is now a meter: 0–100 track, the low/moderate/high zones under it
in the heat colours, a labelled line "Flag 60 · High", the height base and one
segment per feature with its icon above (spotted solid, missed hatched,
untaught grey hatched), and the score as "43/100" in its band colour. In the
owner's screenshot, 43 was Building 1's true pre-quake score: base (height)
plus parapet/sign 8 plus roof mass 6, moderate, below the flag line.

## Reward (R-P033-5)

The braced card marks each building by its true band: high "✓ Good call" with
a star (confetti and, in HD, a chime and a 3D burst, the first time the card
is seen), moderate "Helped", low "Low risk". The card line counts good calls.

## Before views (R-P033-6)

The failed card's line is a button whenever a feature was not spotted. It opens
a sheet: the building standing from the front, a corner and above
(`beforeCams()`), each unspotted feature circled with its icon, one ≤ 8-word
reason (`REASON`) and a Missed / NEW tag. MVP redraws the district with a
second `View`; HD renders the three.js scene with every building standing and
no rubble (`World.snapshot`) and restores it at once.

## Route debrief (R-P033-7, R-P033-8)

`divergence()` returns `full` (the player's space, the full one) and `room`
(the ideal's). The cue reads "School field full"; the full space gets a red
ring and "You 600 / 600 full"; the ideal's space a dashed green ring and
"Ideal 430 · room"; a red dashed arrow runs from the corner to the full
space. Every space label shows the player's fill and the ideal's as a ghost
value. Try again replays the new plan's flow (~3 s), then the You bar grows,
the number counts up and the result is named: "✓ Same as ideal" (identical
route) or "✓ As good as ideal" (different, equal; both paths stay drawn).

## Dispatch "Here" (R-P033-9)

The hand reads "Tap: move here" and acts: tapping it, the focused misplaced
pin or its dashed slot moves that token to its best place (animated), the You
bar follows (`evaluate()` on the plan with the moves made), the focus moves to
the next one. Logged as `DEBRIEF` what 5 (log v4); the first dispatch score
stands.

## Logs (R-P033-10)

Settings → "Copy my last game": `gameDump()` JSON (build, per-round asked /
new / taught types, targets found, types taught at the quake, queued types,
skill, base64 log) to the clipboard with a visible textarea fallback (the
artifact sandbox blocks downloads). `brace.last` is now also saved when the
reveal opens. `node scripts/brace-log-inspect.mjs <file>` replays the log and
prints rounds, taught types, every failed building's features as spotted /
missed / new, and braced buildings by band.
