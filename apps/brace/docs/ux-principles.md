# Brace UX principles

Standing rules for every Brace client (MVP `apps/brace`, HD `apps/brace-hd`).
Each rule has a measurable limit and, where possible, an automated check.

## 1. Show, don't tell (P031)

> "you do not explain with only words like this pop up only has a big
> paragraph; you need to show" (owner, P031, 2026-12-16)

An outcome or an explanation is drawn where it happens: on the map, on the
building, or as a diagram. Words only label what is drawn.

| Limit | Check |
|---|---|
| No overlay text block over **25 words**. A text block is an element's own text plus its inline children (a `p`, a card line, a table cell, a chip), inside the panel, tool strip, result sheets, the reveal deck, coach line or toast; chips and other non-inline children count as their own blocks. | `wordCheck()` in `apps/brace/test/browser.test.mjs`, run on every stage's overlays. |
| Reveal cards: at most **8 words** of free text per card, besides labels (building id, feature names, numbers). | Same test, on `.rcard .say`. |
| Every outcome is visible on the map: each failed building has an on-map marker, each braced building that held has one, each closed street has a striped barrier (P033; it was a red × before v0.5.0). | `__brace.markers()` (rendered-state manifest) is compared with the sim's outcome in the browser test. |
| Nothing covers the map when the outcome is revealed. The deck uses at most 45% of the screen height. | Browser test: the deck's top edge is below 55% of the viewport; every failed marker is above it. |
| Debriefs point, they don't explain (P032): the ideal route is drawn on the map with a hand at the first wrong corner; each misplaced dispatch gets an arrow to where it should have gone. Debrief cards, move chips and hand labels: at most **8 words**. | Browser tests: a `pointer` marker at the divergence corner and a `ghost` marker per shown ideal route (`__brace.markers()`); `.darrow` count = misplacements; `wordCheck()` covers `#rdeck .say`, `.dchip`, `.hand b`. |
| Never blame the player for what was not taught (P033): a feature of a type the player had not been taught is shown as **NEW** (grey, no pulse), never as missed; below the flag line a failed card's line never implies fault. | `fairness` and `honest lines` unit tests (`apps/brace/test/logic.test.mjs`). |
| Every mark explains itself (P033): one marker per meaning (failed building = large red ring + ✕; closed street = striped barrier, never ✕), a one-time legend tag at one example of each kind, and a "?" chip that shows it again. The focused building pulses slower (2.4 s) than the feature icons (0.9 s). | Browser tests: marker `style`/`icon` in `__brace.markers()`, legend tags = marker kinds on screen, "?" reopens. |
| A number shows its scale (P033): a score is drawn on a 0–100 meter with band zones and the labelled flag line, and reads "43/100". | Browser tests: `.rmeter .rzone`, "Flag 60" and `^\d+/100$` on the failed card. |
| Things that look tappable act; a display preference is remembered for similar visuals (P033): "Show links" (`brace.pref.links`) drives the reveal's leader lines and the dispatch arrows. | Browser tests: links toggle persists to a new game; the dispatch hand moves the token. |
| Don't print a zero ("0 streets are closed"). If there is nothing to show, show nothing. | Reviewed in screenshots; the reveal header omits zero counts. |

**Whitelist.** Honesty text may run longer because its wording is load-bearing
(it says what the game is not): the About sheet (`#about`) and `.honest`
blocks. Nothing else.

**How to apply it.** Prefer, in order: a mark on the map; an icon with a state
(✓ spotted, ? missed); a bar or diagram; a short label; a sentence of at most
25 words. Use the same icon for the same thing everywhere (the Spot buttons'
feature icons are reused in the reveal, the scoring diagram and the selected-
building card).

## 2. Every target is at least 44 × 44 px

Checked by `minTarget()` in the browser tests at 390×844 and 360×800.

## 3. Motion respects `prefers-reduced-motion`

Shakes and pulses become static rings and instant cuts. Checked by the
reduced-motion browser tests.

## 4. Outcomes are announced briefly

`aria-live` gets one short line per outcome (for example "2 failed, 3 braced
held"), not the paragraph a sighted player no longer reads either.
