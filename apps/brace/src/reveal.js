// The quake reveal as data (P031: show which buildings were at higher risk,
// and why). Pure: reads only sim state (district, found set, braced set and
// the hazard outcome). No DOM, clock, skin or randomness, so both clients draw
// the same reveal from the same log, and a replay rebuilds it exactly.
import { truth, scoreAll, base, band, WEIGHTS, FLAG_AT } from './risk.js';

/** REVEAL event payload for the "braced and held" card (building ids are < 255). */
export const HELD_CARD = 255;
/** REVEAL event payload for the overview card (risk band -> outcome). */
export const OVERVIEW_CARD = 254;

/** @typedef {{fid:number, cls:number, pts:number, spotted:boolean, change:boolean}} RevealFeat */
/** @typedef {{bid:number, braced:boolean, failed:boolean, risk:number, known:number, base:number,
 *   feats:RevealFeat[], missed:number, flagged:boolean}} RevealBuilding */
/** @typedef {{band:'high'|'moderate'|'low', cells:{bid:number, failed:boolean, held:boolean}[], failed:number}} RevealBand */
/** @typedef {{kind:'overview'|'failed'|'held', bid:number, b?:RevealBuilding, list?:RevealBuilding[], bands?:RevealBand[], failed?:number}} RevealCard */

/** One building's risk story: its true features, which the player spotted,
 *  its score as the player knew it and as it truly was. */
export function revealBuilding(g, bid, tr = truth(g.d), kn = scoreAll(g.d, g.found)) {
  const d = g.d, b = d.buildings[bid];
  const feats = d.features.filter((f) => f.bid === bid)
    .map((f) => ({ fid: f.id, cls: f.cls, pts: WEIGHTS[f.cls], spotted: g.found.has(f.id), change: !!f.change }))
    .sort((a, c) => c.pts - a.pts || a.fid - c.fid);
  return { bid, braced: g.braced.has(bid), failed: !!g.outcome && g.outcome.collapsed.has(bid),
    risk: tr[bid].score, known: kn[bid].score, base: base(b), feats,
    missed: feats.filter((f) => !f.spotted).length, flagged: kn[bid].score >= FLAG_AT };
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
  const tr = truth(d), kn = scoreAll(d, g.found);
  const rb = (bid) => revealBuilding(g, bid, tr, kn);
  const failed = [...o.collapsed].map(rb).sort((a, b) => b.risk - a.risk || a.bid - b.bid);
  const held = [...g.braced].filter((bid) => !o.collapsed.has(bid)).sort((a, b) => a - b).map(rb);
  // overview: every building by its true risk band, and what happened to it
  const bands = ['high', 'moderate', 'low'].map((k) => {
    const cells = d.buildings.filter((b) => b.use !== 'hospital' && band(tr[b.id].score) === k)
      .sort((a, b) => tr[b.id].score - tr[a.id].score || a.id - b.id)
      .map((b) => ({ bid: b.id, failed: o.collapsed.has(b.id), held: g.braced.has(b.id) && !o.collapsed.has(b.id) }));
    return { band: k, cells, failed: cells.filter((c) => c.failed).length };
  });
  /** @type {RevealCard[]} */
  const cards = [{ kind: 'overview', bid: OVERVIEW_CARD, bands, failed: failed.length }];
  cards.push(...failed.map((b) => ({ kind: 'failed', bid: b.bid, b })));
  if (held.length) cards.push({ kind: 'held', bid: HELD_CARD, list: held });
  return {
    hazard: g.hazard,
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
  if (card.kind === 'held') return card.list.length === 1 ? `Braced and held` : `All ${card.list.length} braced ${noun}s held`;
  const b = card.b;
  if (b.braced) return 'Braced, but still failed';
  if (b.missed && !b.flagged) return `Missed ${b.missed} · never flagged`;
  if (b.missed) return `Flagged, not braced · missed ${b.missed}`;
  if (b.flagged) return 'You flagged it · not braced';
  return 'Lower risk · failed by chance';
}
