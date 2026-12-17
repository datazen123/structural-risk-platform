// Triage: "herd the flock". After the event the district hospital has lost
// power and water and its most fragile patients must move. Drag each group to a
// hospital or shelter that can take it in time, and send supply trucks where
// they unlock care. Priority weighting rewards protecting ICU and surgery first.
// The puzzle is small enough to solve exactly, so the player's score is shown
// against the best possible for this district and these road closures.
import { distances } from './district.js';

export const TYPES = ['icu', 'surgery', 'dialysis', 'general'];
export const SUPPLIES = ['water', 'food', 'power'];
export const POINTS = { icu: 5, surgery: 4, dialysis: 3, general: 1 };
export const DEADLINE = { icu: 15, surgery: 25, dialysis: 40, general: 90 };   // minutes
/** A patient type that needs a supply where the destination lacks it. */
export const REQUIRES = { icu: 'power', dialysis: 'water' };
export const SUPPLY_PTS = 2;
const VSPEED = 1.5;     // m/s: emergency vehicles picking through debris (game number)
const LOAD = 3;         // minutes to load and unload

/** @typedef {{id:number,kind:'patient'|'truck',type:string}} Token
 *  @typedef {{id:number,name:string,kind:'hospital'|'shelter',node:number,beds:number,
 *   accepts:string[],needs:string[],etaP:number|null,etaT:number|null}} Dest
 *  @typedef {{tokens:Token[],dests:Dest[]}} Scenario */

/** @param {import('./district.js').District} d @param {Set<number>} blocked @returns {Scenario} */
export function scenario(d, blocked) {
  const fromH = distances(d, blocked, d.hospitals[0].node);
  const fromD = distances(d, blocked, d.depot.node);
  const eta = (dist, node, off) => Number.isFinite(dist[node]) ? Math.round(LOAD + off + dist[node] / VSPEED / 60) : null;
  const dests = [];
  for (const h of d.hospitals.slice(1))
    dests.push({ id: dests.length, name: h.name, kind: 'hospital', node: h.node, beds: h.beds,
      accepts: h.accepts.slice(), needs: h.needs.slice(),
      etaP: eta(fromH, h.node, h.offmap), etaT: eta(fromD, h.node, d.depot.offmap + h.offmap) });
  // the shelter is the park; arrive at its nearest open corner
  const park = d.spaces.find((s) => s.kind === 'park') || d.spaces[0];
  const near = (dist) => park.entry.reduce((m, n) => (dist[n] < dist[m] ? n : m), park.entry[0]);
  const nP = near(fromH), nT = near(fromD);
  dests.push({ id: dests.length, name: 'Park shelter', kind: 'shelter', node: nP, beds: 4,
    accepts: ['general'], needs: ['water', 'food'],
    etaP: eta(fromH, nP, 0), etaT: eta(fromD, nT, d.depot.offmap) });
  const tokens = [];
  for (const [type, n] of [['icu', 2], ['surgery', 2], ['dialysis', 2], ['general', 3]])
    for (let k = 0; k < n; k++) tokens.push({ id: tokens.length, kind: 'patient', type });
  for (const type of ['power', 'water', 'water', 'food']) tokens.push({ id: tokens.length, kind: 'truck', type });
  return { tokens, dests };
}

/** Whether token can be placed at dest given the current assignment.
 *  Lateness is allowed (shown as a warning); impossibility is refused. */
export function canPlace(sc, assign, tok, dest) {
  const t = sc.tokens[tok], D = sc.dests[dest];
  if (!t || !D) return { ok: false, why: 'unknown' };
  if (t.kind === 'truck') return D.etaT == null ? { ok: false, why: 'cut' } : { ok: true };
  if (D.etaP == null) return { ok: false, why: 'cut' };
  if (!D.accepts.includes(t.type)) return { ok: false, why: 'accepts' };
  const used = assign.filter((a, i) => a === dest && i !== tok && sc.tokens[i].kind === 'patient').length;
  if (used >= D.beds) return { ok: false, why: 'full' };
  return { ok: true, late: D.etaP > DEADLINE[t.type] };
}

/** Which needs are met: Set of "dest:supply". */
function supplied(sc, assign) {
  const s = new Set();
  sc.tokens.forEach((t, i) => {
    const a = assign[i];
    if (t.kind !== 'truck' || a == null || a < 0) return;
    const D = sc.dests[a];
    if (D.etaT != null && D.needs.includes(t.type)) s.add(a + ':' + t.type);
  });
  return s;
}

/** Value of one patient token at one destination, given the supplies. */
function value(sc, sup, t, dest) {
  const D = sc.dests[dest];
  if (D.etaP == null) return [0, 'cut'];
  if (!D.accepts.includes(t.type)) return [0, 'accepts'];
  if (D.etaP > DEADLINE[t.type]) return [0, 'late'];
  const need = REQUIRES[t.type];
  if (need && D.needs.includes(need) && !sup.has(dest + ':' + need)) return [0, 'no-' + need];
  return [POINTS[t.type], 'ok'];
}

/** @param {Scenario} sc @param {number[]} assign dest per token, -1 = not sent */
export function evaluate(sc, assign) {
  const sup = supplied(sc, assign);
  const beds = sc.dests.map(() => 0);
  let score = 0;
  const rows = sc.tokens.map((t, i) => {
    const a = assign[i];
    if (a == null || a < 0) return { tok: i, dest: -1, pts: 0, why: 'stayed' };
    if (t.kind === 'truck') {
      const ok = sup.has(a + ':' + t.type);
      return { tok: i, dest: a, pts: 0, why: ok ? 'ok' : (sc.dests[a].etaT == null ? 'cut' : 'unneeded') };
    }
    if (beds[a] >= sc.dests[a].beds) return { tok: i, dest: a, pts: 0, why: 'full' };
    beds[a]++;
    const [pts, why] = value(sc, sup, t, a);
    score += pts;
    return { tok: i, dest: a, pts, why };
  });
  const supPts = sup.size * SUPPLY_PTS;
  return { score: score + supPts, patientPts: score, supplyPts: supPts, rows, supplied: [...sup] };
}

/** Exact optimum. Supplies only matter through which needs are met, so
 *  enumerate truck plans, group by met-needs, and solve the patients once per
 *  group by depth-first search with a capacity-aware bound.
 *  `prefer` (optional, a dest per token): among the optimal plans, return the
 *  one that keeps the most of these choices, so a debrief moves only what
 *  must move (P032). The optimum score is the same with or without it. */
export function solve(sc, prefer = null) {
  const trucks = sc.tokens.filter((t) => t.kind === 'truck').map((t) => t.id);
  const pats = sc.tokens.filter((t) => t.kind === 'patient').map((t) => t.id);
  const nd = sc.dests.length;
  const keep = (tok, a) => (prefer && (prefer[tok] ?? -1) === a ? 1 : 0);
  const plans = new Map();
  const ta = sc.tokens.map(() => -1);
  const walk = (k) => {
    if (k === trucks.length) {
      const key = [...supplied(sc, ta)].sort().join('|');
      const m = trucks.reduce((s, t) => s + keep(t, ta[t]), 0);
      if (!plans.has(key) || m > plans.get(key).m) plans.set(key, { plan: ta.slice(), m });
      return;
    }
    for (let a = -1; a < nd; a++) { ta[trucks[k]] = a; walk(k + 1); }
    ta[trucks[k]] = -1;
  };
  walk(0);
  // values scaled by S so that a kept choice (+1 each, at most 13) only breaks ties
  const S = 64;
  let best = -1, bestA = null;
  for (const [key, { plan, m }] of plans) {
    const sup = new Set(key ? key.split('|') : []);
    const vals = pats.map((p) => sc.dests.map((_, a) => value(sc, sup, sc.tokens[p], a)[0]));
    const opt = (pi, a) => (a < 0 ? keep(pats[pi], -1) : vals[pi][a] * S + keep(pats[pi], a));
    const top = (pi) => Math.max(opt(pi, -1), ...sc.dests.map((_, a) => opt(pi, a)));
    const order = pats.map((_, i) => i).sort((x, y) => Math.max(...vals[y]) - Math.max(...vals[x]) || x - y);
    const rest = order.map((_, i) => order.slice(i).reduce((s, j) => s + top(j), 0));
    const beds = sc.dests.map(() => 0);
    const cur = plan.slice();
    let bp = -1, bA = null;
    const dfs = (i, acc) => {
      if (acc + (rest[i] || 0) <= bp) return;
      if (i === order.length) { bp = acc; bA = cur.slice(); return; }
      const pi = order[i], tok = pats[pi];
      for (let a = 0; a < nd; a++) {
        if (beds[a] >= sc.dests[a].beds || (vals[pi][a] === 0 && !keep(tok, a))) continue;
        beds[a]++; cur[tok] = a; dfs(i + 1, acc + opt(pi, a)); beds[a]--; cur[tok] = -1;
      }
      dfs(i + 1, acc + opt(pi, -1));
    };
    dfs(0, 0);
    const tot = bp + sup.size * SUPPLY_PTS * S + m;
    if (tot > best) { best = tot; bestA = bA; }
  }
  return { score: evaluate(sc, bestA).score, assign: bestA };
}
