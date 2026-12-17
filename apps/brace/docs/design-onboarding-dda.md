# Brace v0.2.0 — Onboarding and adaptive difficulty (Spot stage)

Status: brace-v0.2.0, 2026-12-16. Requirement: P030. Code: `src/adapt.js` (pure), `src/game.js` (events),
`src/main.js` (client). Tests: `test/logic.test.mjs`, `test/browser.test.mjs`.

## 1. Problem and goals

v0.1.0 opened Spot with five risk types, 20 targets, the whole district and a
90 s clock. The owner rated that "5/5 difficulty" and asked for a first level of
15–20 s at about 1/5, hints that flash an example, and difficulty that adapts
to the player's skill as it is detected.

Goals:

1. Teach one thing at a time, by showing.
2. Keep the player in the flow channel.
3. Adapt quietly: only 5 level pips are visible, and nothing punishes.
4. Every decision replays from the log, and the pure functions are shared with HD.

## 2. Research basis

- **One mechanic at a time.** Nintendo structures Super Mario 3D Land levels as
  kishōtenketsu: introduce, develop, twist, conclude [1][2]. Each round adds at
  most one new risk type and mixes it with the types already learned.
- **Show, and playtest.** Valve tested Portal's tutorials by watching players
  [3][4]. Our hint is a flashed example rather than text.
- **The flow channel.** Flow needs challenge matched to skill [5]. Chen argues
  that adaptation should be invisible or chosen by the player [6].
- **Hidden DDA.** Resident Evil 4 has a hidden difficulty rank, and Left 4
  Dead's AI Director paces play from estimated stress [7][8]. Hunicke warns
  against rubber-banding that players can see [9]. We show only a level.
- **Hidden-object hints.** Free recharging hints, auto-hints after inactivity,
  no failure state [10][11].
- **Skill estimation.** Knowledge tracing [12] or, simpler, Elo [13], as at
  Duolingo [14][15]. A larger early K stands in for Glicko's uncertainty [16].

## 3. Player-facing behaviour

**Round 1 (tutorial, level 1, about 1/5).** Only the **Soft storey** tool is
shown, with "4 more risk types unlock as you play" below it. The coach says
"Find open ground floors on thin columns". A low, close camera frames 2–3 soft
storeys on one street front, within 60 m. One pulses for 1.2 s with a "Like
this" tag (a static ring under reduced motion). The timer is 45 s, but the
round ends on the last find with a check, stars and the level.

**Why soft storey first.** In this renderer it is the most legible type: a
near-black void with column posts against light facades, which reads as
"missing wall" without knowing the term. It is also the most common type
(median 5 per district), so a close frame of 2–3 usually exists, and it is
the heaviest P-154 item (weight 25). It shows only from its open side, so
the planner frames soft storeys on one street front and faces the camera to it.

**Teaching order:** soft storey → parapet/sign (a gold band, visible from any
angle) → roof mass (lowest weight) → added storey (a subtle tone cue) →
pounding (you have to compare two buildings).

**Later rounds (≈20–40 s).** A new type gets its own flash and a "NEW" coach pill,
then the player hunts its second instance unaided. Types already learned are
mixed in, weakest first (spaced practice). From round 3 the result card offers
**Continue to the block** (Score, Route, Triage, unchanged); Settings has **Skip
to the block** and **Reset training**. **Level 5** is v0.1.0's full hunt: every type,
every remaining feature, 90 s.

## 4. Skill model

State (15 bytes): `level` 1–5, `intro` (taught types bitmask), `rounds`,
`assist` 0–3, `pace` (last round: 0 struggled, 1 fine, 2 fast), and per type a
rating `r[k]` 0–255 and an observation count `n[k]`.

Per observation on type k, after a round at level L:

```
D = 20 + 20·L                         round difficulty
E = clamp(50 + (r − D)/2, 5, 95)      expected score
K = 40 if n < 4 else 24               (halved for wrong taps and hinted finds)
r ← clamp(r + K·(o − E)/100, 0, 255)  integer arithmetic only
```

Observed score `o`: an unaided find after a search gap g (deciseconds since the
previous find) scores `clamp(100 − (g − 40)·50/160, 50, 100)`, so 100 for 4 s or
less and 50 for 20 s or more. A hinted find scores 60 at half weight. A missed
target scores 0. A wrong or empty tap scores 0 at half weight. A newly taught
type starts at `max(50, mean − 16)`, which gives some transfer from the others.

**Finds after the timer (v0.4.0, P032).** A round can go on past its timer
(`EXTEND`): +30 s, untimed practice, or "show me". Those finds are weaker
evidence (`EVIDENCE` in `src/adapt.js`; full note in
[`design-ideal-debrief.md`](design-ideal-debrief.md)):

| How it was found | o | weight |
|---|---|---|
| in time, unaided | 50–100 by search gap | full |
| in time, hinted | 60 | half |
| +30 s | 45 | half |
| keep looking (practice) | 40 | quarter |
| show me | 0 | full (the miss it was) |
| never | 0 | full |

Help never rates higher than finding it alone, and "show me" rates exactly like
letting the timer run out. Pace uses in-time finds only; wrong taps during
practice or show-me are not counted.

**Level.** S is the mean r over taught types. The target level is the highest L
with S ≥ {0, 58, 76, 94, 112}. It is capped at taught types + 1, and level 5
needs all five types. The level moves at most ±1 per round. It goes up only if
the round went fine, and down only when S falls 16 below the current
threshold (hysteresis).

**Introduction gate.** No types taught → tutorial. Otherwise, if min r ≥ 76 and
the last round was fast, teach 2 types. If min r ≥ 50 and the last round was
fine, teach 1. Otherwise teach 0, and `assist` rises.

## 5. Tuning table (`LEVELS`)

| Level | Targets | Frame radius | Off-target cap | Timer | Idle hint | Wrong taps → hint | Auto-hints | Learned types mixed |
|---|---|---|---|---|---|---|---|---|
| 1 | 3 (tutorial 2–3) | 40 m | 1 | 45 s | 6 s | 2 | 3 | 1 |
| 2 | 4 | 60 m | 2 | 50 s | 8 s | 2 | 2 | 2 |
| 3 | 5 | 85 m | 4 | 55 s | 10 s | 3 | 2 | 3 |
| 4 | 6 | 120 m | 8 | 60 s | 15 s | 3 | 1 | 4 |
| 5 | all | district | any | 90 s | 20 s | 4 | 1 | all |

Each assist step: −1 target (min 2), +10 s timer, −2 s idle hint (min 4 s), +1 auto-hint.

**Planner** (`planRound`). It scores candidate clusters of unfound targets of the
active types. Cost = 3 per metre of span + a penalty per missing target (90 in
the tutorial, 240 after) + 25 per off-target feature over the cap + 4 per metre
over the frame radius. It must include every new type, with two of each where
possible: one is flashed and one is found unaided. A review round needs at least two
targets.

**Sizing the tutorial.** The first-timer model (`firstTimerSeconds`) is an
assumption, not a measurement: 3 s to read the coach line, 1.2 s per flash, 2 s
to tap a flashed target, and otherwise 3.5 s + 1 s per 25 m of radius + 1 s per
off-target feature. `tutorialSeed` advances a first-timer's district seed until
the frame is at most 60 m and the model is at most 20 s (about half of
districts qualify). Over 200 districts the model gives a median of 12 s and a
maximum of 19 s. Real first-timers are likely slower, which is the margin for 15–20 s.

`node apps/brace/test/players.mjs` prints the synthetic players' trajectories.

## 6. Telemetry

Header version 1 (v0 logs still decode). New events:

- `ROUND` (kind 11): the 11-byte config plus the 15-byte skill snapshot used to
  make it.
- `HINT` (12): `fid`, `why` (0 = flash for a new type, 1 = idle, 2 = wrong taps).
- `END_ROUND` (13): `why` (1 = timeout, 2 = player).

`Game.roundReport(i)` rebuilds a round's evidence from the log. A test
re-derives every config and snapshot from a replayed log.

**Hinted labels.** Labels and COCO annotations carry `hinted: true` when the game
showed that feature first. Any future use of labels as training signal should
weight these lower, or drop them, because they measure following a hint, not
spotting.

Skill persists in `localStorage['brace.skill']` (try/catch; bad data → fresh skill).

## 7. Test plan and known gaps

- **Unit tests:**
  - Tutorial: 1 type, 2–3 targets, ≤ 20 s modelled.
  - Expert reaches level 4+ in 6 rounds; novice stays at level 2 or below as hints rise.
  - New types per round: at most +1 (average) or +2 (fast).
  - Configs and skill updates re-derive from the log; storage round-trips.
  - Labels are gated; full sessions and v0 logs replay.
- **Browser tests (Chromium):**
  - Tutorial under 20 s of game time; the flash comes and goes; static outline with reduced motion.
  - Round 2 brings a new type.
  - Expert reaches level 4+ and keeps it after a reload; novice stays at level 2 or below.
  - Layout at 390×844 and 360×800.
- **Still needed:** real-phone playtests with first-timers.

Known gaps:

- The first-timer model and every threshold are tuned only on synthetic
  players [UNVERIFIED].
- A district can run out of a type, so some rounds have fewer targets than the
  config asks for.
- Distractors are the off-target features already in the district; there are
  no purpose-built near-miss decoys.
- Ratings are per type only, not per view.

## Sources

1. Game Developer, Super Mario 3D Land kishōtenketsu level structure — https://gamedeveloper.com/design/lessons-from-suzy-cube-level-design-breakdown ; Hayashida, Wikipedia — https://en.wikipedia.org/wiki/Koichi_Hayashida
2. Kotaku, "How drawing comics helped Shigeru Miyamoto make great Mario levels" — https://kotaku.com/how-drawing-comics-helped-shigeru-miyamoto-make-great-m-5901805
3. Valve, GDC 2008 Portal post-mortem — https://cdn.fastly.steamstatic.com/apps/valve/2008/GDC2008_PortalPostMortem.pdf
4. M. Ambinder, "Valve's Approach to Playtesting", GDC 2009 — https://cdn.fastly.steamstatic.com/apps/valve/2009/GDC2009_ValvesApproachToPlaytesting.pdf
5. Flow (psychology) — https://en.wikipedia.org/wiki/Flow_(psychology)
6. J. Chen, "Flow in Games" — https://www.jenovachen.com/flowingames/Flow_in_games_final.pdf
7. Dynamic game difficulty balancing (RE4 difficulty rank) — https://en.wikipedia.org/wiki/Dynamic_game_difficulty_balancing
8. M. Booth, "The AI Systems of Left 4 Dead", 2009 — https://cdn.fastly.steamstatic.com/apps/valve/2009/ai_systems_of_l4d_mike_booth.pdf
9. R. Hunicke, "The case for dynamic difficulty adjustment in games", ACE 2005 — https://doi.org/10.1145/1178477.1178573
10. Hint system (auto-hint after inactivity) — https://tvtropes.org/pmwiki/pmwiki.php/Main/HintSystem
11. Azur Games, Hidden Objects 2 (no timer) — https://www.pocketgamer.biz/how-azur-games-increased-retention-and-doubled-revenue-with-hidden-objects-2
12. Corbett & Anderson, "Knowledge tracing", UMUAI 1994 — https://doi.org/10.1007/BF01099821
13. R. Pelánek, "Applications of the Elo rating system in adaptive educational systems", 2016 — https://doi.org/10.1016/j.compedu.2016.03.017
14. Settles & Meeder, "A Trainable Spaced Repetition Model for Language Learning", ACL 2016 — https://aclanthology.org/P16-1174/
15. Duolingo, "Birdbrain" — https://blog.duolingo.com/learning-how-to-help-you-learn-introducing-birdbrain/
16. M. Glickman, Glicko — http://www.glicko.net/glicko.html
