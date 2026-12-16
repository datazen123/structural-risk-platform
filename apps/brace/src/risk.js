// Game risk scoring, aggregation, the "change" event and the simulated hazard.
//
// THIS IS A GAME SCORE, NOT AN ENGINEERING ASSESSMENT. Like a FEMA P-154
// rapid visual screening, it can only say "a detailed evaluation is suggested",
// never that a building is safe or unsafe. The weights are transparent and rank
// the features roughly as P-154 does (soft storey worst; vertical irregularity
// and pounding next; parapets/signage a falling hazard). Heavy rooftop mass is
// not a P-154 item and its evidence is weaker, so it carries a low weight. The
// numbers themselves are game numbers and are shown to the player as such.
import { hash, adjacency, CLS } from './district.js';

/** Points per feature class, in CLS order: tank, storey, soft, parapet, pound. */
export const WEIGHTS = [6, 18, 25, 8, 14];
/** Height contributes a little on its own: base = 8 + 3 per storey. */
export const base = (b) => 8 + 3 * (b.storeys + (b.added ? 1 : 0));
export const BANDS = [[60, 'high'], [35, 'moderate'], [0, 'low']];
/** Screening outcome wording, never a safety verdict. */
export const FLAG_AT = 60;
export const screening = (s) => (s >= FLAG_AT ? 'Detailed evaluation suggested' : 'No flag from what was spotted');
export const band = (s) => BANDS.find(([lo]) => s >= lo)[1];
/** Bracing (retrofit) multiplies the hazard-relevant part of a score. */
export const BRACE = 0.4;

/** Per-building score from a set of feature ids (the player's finds, or all).
 * @param {import('./district.js').District} d @param {Iterable<number>} fids
 * @returns {{score:number, parts:number[][]}[]} parts: [cls, points] */
export function scoreAll(d, fids) {
  const out = d.buildings.map((b) => ({ score: base(b), parts: [] }));
  for (const fid of fids) {
    const f = d.features[fid];
    if (!f) continue;
    out[f.bid].score += WEIGHTS[f.cls];
    out[f.bid].parts.push([f.cls, WEIGHTS[f.cls]]);
  }
  for (const o of out) o.score = Math.min(100, o.score);
  return out;
}
export const truth = (d) => scoreAll(d, d.features.map((f) => f.id));

/** Block and neighbourhood aggregates: mean, max and count of high-band buildings. */
export function aggregate(d, scores) {
  const agg = (bids) => {
    const s = bids.map((i) => scores[i].score);
    return { n: s.length, mean: s.length ? Math.round(s.reduce((a, b) => a + b, 0) / s.length) : 0,
      max: s.length ? Math.max(...s) : 0, high: s.filter((v) => v >= 60).length };
  };
  const blocks = d.blocks.map((k) => ({ id: k.id, ...agg(d.buildings.filter((b) => b.blk === k.id).map((b) => b.id)) }));
  const hoods = d.hoods.map((h) => ({ id: h.id, name: h.name,
    ...agg(d.buildings.filter((b) => h.blocks.includes(b.blk)).map((b) => b.id)) }));
  return { blocks, hoods, district: agg(d.buildings.map((b) => b.id)) };
}

/** S16 "continuous integration for buildings": new imagery shows a change.
 *  Deterministic from the seed: a rooftop tank appears on one building.
 *  Returns the feature to add (not yet added). */
export function changeEvent(d) {
  const cand = d.buildings.filter((b) => b.use !== 'hospital' && b.storeys >= 3 && !b.tank);
  const pool = cand.length ? cand : d.buildings.filter((b) => b.use !== 'hospital');
  const b = pool[hash(d.seed, 77) % pool.length];
  const x = b.x0 + 2.5 + 2.1, y = (b.front === 's' ? b.y1 - 2.5 - 2.1 : b.y0 + 2.5 + 2.1);
  return { id: d.features.length, bid: b.id, cls: 0, x: +x.toFixed(2), y: +y.toFixed(2), z: +(b.h + 1.6).toFixed(2), change: true };
}

const unit = (seed, k) => hash(seed, k) / 4294967296;

/** Flood level that puts roughly the lowest 30% of streets under water. */
export function floodLevel(d) {
  const el = d.edges.map((e) => (d.nodes[e.a].elev + d.nodes[e.b].elev) / 2).sort((a, b) => a - b);
  return +(el[Math.floor(el.length * 0.3)] + 0.01).toFixed(2);
}
export const edgeElev = (d, e) => (d.nodes[e.a].elev + d.nodes[e.b].elev) / 2;

/**
 * The simulated event. Deterministic from (seed, true scores, braced set, hazard).
 * Quake: each building fails with a probability that rises with its TRUE score
 * (all features, found or not), cut by bracing. Flood: low streets go under,
 * and unbraced soft-storey buildings on them fail.
 * @param {import('./district.js').District} d @param {Set<number>} braced
 * @param {'quake'|'flood'} hazard
 */
export function hazardOutcome(d, braced, hazard) {
  const tr = truth(d);
  const collapsed = new Set();
  const flooded = new Set();
  const intensity = 0.8 + 0.2 * unit(d.seed, 5);
  if (hazard === 'flood') {
    const lvl = floodLevel(d);
    for (const e of d.edges) if (edgeElev(d, e) < lvl) flooded.add(e.id);
    for (const b of d.buildings) {
      if (b.use === 'hospital' || braced.has(b.id)) continue;
      if (b.soft && b.fronts.some((f) => flooded.has(f)) && tr[b.id].score >= 40) collapsed.add(b.id);
    }
  } else {
    for (const b of d.buildings) {
      if (b.use === 'hospital') continue;       // damaged, not down: see triage
      const s = tr[b.id].score * (braced.has(b.id) ? BRACE : 1);
      const p = Math.min(0.95, Math.max(0, (s - 30) / 50)) * intensity;
      if (unit(d.seed, 1000 + b.id) < p) collapsed.add(b.id);
    }
  }
  // debris from a fallen building of 3+ storeys closes the streets it faces;
  // a flooded street is closed. Crews clear any closure that would cut a key
  // place off entirely, so every puzzle stays solvable.
  const cand = new Set(flooded);
  for (const bid of collapsed) {
    const b = d.buildings[bid];
    if (b.storeys + (b.added ? 1 : 0) >= 3) for (const e of b.fronts) cand.add(e);
  }
  const blocked = new Set(), cleared = new Set();
  for (const e of [...cand].sort((a, b) => a - b)) {
    blocked.add(e);
    if (!connected(d, blocked)) { blocked.delete(e); cleared.add(e); }
  }
  return { collapsed, blocked, cleared, flooded, intensity: +intensity.toFixed(2),
    level: hazard === 'flood' ? floodLevel(d) : 0 };
}

/** Every key place is still reachable from the district hospital. */
export function connected(d, blocked) {
  const adj = adjacency(d, blocked);
  const seen = new Set([d.hospitals[0].node]);
  const st = [d.hospitals[0].node];
  while (st.length) for (const [v] of adj[st.pop()]) if (!seen.has(v)) { seen.add(v); st.push(v); }
  return d.hoods.every((h) => seen.has(h.node)) && d.hospitals.every((h) => seen.has(h.node)) &&
    seen.has(d.depot.node) && d.spaces.every((s) => s.entry.some((n) => seen.has(n)));
}

