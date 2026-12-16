# Structural Risk Platform — an open working repository

**Buildings do not become dangerous on the day of the earthquake.** They become
dangerous slowly, in public, through changes anyone can see from the street:
air-conditioning plant added to roofs, balconies enclosed, informal storeys
stacked on top, and above all ground-floor walls removed to open a shopfront —
the soft-storey conversion that is among the most reliable predictors of
collapse there is.

Almost nobody watches for those changes continuously. This project is an attempt
to, and to pair that with a second, smaller effort: measuring how people actually
search a collapsed building, so the robots that will do it have something to
learn from.

> **Status: research and early prototype.** The only deployed piece is a
> playable game prototype. Whether skill shown in it transfers to piloting a
> real drone is **unproven**; that is the research question, not a premise.
> The building interiors in the game are **simulated**: our research found no
> open dataset of real post-collapse interiors (`research/R1-regions.md` §3.1).
> 1 of 18 links in the two chains below is demonstrated end-to-end. We would
> rather you learn that from a status board than discover it in a meeting.

| | |
|---|---|
| **Play it (3D prototype)** | https://rubble-run.pages.dev |
| **Live status board** | https://claude.ai/code/artifact/20e77c3e-b873-4c65-9ee4-54bab0d18742 |
| **2D prototype (earlier build)** | https://claude.ai/code/artifact/e8c9dc11-43e6-47d9-9c4c-d530d7bfc020 |

---

## What is actually here

**Two research programmes**, both complete, both sourced, with unverified claims
left marked as unverified:

- `research/R1`–`R6` — disaster regions and mortality, device and network
  reality in low-connectivity markets, deployed SAR robotics, pilot-skill
  metrics, the institutional landscape, and addressable attention.
- `research/V1`–`V8` — certification, airspace law, ML assurance, the survey
  regime, procurement, operator qualification, cascade-region legality, and a
  requirements matrix across jurisdictions.
- Start with `research/00-summary.md` and `research/V0-summary.md`. Each ends
  with a list of everything the findings **contradicted** in our own documents.

**A working prototype, in two renderers over one shared simulation.**
`apps/game3d/` is the 3D client deployed at https://rubble-run.pages.dev (Canvas
2D perspective projection, no WebGL; ADR-008). `apps/game/` is the original
top-down 2D client, which also holds the shared sim, level generator, input and
telemetry code. Zero dependencies, no compile step, offline after first load.
Measured 2026-12-16 by `scripts/test.sh`: 3D single-file bundle 18.6 KB gzipped,
2D 16.3 KB; a first visit to the deployed 3D site fetches about 56 KB gzipped
including icons. It is built for cheap Android hardware because the people we
most want playing it are on cheap Android hardware, but it has **not yet been
measured on real low-end devices** — figures so far are desktop emulation.

Runs stay on the player's device: the game records its input stream locally
and uploads nothing. There is no upload path yet.

**A decision record** — `docs/decisions/`. Nine ADRs (three still proposed), each with the
alternatives that were rejected and why. Several were overturned by research;
those are amended in place rather than quietly deleted.

## The two chains

**Prevention — the primary half.** Passive imagery re-runs a structural
screening estimate whenever a building visibly changes. Continuous integration
for the built environment.

```
imagery (satellite · street · CCTV · phone · drone)
  → building identification → change detection
  → risk signature: mass, stiffness, eccentricity
  → screening estimate + uncertainty → prioritised inspection queue
  → engineer verification → owner guidance, retrofit or enforcement
```

It moves **in both directions**. Replacing a heavy clay-tile roof with light
sheeting removes mass where it does most harm; external bracing, an added shear
wall, or simply placing new roof plant symmetrically all reduce vulnerability.
That matters strategically, not just technically: a platform that only names
dangerous buildings is an accusation, and accusations get buried. One that shows
an owner how the money they are already spending could brace their building is
a service.

**Response — the second half.** Human pilots still beat autonomous systems at
improvising through cluttered, partially-collapsed space. That skill is
abundant, unmeasured, and currently spent entirely on entertainment.

```
collapse topography → procedural level → played session
  → kinematic telemetry → skill metrics → navigation strategy prior
  → policy inside a certified safety envelope → benchmark → partner-operated platform
```

The halves are one system: the observatory produces the inspection queue, and
the drone and its operator are how inspection happens.

## Things we think we have got wrong

Kept current, and the section most worth reading first.

- **Imagery may not see what matters.** Soft-storey conversion is invisible from
  directly overhead; roof-mounted mass is invisible from the street. We have not
  yet mapped our own blind spots.
- **"Added mass is bad" is wrong often enough to discredit us.** Extra mass at
  height lengthens a building's period, which can move it off the site's
  spectral peak or onto it. On soft soil the same change that helps elsewhere
  hurts.
- **Representativeness may be unfixable.** EASA DM-13-2 asks whether training
  data resembles the real input state space. Finger inputs to a phone game are
  not a rotorcraft in rubble, and no dataset size repairs that.
- **Accuracy is not adoption.** A correct risk estimate does not act on itself,
  and everyone who must act on it bears a cost. Retrofit ordinances in wealthy,
  well-governed cities took decades for exactly this reason.
- **Transfer is unproven.** Pilots beat gamers on some teleoperation tasks;
  gamers beat non-gamers on a few robotic-sim metrics. The literature is
  genuinely inconsistent. We treat transfer as our research question, not our
  premise.
- **No open corpus of post-collapse interior void geometry exists anywhere.**
  Our voids are simulated. Every document has to say so.

## Where help would matter most

1. **A city willing to be watched** — one district, one municipality, one
   insurer. Somewhere our risk scores can meet an engineer who knows the streets.
2. **Paired before-and-after damage data** — buildings recorded before an
   earthquake and after. Without the pairing a risk score is an opinion.
3. **Structural engineers who will tell us we are wrong** — especially about
   which risk factors are genuinely visible in imagery.
4. **Post-collapse interior void geometry** — scans, photogrammetry, as-built
   void surveys. One real building unblocks the most-blocked front.
5. **A Japanese disaster-response partner** — we can never legally be the drone
   operator; a standing 防災協定 is the airspace route and the data access at once.
6. **Anyone who tried this and failed** — retrofit ordinances, public risk
   registers, imagery-based screening. If it died politically rather than
   technically, that is what we most need to hear.
7. **Retrofit costs a shop would actually pay**, and **whether an insurer will
   underwrite an operation using a learned navigation component** — possibly the
   sharpest practical gate of all, and nobody appears to have asked.

Open an issue, or use the contact form on the status board.

## Repository map

| Path | Holds |
|---|---|
| `docs/` | Vision, architecture, constraints, glossary, science base |
| `docs/decisions/` | ADRs — the record of *why*, including rejected alternatives |
| `research/` | Both research programmes, sourced, `[UNVERIFIED]` marked |
| `sessions/` | Work decomposition, and `HANDOFF.md` — the running log |
| `apps/game3d/` | The 3D client (deployed) |
| `apps/game/` | The 2D client, and the shared sim, level, input and telemetry modules |
| `packages/contract/` | Replay-fidelity probe and tests for the telemetry contract |
| `requirements/` | Requirement IDs that decisions cite back to |
| `sources/` | Source material this project was built from |

## Running the prototype

```bash
cd apps && python3 -m http.server 8799
#  3D → http://localhost:8799/game3d/     2D → http://localhost:8799/game/
```

Serve `apps/`, not `apps/game3d/`: the 3D client imports the shared sim from
`../game/src/`. No install, no compile step, no dependencies.
`scripts/bundle-game.py` and `scripts/bundle-game3d.py` produce single-file
versions for artifact publishing.

Tests: `./scripts/test.sh` runs the logic and replay suites, the payload
budgets, layout checks and, if Playwright is installed, the 3D browser suite.

## Deploying

`scripts/build-pages.sh` assembles `dist/` for Cloudflare Pages: the 3D client
at the root, the shared modules at `/game/src/`, icons, social image,
`robots.txt`, and `_headers` (content-security policy and other security
headers). It copies files and stamps the commit into the service-worker cache
name; it does not compile anything (ADR-007). Then, with Wrangler logged in to
the owning Cloudflare account:

```bash
./scripts/test.sh && ./scripts/build-pages.sh
npx wrangler pages deploy dist --project-name rubble-run --branch main
```

The project name `rubble-run` is inferred from the live hostname; confirm it in
the Cloudflare dashboard before the first deploy from this script.

## Conventions we hold ourselves to

- Every claim aimed at an expert audience cites a source in `research/`.
  Unverified assertions stay marked `[UNVERIFIED]` all the way through. We do
  not launder them into facts.
- Every arrow in both chains carries an evidence status: demonstrated, partial,
  or not yet built.
- Where a standard exists, we report in its terms and say *modelled on*, never
  *compliant with*, until we have actually been assessed.
- Decisions are superseded, not deleted.

## Licence

**Code: MIT** (`LICENSE`), covering `apps/`, `packages/` and `scripts/`. This
was set as a default on 2026-12-16 so the code can be reused; the owner chose
it and can change it for future versions. Documentation and research text are
not yet under a separate licence, so default copyright applies to them until
the owner decides (a CC BY 4.0 note is intended for the telemetry specification
once it is published).
