// Evacuation routes and a small deterministic crowd-flow sim.
//
// Fixed 1-second ticks, integer arithmetic only (decimetres, tenths of a
// person), so a run is bit-identical on any JS engine. People move in packets
// of 10 at walking pace; each street admits at most its capacity per second,
// shared by every route that uses it, in both directions. An open space turns
// people away once full. Game numbers, not an evacuation model.
import { edgeBetween } from './district.js';

export const SPEED_DM = 12;     // 1.2 m/s, in decimetres per tick
export const T = 600;           // ten minutes
export const PACK = 10;

/** Open edge between two nodes, or -1. */
export function stepEdge(d, blocked, a, b) {
  const e = edgeBetween(d, a, b);
  return e >= 0 && !blocked.has(e) ? e : -1;
}

/** @typedef {{hood:number, nodes:number[], space:number}} Route */
/** @param {import('./district.js').District} d @param {Set<number>} blocked @param {Route} rt */
export function routeValid(d, blocked, rt) {
  if (!rt || !rt.nodes || rt.nodes.length < 1) return false;
  if (rt.nodes[0] !== d.hoods[rt.hood].node) return false;
  for (let k = 1; k < rt.nodes.length; k++) if (stepEdge(d, blocked, rt.nodes[k - 1], rt.nodes[k]) < 0) return false;
  if (new Set(rt.nodes).size !== rt.nodes.length) return false;
  const sp = d.spaces[rt.space];
  return !!sp && sp.entry.includes(rt.nodes[rt.nodes.length - 1]);
}
/** Route length in metres. */
export const routeLen = (d, rt) => (rt.nodes.length - 1) * d.P;

export class Flow {
  /** @param {import('./district.js').District} d @param {Set<number>} blocked @param {Route[]} routes */
  constructor(d, blocked, routes) {
    this.d = d;
    this.routes = routes.filter((r) => routeValid(d, blocked, r));
    this.paths = this.routes.map((r) => r.nodes.slice(1).map((n, k) => edgeBetween(d, r.nodes[k], n)));
    this.queue = this.routes.map((r) => d.hoods[r.hood].pop);
    this.bud = d.edges.map(() => 0);
    this.capT = d.edges.map((e) => Math.round(e.cap * 10));   // tenths of a person per tick
    this.fill = d.spaces.map(() => 0);
    this.evac = d.hoods.map(() => 0);
    this.turned = 0;
    /** @type {{r:number,e:number,s:number,n:number}[]} */ this.packs = [];
    this.t = 0;
    this.total = d.hoods.reduce((a, h) => a + h.pop, 0);
  }
  get done() { return this.t >= T || (this.packs.length === 0 && this.queue.every((q) => q === 0)); }
  step() {
    const d = this.d;
    for (let e = 0; e < this.bud.length; e++)
      this.bud[e] = Math.min(this.bud[e] + this.capT[e], Math.max(this.capT[e], PACK * 10));
    const keep = [];
    for (const p of this.packs) {
      const path = this.paths[p.r];
      p.s += SPEED_DM;
      const len = d.P * 10;
      if (p.s >= len) {
        if (p.e === path.length - 1) {             // reached the open space
          const sp = this.routes[p.r].space;
          const room = d.spaces[sp].cap - this.fill[sp];
          const inn = Math.min(room, p.n);
          this.fill[sp] += inn; this.evac[this.routes[p.r].hood] += inn; this.turned += p.n - inn;
          continue;
        }
        const nx = path[p.e + 1];
        if (this.bud[nx] >= p.n * 10) { this.bud[nx] -= p.n * 10; p.e++; p.s -= len; }
        else p.s = len;                             // wait at the corner
      }
      keep.push(p);
    }
    this.packs = keep;
    for (let r = 0; r < this.routes.length; r++) {
      if (!this.queue[r]) continue;
      if (!this.paths[r].length) {                  // already standing at the space
        const sp = this.routes[r].space, inn = Math.min(this.queue[r], d.spaces[sp].cap - this.fill[sp]);
        this.fill[sp] += inn; this.evac[this.routes[r].hood] += inn; this.turned += this.queue[r] - inn;
        this.queue[r] = 0; continue;
      }
      const n = Math.min(PACK, this.queue[r]), e0 = this.paths[r][0];
      if (this.bud[e0] >= n * 10) {
        this.bud[e0] -= n * 10; this.queue[r] -= n;
        this.packs.push({ r, e: 0, s: 0, n });
      }
    }
    this.t++;
  }
  /** World position of a packet, for drawing. */
  pos(p) {
    const rt = this.routes[p.r], a = this.d.nodes[rt.nodes[p.e]], b = this.d.nodes[rt.nodes[p.e + 1]];
    const f = Math.min(1, p.s / (this.d.P * 10));
    return [a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f];
  }
  result() {
    const ev = this.evac.reduce((a, b) => a + b, 0);
    return { t: this.t, evac: ev, total: this.total, pct: Math.round((ev / this.total) * 100),
      perHood: this.evac.slice(), turned: this.turned, fill: this.fill.slice() };
  }
}

/** Run to the end. @returns {ReturnType<Flow['result']>} */
export function simulate(d, blocked, routes) {
  const f = new Flow(d, blocked, routes);
  while (!f.done) f.step();
  return f.result();
}

// ---------------------------------------------------------------- the ideal plan (v0.4.0, P032)
// "Show the correct, ideal route": for the post-event street graph, the plan
// that gets the most people out in ten minutes in this same flow sim. Search:
// every simple path from each meeting point that stops at the first
// open-space corner it reaches (exactly what a player can draw), at most
// `slack` streets longer than the shortest; exhaustive over the joint plan
// when the product of candidates is small, otherwise the best K per
// neighbourhood exhaustively plus coordinate descent from the player's own
// plan. The player's plan is always one of the plans compared, so the ideal
// is never worse than the player's (tested), and on small graphs it is the
// brute-force optimum (tested).

/** Corner -> open space it is an entry of (first space wins, as in the UI). */
export function entryMap(d) {
  const m = new Map();
  d.spaces.forEach((s) => s.entry.forEach((n) => { if (!m.has(n)) m.set(n, s.id); }));
  return m;
}
/** Seconds-ish cost used only to rank candidates: walking time plus the time
 *  the whole neighbourhood needs to squeeze through the narrowest street. */
export function pathCost(d, hood, nodes) {
  let cap = 1e9;
  for (let k = 1; k < nodes.length; k++) cap = Math.min(cap, Math.round(d.edges[edgeBetween(d, nodes[k - 1], nodes[k])].cap * 10));
  const walk = Math.round(((nodes.length - 1) * d.P * 10) / SPEED_DM);
  return walk + (nodes.length > 1 ? Math.ceil((d.hoods[hood].pop * 10) / cap) : 0);
}
/**
 * Every route a player could draw for one neighbourhood, cheapest first.
 * @param {import('./district.js').District} d @param {Set<number>} blocked @param {number} hood
 * @param {{slack?:number, max?:number}} [o] slack: extra streets over the shortest; max: keep the best max
 * @returns {Route[]}
 */
export function candidateRoutes(d, blocked, hood, o = {}) {
  const slack = o.slack ?? 4, ent = entryMap(d), start = d.hoods[hood].node;
  if (ent.has(start)) return [{ hood, space: ent.get(start), nodes: [start] }];
  const adj = d.nodes.map(() => []);
  for (const e of d.edges) if (!blocked.has(e.id)) { adj[e.a].push(e.b); adj[e.b].push(e.a); }
  adj.forEach((l) => l.sort((a, b) => a - b));
  // hops to the nearest entry, for the bound
  const hop = d.nodes.map(() => Infinity), q = [...ent.keys()];
  q.forEach((n) => { hop[n] = 0; });
  for (let i = 0; i < q.length; i++) for (const v of adj[q[i]]) if (hop[v] === Infinity && !ent.has(v)) { hop[v] = hop[q[i]] + 1; q.push(v); }
  for (const n of ent.keys()) for (const v of adj[n]) if (!ent.has(v)) hop[v] = Math.min(hop[v], 1);
  if (hop[start] === Infinity) return [];
  const limit = hop[start] + slack, out = [], path = [start], on = new Set([start]);
  const walk = (u) => {
    if (path.length - 1 + (ent.has(u) ? 0 : hop[u]) > limit) return;
    if (ent.has(u) && u !== start) { out.push({ hood, space: ent.get(u), nodes: path.slice() }); return; }
    for (const v of adj[u]) if (!on.has(v)) { on.add(v); path.push(v); walk(v); path.pop(); on.delete(v); }
  };
  walk(start);
  const key = (r) => r.nodes.join(',');
  out.sort((a, b) => pathCost(d, hood, a.nodes) - pathCost(d, hood, b.nodes) || (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
  return o.max ? out.slice(0, o.max) : out;
}
/** Plan quality, best first: most people out, then every neighbourhood given a
 *  route, then all out soonest, then fewest metres walked. */
export function planBetter(a, b) {
  if (!b) return true;
  if (a.res.evac !== b.res.evac) return a.res.evac > b.res.evac;
  if (a.n !== b.n) return a.n > b.n;
  if (a.res.t !== b.res.t) return a.res.t < b.res.t;
  return a.len < b.len;
}
const planOf = (d, blocked, routes) => {
  const rs = routes.filter(Boolean);
  return { routes: routes.slice(), res: simulate(d, blocked, rs), n: rs.length, len: rs.reduce((s, r) => s + r.nodes.length - 1, 0) };
};
/**
 * The ideal evacuation plan for this district after this event.
 * @param {import('./district.js').District} d @param {{blocked:Set<number>}} outcome
 * @param {(Route|null)[]} [player] the player's routes by neighbourhood (compared, never beaten)
 * @param {{k?:number, exhaustive?:number, slack?:number}} [o]
 * @returns {{routes:(Route|null)[], res:ReturnType<Flow['result']>, len:number, n:number, evaluated:number}}
 */
export function idealRoutes(d, outcome, player = [], o = {}) {
  const blocked = outcome.blocked, H = d.hoods.length;
  const K = o.k ?? 6, EXH = o.exhaustive ?? 4096;
  const all = d.hoods.map((h) => candidateRoutes(d, blocked, h.id, { slack: o.slack ?? 4 }));
  const pl = d.hoods.map((h) => (player[h.id] && routeValid(d, blocked, player[h.id]) ? player[h.id] : null));
  const same = (a, b) => !!a && !!b && a.space === b.space && a.nodes.length === b.nodes.length && a.nodes.every((n, i) => n === b.nodes[i]);
  const full = all.reduce((p, l) => p * Math.max(1, l.length), 1) <= EXH;
  // the lists searched jointly: all candidates on a small graph, else the best K and the player's own
  const lists = all.map((l, h) => {
    const top = full ? l.slice() : l.slice(0, K);
    if (pl[h] && !top.some((r) => same(r, pl[h]))) top.push(pl[h]);
    return top.length ? top : [null];
  });
  let best = null, evaluated = 0;
  const seen = new Set();
  const consider = (routes) => {
    const k = routes.map((r) => (r ? r.nodes.join('.') : '-')).join('|');
    if (seen.has(k)) return null;
    seen.add(k); evaluated++;
    const p = planOf(d, blocked, routes);
    if (planBetter(p, best)) best = p;
    return p;
  };
  consider(pl);                                    // the player's plan, as drawn
  const cur = new Array(H).fill(null);
  const joint = (h) => {
    if (h === H) { consider(cur); return; }
    for (const r of lists[h]) { cur[h] = r; joint(h + 1); }
    cur[h] = null;
  };
  joint(0);
  if (!full) {
    // coordinate descent over every candidate, from the best joint plan and from the player's
    for (const seed of [best.routes.slice(), pl.map((r, h) => r || lists[h][0])]) {
      let at = planOf(d, blocked, seed), moved = true, guard = 0;
      while (moved && guard++ < 8) {
        moved = false;
        for (let h = 0; h < H; h++) for (const r of all[h]) {
          const tryR = at.routes.slice(); tryR[h] = r;
          const p = consider(tryR);
          if (p && planBetter(p, at)) { at = p; moved = true; }
        }
      }
    }
  }
  return { routes: best.routes, res: best.res, len: best.len, n: best.n, evaluated };
}
