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
