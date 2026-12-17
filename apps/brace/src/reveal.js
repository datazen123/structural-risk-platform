// The quake reveal as data (P031: show which buildings were at higher risk,
// and why). Pure: reads only sim state (district, found set, braced set and
// the hazard outcome). No DOM, clock, skin or randomness, so both clients draw
// the same reveal from the same log, and a replay rebuilds it exactly.
import { truth, scoreAll, base, band, WEIGHTS, FLAG_AT } from './risk.js';

/** All five risk types (class bitmask). */
export const ALL_TYPES = 31;
/**
 * The risk types the player had been taught by the end of this game's Spot
 * stage (P033: "features of untaught types are never missed"). Derived from
 * the log alone, so a replay gives the same set: the skill snapshot in the
 * first ROUND event (types taught in earlier games) plus every type any round
 * of this game asked for. A game without rounds (the v0.1 open hunt) asked for
 * all five at once.
 * @param {import('./game.js').Game} g @returns {number} bitmask by class id
 */
export function taughtMask(g) {
  if (!g.rounds || !g.rounds.length) return ALL_TYPES;
  let m = g.rounds[0].skill.intro | 0;
  for (const R of g.rounds) m |= (R.cfg.cats | R.cfg.news);
  return m & ALL_TYPES;
}
/** Why a feature raises the risk, at most 8 words (ux-principles.md §1), by class id. */
export const REASON = [
  'Heavy weight up high shakes the building',
  'Extra floor the frame was not built for',
  'Open ground floor can buckle first',
  'Heavy edge falls onto the street',
  'Uneven neighbours hammer into each other'
];

/** REVEAL event payload for the "braced and held" card (building ids are < 255). */
export const HELD_CARD = 255;
/** REVEAL event payload for the overview card (risk band -> outcome). */
export const OVERVIEW_CARD = 254;

/** taught: the type had been taught before or during this game's Spot stage;
 *  an untaught feature is new learning, never a miss (P033).
 *  @typedef {{fid:number, cls:number, pts:number, spotted:boolean, change:boolean, taught:boolean}} RevealFeat */
/** missed: taught features not spotted; fresh: features of types not yet taught.
 *  @typedef {{bid:number, braced:boolean, failed:boolean, risk:number, known:number, base:number, band:'high'|'moderate'|'low',
 *   feats:RevealFeat[], missed:number, fresh:number, flagged:boolean}} RevealBuilding */
/** @typedef {{band:'high'|'moderate'|'low', cells:{bid:number, failed:boolean, held:boolean}[], failed:number}} RevealBand */
/** @typedef {{kind:'overview'|'failed'|'held', bid:number, b?:RevealBuilding, list?:RevealBuilding[], bands?:RevealBand[], failed?:number}} RevealCard */

/** One building's risk story: its true features, which the player spotted,
 *  its score as the player knew it and as it truly was. */
export function revealBuilding(g, bid, tr = truth(g.d), kn = scoreAll(g.d, g.found), taught = taughtMask(g)) {
  const d = g.d, b = d.buildings[bid];
  const feats = d.features.filter((f) => f.bid === bid)
    .map((f) => ({ fid: f.id, cls: f.cls, pts: WEIGHTS[f.cls], spotted: g.found.has(f.id), change: !!f.change,
      taught: !!(taught & (1 << f.cls)) || g.found.has(f.id) }))
    .sort((a, c) => c.pts - a.pts || a.fid - c.fid);
  return { bid, braced: g.braced.has(bid), failed: !!g.outcome && g.outcome.collapsed.has(bid),
    risk: tr[bid].score, known: kn[bid].score, base: base(b), band: band(tr[bid].score), feats,
    missed: feats.filter((f) => !f.spotted && f.taught).length, fresh: feats.filter((f) => !f.taught).length,
    flagged: kn[bid].score >= FLAG_AT };
}
/**
 * Types to teach next (P033): a failure whose only unspotted features are of
 * types the player had not been taught queues those types, so the next round
 * introduces them (adapt.js queueTeach / nextRoundConfig). Braced failures
 * are not the player's miss and queue nothing. Deterministic from the log.
 * @param {RevealBuilding[]} failed @returns {number} bitmask by class id
 */
export function teachMask(failed) {
  let m = 0;
  for (const b of failed) if (!b.braced && !b.missed && b.fresh) for (const f of b.feats) if (!f.taught) m |= 1 << f.cls;
  return m;
}

/**
 * Everything the reveal shows, from the game after its QUAKE event.
 * Cards: an overview (every building by true risk band, and its outcome),
 * one per failed building, highest true risk first, then one card for the
 * braced buildings that held.
 * @param {import('./game.js').Game} g
 */
export function revealModel(g) {
  const d = g.d, o = g.outcome;
  if (!o) return null;
  const tr = truth(d), kn = scoreAll(d, g.found), taught = taughtMask(g);
  const rb = (bid) => revealBuilding(g, bid, tr, kn, taught);
  const failed = [...o.collapsed].map(rb).sort((a, b) => b.risk - a.risk || a.bid - b.bid);
  const held = [...g.braced].filter((bid) => !o.collapsed.has(bid)).sort((a, b) => a - b).map(rb);
  // overview: every building by its true risk band, and what happened to it
  const bands = ['high', 'moderate', 'low'].map((k) => {
    const cells = d.buildings.filter((b) => b.use !== 'hospital' && band(tr[b.id].score) === k)
      .sort((a, b) => tr[b.id].score - tr[a.id].score || a.id - b.id)
      .map((b) => ({ bid: b.id, failed: o.collapsed.has(b.id), held: g.braced.has(b.id) && !o.collapsed.has(b.id), risk: tr[b.id].score }));
    return { band: k, cells, failed: cells.filter((c) => c.failed).length };
  });
  /** @type {RevealCard[]} */
  const cards = [{ kind: 'overview', bid: OVERVIEW_CARD, bands, failed: failed.length }];
  cards.push(...failed.map((b) => ({ kind: 'failed', bid: b.bid, b })));
  if (held.length) cards.push({ kind: 'held', bid: HELD_CARD, list: held });
  return {
    hazard: g.hazard,
    /** types taught by the end of Spot, and those this outcome queues for teaching next (bitmasks) */
    taught, teach: teachMask(failed),
    failed: failed.map((b) => b.bid), held: held.map((b) => b.bid),
    blocked: [...o.blocked].sort((a, b) => a - b), cleared: [...o.cleared].sort((a, b) => a - b),
    /** true pre-event risk and the risk as the player knew it, per building */
    risk: tr.map((s) => s.score), known: kn.map((s) => s.score),
    cards
  };
}

/** The one short line a card may carry (≤ 8 words; ux-principles.md §1).
 *  `noun` is the skin's building word. */
export function cardLine(card, noun = 'building') {
  if (card.kind === 'overview') {
    if (!card.failed) return 'Nothing failed this time';
    const hi = card.bands[0].failed;
    return card.failed === 1 ? (hi ? 'The failure was high risk' : 'The failure was not high risk') : `${hi} of ${card.failed} failures ${hi === 1 ? 'was' : 'were'} high risk`;
  }
  if (card.kind === 'held') {
    const hi = card.list.filter((b) => b.band === 'high').length;
    if (hi) return `Good call: ${hi} high-risk ${noun}${hi === 1 ? '' : 's'} braced`;
    return card.list.length === 1 ? `Braced and held` : `All ${card.list.length} braced ${noun}s held`;
  }
  const b = card.b;
  if (b.braced) return 'Braced, but still failed';
  // honest lines (P033): below the flag line, nothing the player could spot
  // would have flagged it, so the line never implies fault
  if (b.risk < FLAG_AT) return b.band === 'moderate' ? 'Moderate risk · failed anyway' : 'Low risk · failed by chance';
  // the score the player could have reached with every taught type spotted
  const reach = Math.min(100, b.base + b.feats.filter((f) => f.taught).reduce((a, f) => a + f.pts, 0));
  if (b.missed && !b.flagged) return reach >= FLAG_AT ? `Missed ${b.missed} · never flagged` : `Missed ${b.missed} · plus new types`;
  if (b.missed) return `Flagged, not braced · missed ${b.missed}`;
  if (b.fresh && !b.flagged) return 'New risk types · coming next';
  if (b.flagged) return 'You flagged it · not braced';
  return 'High risk · failed';
}
/** What a braced building's true band says about the choice (P033: reward a
 *  correct brace). ≤ 8 words. */
export const BRACE_CALL = { high: 'Good call', moderate: 'Helped', low: 'Low risk' };
