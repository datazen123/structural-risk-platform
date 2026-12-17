# Design note: ideal-route and dispatch debriefs, Spot to 100% (v0.4.0)

Owner prompt P032 (`requirements/requirements.md`). Standing rule:
[`ux-principles.md`](ux-principles.md) ("show, don't tell").

## Goals

1. After Evacuate, show the ideal route per neighbourhood and point at the
   first place the player's route went wrong. Let them redraw it.
2. After Dispatch, show where each misplaced group or truck should have gone,
   with an arrow, and why at a glance (icons, not sentences). Let them retry.
3. Spot rounds can always reach 100%: more time, untimed practice, or "show me".

Non-goals: changing scores after the fact (retries are practice; the first
result stands and both are logged), new hazards, new sim rules.

## Route debrief

**What "ideal" means.** The plan (one route per neighbourhood) that gets the
most people to open space within the 10-minute flow sim, ties broken by
everyone out soonest, then fewest metres. It is computed by `idealRoutes(d,
outcome, playerRoutes)` in `src/evac.js`, in the same integer flow sim that
scored the player, so it accounts for closed streets, narrow streets (1.2
people/s vs 3 on wide ones), streets shared between routes, and open spaces
that fill up and turn people away.

**Search.** Candidates per neighbourhood are every simple path a player could
draw (corner to corner, stopping at the first open-space corner it reaches),
at most 4 streets longer than the shortest. When the joint product is at most
4096 plans the search is exhaustive; otherwise the best 6 per neighbourhood
are searched jointly plus coordinate descent over all candidates from the best
joint plan and from the player's plan. The player's own plan is always
evaluated, so ideal ≥ player by construction. Measured: 23 ms average, 168 ms
worst over 40 districts in Node (a phone is perhaps 4x slower; computed once).

**Pointing.** `divergence()` in `src/debrief.js` walks both routes from the
meeting point and stops at the first corner where they part. The cue there is
one of: `Start here` (no route drawn), `Narrow = slow` (the player's next
street is narrower than the ideal's), `Space full` (the player's open space
turned people away and the ideal uses the other), `Turn here` (otherwise),
`Ideal route!` (identical) or `As good as ideal` (different route, same people
safe).

**On screen.** A card deck (the reveal deck, reused): an overview card (You
→ Ideal bars, per neighbourhood ticks) and one card per neighbourhood (two
bars, a cue tag, ≤ 8 words, Try again). The map shows the player's route in
the neighbourhood colour, the ideal as a glowing animated dashed ghost on top,
and a pointing hand with the cue at the divergence corner. Under reduced
motion the ghost is static and the hand does not bob.

**Try again.** Redraw that neighbourhood with the ghost and pointer still
shown. The result (that route, with the other routes as drawn) is scored in
the same sim and logged as `ROUTE_TRY`; the evacuation result does not change.

## Dispatch debrief

The exact solver already knows the optimum. With `solve(sc, prefer)` it now
returns, among all optimal plans, the one that keeps the most of the player's
own choices, so the debrief moves only what must move. `triageDebrief()` lists
exactly the tokens whose destination differs, each with the reason at its
original destination (⏱ late, ⚡/💧 missing, no bed, cut off, wrong place,
stayed behind).

On screen: a "You 82 → Best 100" bar; each misplaced pin gets a red ring and
an arrow to a dashed slot at the right destination, where the hand points;
one small card per move (icon, from → to, why icon) steps through them. "Show
best" replays the ideal: pins fly to their ideal places. "Try again" reopens
the dispatch with the hints pulsing (`REDO`); the first score stands and every
attempt is logged.

## Spot to 100%

When a round's timer ends, or the player taps End round, with targets still
unfound, a small card with a progress ring ("3 / 5 · 60%") offers:

| Option | Event | Then | Skill evidence per find |
|---|---|---|---|
| +30 s | `EXTEND 1` | the clock gets 30 s more (repeatable) | 45 at half weight |
| Keep looking | `EXTEND 2` | no clock; labels marked practice | 40 at quarter weight |
| Show me | `EXTEND 3` | the camera flies to each remaining one in turn (`showCam`), a hand and the feature icon pulse; the player taps it to confirm (`HINT why 3`) | 0 at full weight (the miss it was) |
| End round | `END_ROUND` | as before | misses: 0 at full weight |

For comparison: an in-time unaided find scores 50–100 by search time at full
weight, a hinted in-time find 60 at half weight (v0.2.0). So help never rates
higher than finding it alone, and "show me" never rates higher than letting
the timer run out. Pace (fast/fine/struggled) uses in-time finds only. Wrong
taps during practice or show-me are not counted. Labels found after the timer
carry `mode` in the log and `assist` / `practice` in the COCO export.

`showCam(d, fid, aspect)` (`src/adapt.js`) is a close camera on the feature
from its street front; a unit test checks that every feature of 200 districts
is tappable from it, at two phone aspects, through the quantised log path.

## Telemetry (log version 3)

| Kind | Name | Payload |
|---|---|---|
| 15 | ROUTE_TRY | hood, space, n, node×n |
| 16 | DEBRIEF | what (0 route overview, 1 route card, 2 dispatch overview, 3 dispatch card, 4 show best), index |
| 17 | REDO | — |
| 18 | EXTEND | mode (1 +30 s, 2 practice, 3 show me) |

Versions 0–2 still decode; replay stays exact.
