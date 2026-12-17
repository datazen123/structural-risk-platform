# Requirements log (public)

Every requirement this project acts on, with a stable ID. Decisions in
`docs/decisions/` cite these IDs, so any design choice can be traced back to the
need that produced it.

The raw source messages are kept privately and are not published; what follows is
the extracted requirement set, which is what the repository actually builds
against. A few entries reference discussions that were resolved by research —
`research/00-summary.md` and `research/V0-summary.md` carry those conclusions.

---

---

## P001 — 2026-09-08 — Initial project direction

- R-P001-1 Context-window management + decomposition into individual Claude Code
  sessions is the *first* deliverable. → `sessions/README.md`
- R-P001-2 CI/CD for an MVP, rapidly. → S07
- R-P001-3 Component 1: a game that is playable, engaging, **entertaining** —
  and feeds the CI/CD. Fun is a requirement, not a nice-to-have. → S03
- R-P001-4 Component 2: presentable to investors, authorities, researchers, and
  IDRM agencies — must *show how* the data is gathered. → S10
- R-P001-5 Harvest "natural ingenuity": reflexes, split-second decisions,
  nimbleness, dexterity, hand-eye coordination. → S08
- R-P001-6 Consider **all** metrics used to rank top-tier ("TOP GUN") pilots.
  User flagged this as deliberately extreme and wants breadth. → S08 / R4
- R-P001-7 Targets are drones, robots and other devices, piloted by humans
  fully **or hybrid-autonomously**. → S09 / R3
- R-P001-8 Two mission classes: SAR (reactive) **and** risk-assessment surveys
  (preventative). *Preventative surveys are currently under-served in the docs —
  carry into S03/S04 level design.*
- R-P001-9 Consider swarms, incl. sensor-enriched cockroaches / bio-cybernetic
  SAR, **if available**. Research first, don't assume. → R3
- R-P001-10 Conduct initial research first, to prioritize the most commonly
  used platforms. → S01
- R-P001-11 Geographic strategy: start where death tolls are highest, **or**
  cascade — begin in sensor-rich regions and transfer R&D, lessons learned,
  SOPs, methodologies and technologies as fast as possible to regions that
  severely lack disaster-sensing and response infrastructure. → ADR-003

---

## P002 — 2026-09-08 — Answers to scoping questions

- R-P002-1 Maximize tolerance for 2G/3G and old mobile devices. **This
  overrides the Unity/Unreal direction in `sources/`.** → C1, ADR-001
- R-P002-2 Explicit target geography for *reach*: Africa and other highly
  un-connected regions. → C1, R2
- R-P002-3 Rationale, in the user's words: younger people are usually trapped in
  poor geo-regions. Maximize reach to reach them. → `docs/00-vision.md`
- R-P002-4 Japan seeds the design, cascade is explicit in the design. → ADR-003
- R-P002-5 Scaffold before research. → S00 then S01

---

## P003 — 2026-09-08 — Track requirements

- R-P003-1 Maintain a verbatim log of all user prompts in a markdown file in a
  subfolder, so the user can track the requirements they have shared. →
  this file. Append every new prompt; never paraphrase, never edit prior
  entries, never delete.

---

## P004 — 2026-09-08 — Certification / testing / validation requirements

- R-P004-1 Identify **testing and validation** requirements for SAR drones. → S12
- R-P004-2 Identify the same for **risk-assessment / survey** drones — the
  preventative mission class, which has a *different* regime (structural
  assessment liability, professional sign-off) from emergency SAR. → S12
- R-P004-3 Cover **Japan and other regions**, consistent with the cascade
  strategy (ADR-003) — including cascade regions where the regime may be
  absent rather than merely different. → S12
- R-P004-4 Cover **both technical and non-technical** requirements/constraints.
  Non-technical explicitly in scope: procurement, liability, insurance,
  doctrine, certification, professional licensure, airspace authority.
- R-P004-5 User's framing: these constraints "could shape our research and
  approach greatly" — therefore this is **upstream, gating research**, run in
  parallel with S01, not a late compliance check. It is expected to generate
  new hard constraints (C6) and to reshape S03, S04 and S09.

---

## P005 — 2026-09-08 — Addressable population, growth, consent, alternate path, parallel execution

- R-P005-1 Use **authoritative org/NGO sources** (ITU, GSMA, UN, World Bank,
  Pew, DataReportal) to size the actual 2G-using population. → S01/R2
- R-P005-2 Estimate not just reachable population but **available attention** —
  how many of those users would plausibly try the game for even seconds or
  minutes. Addressable ≠ reachable. → S01/R6
- R-P005-3 Determine the **minimum session duration that yields useful
  harvestable data**. This is a design-driving number: if it is 30s, the game
  is designed around 30s runs, not 3-minute ones. → S01/R6 + S08
- R-P005-4 Evaluate **Instagram ads targeted at teens** (and social growth
  generally) as a spread/virality and traffic channel. → S13
- R-P005-5 Growth targeting (R-P005-4) must be reconciled with the minors' data
  position in ADR-004. Proceeding without verifiable parental consent was raised
  as an option and **not adopted**; the argument against it is mechanical rather
  than moral — unlawfully obtained data is inadmissible as a training-data source
  under EASA DM-06, so it could not serve the purpose it was proposed for.
  **Status: open pending S11 and legal review.** See ADR-004.
- R-P005-6 Identify X.com / LinkedIn / social accounts of the relevant
  authorities and communities, to **build in public** and invite reality-checks
  and guidance from them as the project develops. → S13
- R-P005-7 Consider creating YouTube and Instagram accounts for the project. → S13
- R-P005-8 **Alternate path in response to the airspace blocker:** build (or
  optimize what already exists as) a **training / simulator platform for real
  human helicopter pilots and currently-airborne, live-ready SAR and
  risk-assessment agencies.** → ADR-006, S14. *Potentially the strongest
  de-risking move proposed so far — it routes around airworthiness
  certification entirely.*
- R-P005-9 Run S01 and S12 in parallel as independent sub-agents on Opus 5.

---

## P006 — 2026-09-08 — Public sharing, code names, resume, new source

- R-P006-1 The Front Rose artifact must be publicly shareable. *Root cause was
  the `db` runtime capability, not the labels — a page holding stored data
  cannot be set to public. Resolved by republishing without `db`; scores are
  now updated by republishing instead of in-page editing.*
- R-P006-2 Keep public-facing naming and framing appropriate for an open
  audience. → applied to the artifact; codified in S13/G4 posture.
- R-P006-3 Resume and land the prior work — merge S01 and S12 research into the
  repo docs, ADRs and briefs.
- R-P006-4 Ingest `sources/source-synthesis-report.md` into the plan. →
  `docs/04-science-base.md`

---

## P007 — 2026-09-08 — Front Rose as a build-in-public beacon

- R-P007-1 Surface `sources/source-synthesis-report.md` in the Front Rose. →
  new "Sensor OED" front + the Evidence base panel.
- R-P007-2 Make the artifact attractive to **contributors** — it must invite
  participation, not just report status. → "Open calls" panel.
- R-P007-3 Gain public interest while becoming *more* readable and meaningful,
  not less. Honesty and legibility are the draw. → "The chain we have to prove"
  with per-link evidence labels; "Where we're probably wrong" panel.
- R-P007-4 It is the project's **build-in-public beacon/dashboard**. Treat it as
  the public face of S13 and keep it current as each session lands.

---

## P008 — 2026-09-08 — Working contact route on the beacon

- R-P008-1 The "leave a comment" call-to-action must be real, not decorative —
  either a working input or removed entirely.
- R-P008-2 All inbound contact routes to the user's address. *A published
  artifact cannot send mail or POST to an external service (CSP), and storing
  submissions needs the `db` capability, which blocks public sharing. Resolved
  with a mailto link + copyable address; the address is assembled in JS so it is
  absent from the page source, reducing harvesting.*
- R-P008-3 **Open item:** a project-specific alias is the durable replacement
  for a personal address on a public page. → S13

---

## P009 — 2026-09-08 — Hide the address, add a real send box

- R-P009-1 The email address must not be exposed anywhere on the public page.
  *Implemented: address is base64-encoded in the script and decoded only at send
  time. Verified zero email-pattern matches in the page source. This is
  obfuscation, not encryption — it defeats automated scraping, not a human
  reading the script.*
- R-P009-2 Provide a text box that sends messages to the user's email.
  *A published artifact cannot send mail: no mail capability, CSP blocks POST to
  any external service, and in-page storage (`db`) is mutually exclusive with
  public sharing. Implemented as a compose-and-hand-off form — structured fields
  build a mailto payload opened in the visitor's own mail client. Nothing is
  transmitted by the page and no third party sees the message.*
- R-P009-3 "Cybersecurity safe" is treated as a standing requirement for
  anything public-facing: no third-party form backends, no analytics SDKs, no
  stored visitor data, no plaintext contact details. Consistent with C4 rule 7.
- R-P009-4 **Open item for S13:** a self-hosted intake (Cloudflare Worker or a
  form the user owns) is the only way to hide the recipient from senders and to
  accept messages from visitors with no mail client configured.

---

## P010 — 2026-09-08 — Preventative primacy; the passive structural observatory

- R-P010-1 **Preventative measures are the more important half.** The thesis,
  the artifact and every front must reflect that primacy. Reactive SAR is no
  longer the headline. → `docs/00-vision.md`, Front Rose
- R-P010-2 Assessment must extend **beyond drones**: CCTV, any cameras,
  satellite imagery, street-level imagery — any passive observation source. The
  drone becomes one sensor among many, and not the primary one.
- R-P010-3 A **CI/CD for building structures**: a building's collapse-risk
  estimate updates continuously as the building visibly changes, the way a
  build pipeline re-runs on every commit.
- R-P010-4 Externally visible modifications are the signal: added air-
  conditioning plant and other roof/facade mass, changes to external appearance,
  upgrades and alterations — anything that makes a structure more or less prone
  to collapse.
- R-P010-5 Weave this through **all** fronts, not as a new isolated front.

---

## P011 — 2026-09-08 — Send button blocked by CSP

- R-P011-1 Fix the root cause, not the symptom.
  *Root cause: the form delivered via `window.location.href = "mailto:…"`. Inside
  the artifact's sandboxed iframe that is a frame navigation, which the
  `frame-src` CSP forbids, so the frame was replaced with the block page.
  Fixed by making Send a real `<a target="_blank" rel="noopener"  rebuilt on every input — a user click on an anchor opens a separate context
  and is not a frame navigation. Added a clipboard fallback that copies the
  recipient without ever rendering it, plus a manual-copy textarea if the
  clipboard API is blocked too.*
- R-P011-2 Standing rule for artifacts: **never navigate via script inside the
  artifact frame.** External protocols and links go through user-clicked
  anchors. Applies to any future artifact in this project.

---

## P012 — 2026-09-08 — Centre of gravity; risk signatures move both ways

- R-P012-1 **Centre of gravity is a first-class quantity.** The observatory's
  risk model is a mass-and-stiffness distribution, not a checklist of bad
  features. → S16/O3, `riskscore.v1.md`
- R-P012-2 **Risk signatures change continuously and in BOTH directions.** The
  earlier framing (visible change = added risk) was wrong by omission. Some
  owner-installed upgrades make a structure *more* earthquake-resistant.
- R-P012-3 Scope is **rural through urban**, not city building stock alone.
  Rural typologies (heavy-roof timber houses, unreinforced masonry, informal
  construction) have different signatures and different beneficial upgrades.
- R-P012-4 Research whether beneficial modifications are real and detectable.
  **Assessed viable, 2026-09-08** — well-established structural engineering with
  a documented Japanese example. → S16/O7
- R-P012-5 Strategic consequence: a system that can tell an owner their planned
  investment could also make the building safer is a **service**, not an
  accusation. This directly addresses the political failure mode in S16/O5.

---

## P013 — 2026-09-08 — Reframe the adoption problem; build the Reach Game

- R-P013-1 Avoid politically polarizing framing in public-facing material.
  Readers must not be distracted onto political corruption. *Reframed as
  "accuracy is not adoption" — the same substance, universal rather than
  accusatory, and more accurate given that retrofit-ordinance failures are well
  documented in wealthy, well-governed cities.*
- R-P013-2 **Standing editorial rule:** where a point can be made through
  incentives rather than through blame, make it through incentives.
- R-P013-3 Build the Reach Game MVP now; do prerequisite research only where
  genuinely needed. → S03, `apps/game/`

---

## P014 — 2026-09-08 — Survivor pickup gave no feedback

- R-P014-1 A survivor on another floor must be visually distinct from one on the
  current floor. *Root cause: off-floor survivors were drawn as a bright solid
  dot identical to an on-floor one, with only a tiny arrow glyph inside. Flying
  onto it correctly did nothing, and nothing explained why.*
- R-P014-2 Changing floors must never fail silently. *The climb control does
  nothing where the ceiling is solid, with no indication before or after.*
- R-P014-3 The player must always be told what to do next, in the game, not only
  in an intro screen they have already dismissed.
- R-P014-4 Instructions must cover: what a found survivor does, how to reach
  another floor, and what to do once all are found.
- R-P014-5 **Standing rule for the game:** any rule the sim enforces must be
  visible in the renderer. A silent constraint is a bug, not a difficulty.

---

## P015 — 2026-09-10 — Floor traversal must be one key, and instant

- R-P015-1 Changing floors must be **one key**, not a modifier combination.
  → `Space` (and one round on-screen button on touch).
- R-P015-2 It must be **instant — a single tap, no holding.**
  *Root cause: vertical movement was a continuous held climb at 0.58 floors per
  second, so a floor change needed ~1.7 s of holding with no visible change
  until the slice index flipped. It read as a broken control rather than a slow
  one. Replaced with a committed snap traverse: one tick of input commits the
  move and the sim drives it to completion in ~0.32 s.*
- R-P015-3 The game decides the useful direction; the player presses one
  control. Direction follows the nearest unfound survivor, falling back to
  whichever way is open. Still encoded on the existing lift axis, so the
  telemetry contract keeps its four axes.
- R-P015-4 The floor button is only shown when the move is actually available,
  so the control's presence is itself the availability signal.
- R-P015-5 Time budget is tight — prefer the change that removes friction over
  the change that adds expressiveness.

---

## P016 — 2026-09-10 — Mobile vertical control was undiscoverable

- R-P016-1 Vertical control on touch must be **discoverable without reading the
  intro**. *Root cause: `fb.hidden = !open` removed the floor button from the
  screen whenever no opening was above or below. Since the player is usually
  standing on solid floor, the control was absent most of the time and there
  was no way to learn it existed. The availability signal had eaten the
  discoverability signal.*
- R-P016-2 The control is now **always on screen during play**, dimmed and
  labelled `NO GAP` when unavailable, `UP`/`DOWN` when available.
- R-P016-3 Second touch path added: a firm flick up or down with the right
  thumb also changes floor, deadzoned at 0.6 so turning never triggers it.
- R-P016-4 **Pattern, third occurrence.** All three playtest defects have the
  same shape: the sim behaves correctly and the client communicates nothing
  about it (P014 off-floor survivors, P015 slow held climb, P016 hidden
  button). Treat "state the client hides" as this project's default bug.
  Generalises R-P014-5: *disabled and visible beats correct and absent.*

---

## P017 — 2026-09-11 — Deploy the game to the Front Rose

- R-P017-1 The reach game must be reachable from the Front Rose beacon.
- R-P017-2 Delivered as a **standalone artifact plus a prominent linked panel**
  on Front Rose rather than an inline embed. *Reason: the game captures touch
  and fills the viewport, which fights a scrolling status board; and a separate
  URL is independently shareable, which R-P005-4/P006 need. Inline embed
  remains available on request.*
- R-P017-3 Build path: the ES-module game is concatenated to a single
  dependency-free file for publication (`scratchpad/rubble-run.html`).
  `apps/game/` stays the source of truth; the bundle is a build artefact.
  **Both must be republished together or they drift.**

---

## P018 — 2026-09-14 — Mobile twin-stick control layout

- R-P018-1 **Left stick: yaw only.** Turn left / right. No translation.
- R-P018-2 **Right stick:** up = forward, down = reverse, left/right = strafe.
- R-P018-3 Both sticks are **on-screen and floating** — visible controls that
  jump to wherever the thumb lands.
- R-P018-4 **Floor-traverse button sits to the right of the right stick.**
- R-P018-5 *This inverts the previous mapping* (left was move, right was turn).
  The right-thumb flick for floor changes (R-P016-3) is removed: the right
  stick's vertical axis is now forward/reverse and would collide with it. The
  button is the only touch path for vertical, which is why R-P016-2 keeping it
  permanently visible matters more now, not less.
- R-P018-6 Touch-zone split moved from 50% to **42%** of viewport width. At 50%
  the right stick's own resting position fell in the left zone on a 360px
  phone, the most common Android width.


---

> Note, 2026-12-16: ADR-009 cites R-P024, but P019–P024 are not logged in this
> file. IDs below continue from P025 to avoid collision; the gap is unresolved.

## P025 — 2026-12-16 — Resume at S02

> Project P016: Structural risk + Rubble Run. Use branch main. Read CLAUDE.md, README.md and any HANDOFF file first. Next step: S02: freeze the telemetry contract. This repo is public: never commit personal or client data. Start by telling me in 3 short bullets where it stands, then do the smallest useful step on a new branch.

- R-P025-1 Next step is S02, the telemetry-contract freeze.
- R-P025-2 Repo is public: never commit personal or client data.
- R-P025-3 Work proceeds in small steps on a new branch.

## P026 — 2026-12-16 — Publication readiness and target game format

> Let’s start refining this and getting it ready  publication for how you say publishing and then so I wanna do some research on seeing which is a good target ME game or  that’s on social media that’s that everyone knows and then use that type of   make some type of puzzle game or use this as the backend and then see which ways it’s gonna be actually optimal for the ultimate mission of this one as well as the Pacific guardian mission as well

- R-P026-1 Prepare the project for publication.
- R-P026-2 Research which widely known game format or meme game on social media
  would make a good target surface, possibly a puzzle game, with this project
  as the backend (consistent with ADR-009).
- R-P026-3 Assess which option best serves this project's mission and the
  "Pacific Guardian" mission. *Pacific Guardian is not defined anywhere in
  this repo; awaiting definition from the user.*

## P027 — 2026-12-16 — Fix every review finding to a publication standard

> Address / fix all findings
> Make things accurate and fine, major media company, or like a major authority would refine it

- R-P027-1 Fix every finding from the 2026-12-16 review, verifying each first;
  a finding that proves wrong is reported, not "fixed".
- R-P027-2 Public copy meets the standard of a major newsroom or public
  authority: every claim accurate, sourced or marked `[UNVERIFIED]`, plain and
  neutral wording, nothing overstated.
- R-P027-3 Shipped clients step the sim on exactly the input they record (R5);
  the replay `test.todo` becomes a real test of the shipped path.
- R-P027-4 game3d gets a working service worker and real app icons.
- R-P027-5 Public pages drop internal codenames, say interiors are simulated,
  describe controls accurately, and state that runs stay on the device.
- R-P027-6 Code gets a licence (MIT chosen as a default the owner can change).
- R-P027-7 Social/search metadata and an honest preview image.
- R-P027-8 CI covers game3d: payload budget, layout invariant, replay tests.
- R-P027-9 Deployment to Cloudflare Pages is reproducible from the repo.
- R-P027-10 Accessibility: zoom allowed, real pause, reduced motion, live
  announcements, labelled canvas.
- R-P027-11 3D browser tests at phone sizes.
- R-P027-12 ADR-008 records the 3D renderer decision already made.
- R-P027-13 Cross-engine determinism and rubble legibility (D3) are recorded
  as open, not overreached.

> Note, 2026-12-16: P019–P024 are still absent from this file (confirmed by
> search; ADR-009 cites R-P024). They are not reconstructed here because the
> raw prompts are not in this repository. The private verbatim log
> `requirements/user-prompts.md` is gitignored (S00e) and was not present in
> this working copy, so P027 is recorded here only.

## P028 — 2026-12-16 — A preventative game on the same engine

> Okay, so for rubble rum. I want to actually see what type of preventative things, preventative games that we could make. So Rubble Run is gonna be reactive, reacting to the disaster, how to find people inside of a rubble. But using this 3D engine and everything. Can we do something where we create some pet, um, 3D puzzle game, or the puzzle game, where, uh, There's, it's maybe doing something to prevent, doing something to prevent injury and death from an earthquake or flood. So, for example, the person playing the game, they might be like looking for things and they'll be improving the computer vision, um, algorithms, for example, um, for identifying structural risk inside of a district inside of an area of a high risk arctic area, for example. So if they identify some air conditioning or some type of, um, uh, constructural or, uh, e-designing, uh, makes the building more of a structural risk. then you can kind of rate and score the risk of that building. And then accordingly, if there's a change in risk to that structure, the building, the block, the neighborhood, et cetera. based on the heat rate, you can, uh, You can then identify the ideal evacuation routes for massive populations also. Maybe if there's something like a game like organize the sheep in a farm, you might be able to help out to prioritize emergency rooms and hospitals, people inside of intensive care units and surgery rooms, et cetera, so that they get priority care or maybe they have some type of measures to protect them in the event of an earthquake or a flood. And then that also will help you route and plan when roads go out and you have to like get resources to certain areas, food, water, essentially, survival essentials. So and we need to find a game that can actually do this, right? And remember, the concept of rubble run is to be a backend game. So it's the, it is the engine, and we can put any type of skin or shell on top of it. So, for example, in rubber run. This is, again, the reactive version in rubble run. you could put the skin of a forest over it, and then you are, and then you have an avatar, which is searching for treasures, you're doing like a treasure hunt, across some natural, beautiful landscape, but actually, when you're finding the treasure within a limited amount of time, throughout the obstacle course, you're actually navigating, say, the NOTO area in Japan or some other high risk earthquake or disaster or flood zone area, that could be any physical terrain that could be modeled, like some places in Indonesia or Taiwan or San Andreas, et cetera. And then, so you make that actual physical 3D layout, but then you put a skin on top of it so that it looks like, for example, some type of trees and elves and your dragons, and it becomes more, you can type it to a more friendlier demographic. So it doesn't have to be scientific. The game doesn't have to be scientific, right? Okay, so, um, gonna have to do a round of investigation. What types of games are out there? Or what types of 3D maps are public knowledge? that we need to be able to get access to access to that so that we can fit it hopefully as close as possible within that very lightweight progressive web app that can play on an old phone. If we need to increase the spec, I do want to see maybe it could be like a multifaceted launch. So there could be a higher end version. that will be due for educational purposes of recruiting. And in the beginning, maybe we do not have to, uh, recruit in advance to down to like, tier thing, developing countries. We can, we can launch into tier one and tier 2 countries where they're going to likely have a new phone and then, and another thing is we need to also map pair with, or at least get some expertise, make grabs on how to sell the game on these how to make the game. Due to the company for the marketing. So if I need to build in public, that might be something that I might do, even if it's revealing my face. So getting on X, getting on Reddit and getting on Facebook and then getting on social media, showing the game what it is and what it does, right? It's a game. It's a game for good. And so, um, maybe that is going to be kind of the branding position in the marketing position for the the app studio, which does rubble run and also whatever, I'm not sure the name, but you propose the best name for the, for its, um, its counterpart, which is uh, prevented to a preventative game, right? Which, I think, the preventative game should have a much higher priority, um, so that we actually can save injury and we can lossify. So based on that, build the next prototype, even if you cannot identify, uh, the physical 3D coordinates and really maps of real places, at least get a minimum viable product that, um, as soon as possible within your development and engineering and quality insurance, uh, LOP in your in your loop. So go ahead and take an initial pass. On that, and then update the, um, update the publishing, the published prep, uh, Pacific Guardian, Rubble Rum. That's my updates and feedback for now.

- R-P028-1 Build a preventative puzzle game on the Rubble Run engine approach
  (3D, lightweight PWA) that helps prevent injury and death from earthquakes
  or floods. It takes priority over the reactive game (consistent with P010).
- R-P028-2 Players look for building features that raise structural risk
  (e.g. rooftop air-conditioning and tanks, risky added construction or
  design) in a district; their finds are framed as labels that could improve
  computer-vision screening.
- R-P028-3 Found features rate and score a building's risk; risk aggregates to
  block and neighbourhood; a change to a building changes the score (heat map).
- R-P028-4 From the risk picture, identify evacuation routes for large
  populations.
- R-P028-5 A "organise the sheep on a farm" style puzzle prioritises hospital
  patients (ICU, surgery and similar) and routes resources (food, water,
  survival essentials) when roads are out.
- R-P028-6 The engine is a backend: any skin can sit on top (e.g. a friendly
  forest/fantasy skin over a physically modelled hazard zone such as Noto,
  Indonesia, Taiwan or San Andreas). The game need not look scientific.
- R-P028-7 Research which games exist and which public 3D maps can be used,
  fitting as closely as possible into a PWA that runs on an old phone.
- R-P028-8 Consider a multi-tier launch: a higher-spec version for education
  and recruiting; launch first in tier-1/tier-2 countries (newer phones).
- R-P028-9 Marketing and build-in-public: X, Reddit, Facebook and other social
  media; positioning as "a game for good" for the studio behind Rubble Run.
- R-P028-10 Propose the best name for the preventative counterpart.
- R-P028-11 Build an MVP now, even without real 3D coordinates, through a
  development, engineering and QA loop.
- R-P028-12 Update the publishing prep (Pacific Guardian, Rubble Run).

> Note, 2026-12-16: R-P028-1..6 and -11 are built in `apps/brace/` (S18).
> R-P028-7 (research) and R-P028-12 (publishing prep) were handled outside this
> build session. "Brace" is a working name only: it collides with the CDC's
> BRACE framework and an existing "Learn to Brace" app (R-P028-10 open). The
> display title "Brace: Before the Quake" lives in `apps/brace/src/config.js`.

## P029 — 2026-12-16 — A high-fidelity version and a world-coherence quality gate

> Um, so when you, for Rubble Run, for Rubble Run, and Rubble Runs, uh, counterpart, the, the, the injury and death preventing game. Uh, you need to find, like, historically viral, historically legendary games that could fit, um, that could fit the research, that benefits these, uh, integrated disaster risk management, um, systems, and also... Oh, my God. Also, let's see. Also, the playability, like, it's very marketable. It catches people's attention and it's a very, people really want to play. It needs to also be... This is where I'm gonna allow the game size to be a little bigger, and perhaps we put the game on the App Store or we make it really good. Like, um, maybe... Uh, we make it really responsive and really, really good looking. Um, but still minimum, right? We, we, um, the minimally playable one might be a little too 8 bit. So I want to have maybe two versions to kind of look at. The rubble run is pretty basic. It looks like, um, almost like PlayStation 1 or below. The Rubble Run 3D version, but maybe if we can get one that looks, I don't know, almost as good as, like, Nintendo Switch 2, something really, really, um... The style has to be pretty good, right? So you might have to, um, uh, I might have to take some iterations on designing this. Um, we might have to make some, there's some 3D modeling inside of that blender. And then there's, there's a library that I heard of, and we need, we need to be looking out for the latest, um, effective ways to work with machine learning, effective ways to work with, uh, artificial intelligence. So, I heard there was a, there's an equivalent of blender that is made for, they're working with large language models that's made for working with artificial intelligence. There's like a YouTube video of that. So there's probably gonna be something on KidHout. There's probably gonna be something published on X and or some, like, periodic or published publication. And so, if we can leverage maybe that, you rapidly find something that looks really good. And then, um, something something that I learned from a AAAA studio interview. is we need to have a quality checker that makes sure that... Everything in there, everything in the 3D world that we create, is it makes sense. It makes really good sense. And if anything is incongruous or way too, like way too fantastical, then, basically, that's somebody getting fired, and that's something that's unacceptable to the quality of a true play studio, right? So, yes, I am adding that as one of the requirements, or one of the components, to our self-improving, self-optimizing loop. So go ahead and just run with that for now. and then let me see what you make as a as a prototype. I And then show me, rate for me and show me how it's meeting our specific guardian at our Pacific Guardian requirements and show me how it's, how it is a game for good.

- R-P029-1 Research historically viral or legendary games whose mechanics fit
  the research and benefit integrated disaster-risk-management (IDRM) systems,
  for both Rubble Run and its preventative counterpart.
- R-P029-2 Playability and marketability: the game must catch attention and be
  something people want to play.
- R-P029-3 A larger game size is allowed for a higher tier, possibly for the
  App Store; it must be very responsive and very good looking, but still a
  minimum (prototype) scope.
- R-P029-4 Two versions to compare: the existing minimal one (too "8-bit",
  PlayStation-1-class) and a high-fidelity one aiming for a
  Nintendo-Switch-2-class stylised look. Expect design iterations.
- R-P029-5 Use 3D modelling in Blender where useful.
- R-P029-6 Track the latest effective AI/ML ways to create 3D content,
  including the "Blender for LLMs" tool the owner saw (likely on GitHub, X or
  in a publication), and use it if it helps reach a good look quickly.
- R-P029-7 A world-coherence quality checker: everything in the 3D world must
  make sense; anything incongruous or too fantastical is unacceptable at a
  true studio standard. It becomes a component of the self-improving,
  self-optimising development loop (a release gate).
- R-P029-8 Ship a prototype for the owner to see.
- R-P029-9 Rate the prototype and show how it meets the "Pacific Guardian"
  requirements and how it is a game for good. *Pacific Guardian is still not
  defined in this repo (see R-P026-3); the rating is made against this
  repo's own constraints and P028 requirements until it is.*

> Note, 2026-12-16: R-P029-1 and -6 are answered in
> `research/R-brace-01-preventative-game.md` and
> `research/R-brace-02-viral-ai3d-qa.md`. R-P029-3..5, -7 and -8 are built in
> `apps/brace-hd/`, `tools/assets/` and `tools/worldlint/` (S19, ADR-011).

## P030 — 2026-12-16 — Brace playtest: start easy, hint, adapt

Context: the owner played Brace v0.1.0 on an iPhone. The screenshot showed the
Spot stage at "0 of 20 found" with 1:23 left on the timer and five type buttons
(Roof mass, Added storey, Soft storey, Parapet/sign, Pounding).

> Mark, commit, push, this version/branch before proceeding.
> - so far I think it's fun, so proceed as a aaa-studio would (do research as needed)
>
> Current version is having me the player find too many types of risks at once (this is like a 5/5 stars difficulty mode) 
> Give hints at the beginning and start at like 1/5 difficulty and adapt if player is fast to figure out what the 5 categories of risks are 
> (Hint by flashing briefly insane a of them) 
> Design first level to be pretty easy, 
> And shorter -- initial game should be 15-20 seconds to train/program the user
> And then make it adaptive to their  continually detected skill level/progress-- 
> - do aaa-studio level version control throughout your work

("flashing briefly insane a of them" is read as "flashing briefly in a few of them".)

- R-P030-1 Mark, commit and push the current version before changing it
  (done: brace-v0.1.0 at `b95eb6e`, ledger commit `e26de9f`).
- R-P030-2 Work as a AAA studio would, with research as needed.
- R-P030-3 v0.1.0 asks for all five risk types at once, which is 5/5
  difficulty. Start at about 1/5.
- R-P030-4 Give hints at the beginning by briefly flashing a few instances.
- R-P030-5 The first level is easy and short: 15–20 s to train the player.
- R-P030-6 Adapt when the player learns the five types quickly; keep adapting
  to their continually detected skill and progress.
- R-P030-7 AAA-level version control throughout (small conventional commits,
  semver, tags, changelog).

> Note, 2026-12-16: built in brace-v0.2.0 (`apps/brace/src/adapt.js`, design
> `apps/brace/docs/design-onboarding-dda.md`).

## P031 — 2026-12-16 — Brace: show which buildings were at higher risk, and why

Context: the owner played Brace v0.2.0 on an iPhone. The screenshot showed the
post-quake modal covering the map: "THE EARTHQUAKE / 2 buildings failed / 0
streets are closed (red ×). Your 3 braced buildings had a much lower chance of
failing. 2 of the failures had not been flagged from what you spotted. Now draw
an escape route from each neighbourhood to open space. [Plan the routes]".

> This needs to show me exactly which buildings were at higher risk, and why (the principle is you know you do not explain with only words like this pop up only has a big paragraph; you need to show)

- R-P031-1 After the hazard, show on the map exactly which buildings were at
  higher risk, and which failed or held. The map stays visible; no full-cover
  paragraph modal.
- R-P031-2 Show *why*: each failed building's actual risk features (the Spot
  types), whether the player had spotted each, and its risk score before the
  event, drawn in place on the model.
- R-P031-3 Show, don't tell, as a standing UX rule across Brace: replace
  paragraph explanations with visuals, icons and diagrams wherever that helps;
  keep any text short and plain.
- R-P031-4 Codify the rule with measurable limits and an automated check
  (a word limit per overlay text block; every outcome visible on the map).
- R-P031-5 Bring the same reveal to the HD client.

> Note, 2026-12-16: built in brace-v0.3.0 (`apps/brace/src/reveal.js`,
> `apps/brace/src/deck.js`, rule in `apps/brace/docs/ux-principles.md`).

## P032 — 2026-12-17 — Brace: show the ideal route and dispatch; let Spot reach 100%

Context: the owner played Brace v0.3.0 (quake reveal) and approved it ("Very
good"). Note: "social risk" is a speech-to-text slip for "structural risk";
"100 hundred%" means 100%.

> Very good and now the dispatch and the route planning must also show show the correct an ideal route to train the person and you need. They need to show it in a very very intuitive way but minimal words you gotta actually show while pointing at what they should've done.
>
> Also, when it comes to identifying structural risk, I wasn't given up an opportunity to actually identify all the other risks so there should be an option to take more take a little bit more time to try and identify the structural risks so that I could get that one identify social risk part I wasn't given an opportunity to get 100 hundred%

- R-P032-1 After Evacuate, show the correct, ideal route for each
  neighbourhood, computed (not hand-made) and never worse than the player's.
- R-P032-2 After Dispatch, show the ideal dispatch: where each misplaced group
  or supply truck should have gone, and why.
- R-P032-3 Show it intuitively with minimal words: draw it on the map/panel and
  point at what the player should have done (the first wrong turn; the wrong
  destination). Training purpose: the player can try again with the hint.
- R-P032-4 Spot: when time runs out with risks unfound, offer more time to keep
  identifying structural risks.
- R-P032-5 Spot: the player must be able to reach 100% in every round (more
  time, untimed practice, or being shown the rest and confirming it).
- R-P032-6 (implied, standing) The adaptive skill model must not be fooled by
  help: finds after the timer count as weaker evidence.

> Note, 2026-12-17: building in brace-v0.4.0 (`apps/brace/docs/design-ideal-debrief.md`).


## P033 — 2026-12-17 — Brace: make the reveal fair and self-explanatory; fix route and dispatch debriefs

Context: the owner played the Brace HD artifact (brace-hd 0.3.0) on desktop
Chrome at phone size and attached five screenshots: the reveal overview card
"Risk before → outcome" (3 red ✕ pins on the map), the failed Building 1 card
(dotted "?" pulsing Parapet/sign and Roof mass icons, a bar ending in "43",
"Missed 2 · never flagged"), the braced card (#3 75, #21 57, #29 51), the
route debrief "Space full" at Central (Park 430/900), and the dispatch debrief
with the "Here" hand. "previous prompt" refers to that playtest's screenshots.

> refer to previous prompt's attached screenshots:
>
> opportunities/spaces for UX refinement:
>
> * it says one building failed, and before i didnt' think i had suffieicne training to mark/prevent this bldg: i don't recall roof mass and parapet/sign training or levels (i didn't know parapet (confirm this in the logs of this game play instance around this time from my desktop chrome)
>
>
> * i see 3 red x's , building 1 fialed, and question mark dotted circles next to roof mass and parapet/sign risks (which are slowly expand-contract-animated so they have my attention first),... what does everything mean?
>
>
> * also if we're focusing on the building that i missed , shouldn't that be also animated or slowly blinking in a different contrast of red?
>
>
> * in the risk before --> outcome :
>    * spread of high to low ... remind me the what the braced buildings (that I tried to brace) are by having these slwoly blinking (like the roof mass and parapet/sign risks) along with the 1 building that 'failed' 
>    * if i tap on the buildings, there should be a dotted line between the buildiong on themap and the Risk before -> outcome table at the bottom (perhaps a switch on/off-able 'show which buildings' so the lines can be hidden too (remember user preferences should be remembered for future similar visuals)
> * what exactly does that 43 mean? 
> * one of the buildings i chose to brace is a red 75--did I correctly select to brace this one? if sho i should be made aware of that (rewarded) 
>
>
> some measures to address UX refinement opportunities:
>
> * if i tap on the Missed 2 never flagged, perhaps in an info box you can pop-up what it looked like beore it got earthquake-affedted (from 2-3 views) w/ mini description of why it should've been flagged
>
>
> re: space full
>
> * yet Park shows only 430 of 900 filled also schillfield was filled 600/600 from 1. West
> * when i try again it just snaps to As godo as ideal and i'm not sure what happenned
>
>
>
> when i tap "here" during dispatch, nothing happens (am i supposed to do anything?)

- R-P033-1 Never blame the player for risk types they were not yet taught:
  untaught features are shown as new learning, not as misses; a failure caused
  only by untaught types queues them for teaching next.
- R-P033-2 Explain every reveal mark on the map (failed building, closed
  street, braced/held, feature icon); the focused building pulses in a
  distinct red.
- R-P033-3 Overview: braced and failed buildings pulse on the map; tapping a
  building or a card cell draws a dotted leader line between them; a
  "Show links" toggle, remembered as a preference for similar visuals.
- R-P033-4 Make the risk score (e.g. 43) self-explanatory: a 0–100 meter with
  bands and the flag line.
- R-P033-5 Reward a correct brace (high true risk) visibly.
- R-P033-6 "Missed N" opens what the building looked like before the quake,
  from 2–3 views, with a short reason per missed feature.
- R-P033-7 Route debrief "Space full" names and marks the space that was full;
  space labels say whose plan their numbers show.
- R-P033-8 Try again shows what happened (replay, bar change, result), never
  a silent snap.
- R-P033-9 Dispatch "Here" is either actionable or does not look tappable.
- R-P033-10 The player's game log can be inspected (confirm what was taught
  in a given play).
