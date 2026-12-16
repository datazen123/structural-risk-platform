// District generator and data format (brace.district.v0).
//
// A district is plain JSON. The generator below fills it procedurally from a
// seed; a later importer (PLATEAU CityGML LOD1/2, OSM building=* + building:levels,
// street-level imagery labels) could fill the same shape from real data. Nothing
// downstream knows or cares which one produced it. Units are metres, x east,
// y north, z up. All ids are small integers so telemetry stays compact.
//
// The generator also holds the GROUND TRUTH for the spotting stage: which risk
// features exist and where. In a real deployment that truth does not exist;
// players' labels would be the data. Here it is synthetic, for scoring a game.
import { mulberry32, ri } from '../../game/src/rng.js';

export const FORMAT = 'brace.district.v0';
/** Risk feature classes. Index is the class id used in telemetry (0..4). */
export const CLS = ['tank', 'storey', 'soft', 'parapet', 'pound'];
export const STOREY = 3.2;      // metres per storey
export const SOFT_GF = 4.2;     // an open ground floor is taller and emptier

/**
 * @typedef {{id:number,x:number,y:number,elev:number}} Node
 * @typedef {{id:number,a:number,b:number,w:number,cap:number,len:number}} Edge
 *   w: carriageway width (m); cap: post-event walking capacity (people/s, a game number)
 * @typedef {{id:number,bid:number,cls:number,x:number,y:number,z:number}} Feature
 * @typedef {{id:number,blk:number,x0:number,y0:number,x1:number,y1:number,
 *   storeys:number,added:boolean,soft:boolean,tank:boolean,parapet:boolean,
 *   use:'res'|'mixed'|'hospital',front:'n'|'s',fronts:number[],adj:number[],
 *   attached:number[],h:number,hBase:number,gf:number}} Building
 *   storeys excludes an informal added storey; h is total height (m).
 *   fronts: edge ids of streets the building faces (debris lands there).
 * @typedef {{id:number,kind:'park'|'school',x0:number,y0:number,x1:number,y1:number,
 *   cap:number,entry:number[]}} Space   entry: node ids a route may finish at
 * @typedef {{id:number,name:string,node:number,offmap:number,beds:number,
 *   accepts:string[],needs:string[],bid?:number,icu?:number,surgery?:number,dialysis?:number}} Hospital
 * @typedef {{id:number,name:string,node:number,pop:number,blocks:number[]}} Hood
 * @typedef {{format:string,seed:number,name:string,cols:number,rows:number,P:number,
 *   nodes:Node[],edges:Edge[],blocks:object[],buildings:Building[],features:Feature[],
 *   spaces:Space[],hospitals:Hospital[],depot:{name:string,node:number,offmap:number},
 *   hoods:Hood[],extent:{x0:number,y0:number,x1:number,y1:number}}} District
 */

/** Integer hash for per-item random streams that do not depend on order. */
export function hash(a, b) {
  let h = (Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  return (h ^ (h >>> 15)) >>> 0;
}

const NAMES = ['Kitamachi', 'Minato', 'Harbourside', 'Riverbend', 'Old Market', 'Sakaecho', 'Hillgate', 'Ferry Row'];

/** @param {number} seed @returns {District} */
export function generate(seed) {
  // Re-roll (deterministically) until the district is a good puzzle: enough
  // features to hunt, not so many the map is noise.
  for (let k = 0; k < 64; k++) {
    const d = build((seed + k * 7919) >>> 0);
    d.seed = seed >>> 0;
    const n = d.features.length;
    if (n >= 12 && n <= 22 && new Set(d.features.map((f) => f.cls)).size === CLS.length) return d;
  }
  const d = build(seed >>> 0); d.seed = seed >>> 0; return d;
}

/** @param {number} s @returns {District} */
function build(s) {
  const r = mulberry32(s);
  const cols = 3, rows = 3, P = 100;
  const WIDE = 16, NARROW = 9;
  const vw = Array.from({ length: cols + 1 }, () => (r() < 0.45 ? WIDE : NARROW));
  const hw = Array.from({ length: rows + 1 }, () => (r() < 0.45 ? WIDE : NARROW));
  vw[1 + ri(r, 0, cols - 2)] = WIDE;           // at least one main road each way
  hw[1 + ri(r, 0, rows - 2)] = WIDE;

  /** @type {Node[]} */ const nodes = [];
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++)            // ground rises away from the river (south)
      nodes.push({ id: j * (cols + 1) + i, x: i * P, y: j * P, elev: +(1.5 + j * 2.6 + r() * 2.2).toFixed(2) });
  const nid = (i, j) => j * (cols + 1) + i;
  /** @type {Edge[]} */ const edges = [];
  const eH = {}, eV = {};
  const cap = (w) => (w >= WIDE ? 3 : 1.2);
  for (let j = 0; j <= rows; j++) for (let i = 0; i < cols; i++) {
    eH[i + ',' + j] = edges.length;
    edges.push({ id: edges.length, a: nid(i, j), b: nid(i + 1, j), w: hw[j], cap: cap(hw[j]), len: P });
  }
  for (let i = 0; i <= cols; i++) for (let j = 0; j < rows; j++) {
    eV[i + ',' + j] = edges.length;
    edges.push({ id: edges.length, a: nid(i, j), b: nid(i, j + 1), w: vw[i], cap: cap(vw[i]), len: P });
  }

  // which blocks are open space and which holds the hospital
  const order = Array.from({ length: cols * rows }, (_, k) => k);
  for (let k = order.length - 1; k > 0; k--) { const m = ri(r, 0, k); [order[k], order[m]] = [order[m], order[k]]; }
  const parkBlk = order[0], schoolBlk = order[1], hospBlk = order[2];

  const blocks = [], buildings = [], spaces = [];
  for (let bj = 0; bj < rows; bj++) for (let bi = 0; bi < cols; bi++) {
    const id = bj * cols + bi;
    const x0 = bi * P + vw[bi] / 2 + 2, x1 = (bi + 1) * P - vw[bi + 1] / 2 - 2;
    const y0 = bj * P + hw[bj] / 2 + 2, y1 = (bj + 1) * P - hw[bj + 1] / 2 - 2;
    const kind = id === parkBlk ? 'park' : id === schoolBlk ? 'school' : id === hospBlk ? 'hospital' : 'built';
    blocks.push({ id, bi, bj, x0, y0, x1, y1, kind });
    if (kind === 'park' || kind === 'school') {
      spaces.push({ id: spaces.length, kind, x0, y0, x1, y1,
        cap: kind === 'park' ? 900 : 600,
        entry: [nid(bi, bj), nid(bi + 1, bj), nid(bi, bj + 1), nid(bi + 1, bj + 1)] });
      continue;
    }
    const mid = (y0 + y1) / 2;
    for (const front of ['s', 'n']) {
      const ry0 = front === 's' ? y0 : mid + 2, ry1 = front === 's' ? mid - 2 : y1;
      const streetE = front === 's' ? eH[bi + ',' + bj] : eH[bi + ',' + (bj + 1)];
      if (kind === 'hospital' && front === 's') {
        buildings.push(mk(buildings.length, id, x0 + 3, ry0 + 1, x1 - 3, ry1, 5, 'hospital', front, [streetE]));
        continue;
      }
      const n = ri(r, 2, 3);
      // split the row into n lots with jittered widths
      const cuts = [x0];
      for (let k = 1; k < n; k++) cuts.push(x0 + (x1 - x0) * (k / n) + (r() - 0.5) * 8);
      cuts.push(x1);
      let prev = -1;
      for (let k = 0; k < n; k++) {
        const attachedLeft = k > 0 && r() < 0.6;
        const set = r() * 2.5;               // front setback
        const bx0 = cuts[k] + (k > 0 && !attachedLeft ? 1.6 : 0);
        const bx1 = cuts[k + 1];
        const by0 = front === 's' ? ry0 + set : ry0 + r() * 3;
        const by1 = front === 's' ? ry1 - r() * 3 : ry1 - set;
        const st = ri(r, 2, 7);
        const use = r() < 0.5 ? 'mixed' : 'res';
        const fronts = [streetE];
        if (k === 0) fronts.push(eV[bi + ',' + bj]);
        if (k === n - 1) fronts.push(eV[(bi + 1) + ',' + bj]);
        const b = mk(buildings.length, id, bx0, by0, bx1, by1, st, use, front, fronts);
        // risk properties (the hidden truth)
        b.soft = use === 'mixed' ? r() < 0.3 : r() < 0.06;
        b.added = st <= 5 && r() < 0.18;
        b.tank = r() < 0.13;
        b.parapet = use === 'mixed' ? r() < 0.18 : r() < 0.04;
        if (prev >= 0) {
          buildings[prev].adj.push(b.id); b.adj.push(prev);
          if (attachedLeft) { buildings[prev].attached.push(b.id); b.attached.push(prev); }
        }
        prev = b.id;
        buildings.push(b);
      }
    }
  }
  for (const b of buildings) heights(b);

  // ground-truth feature list, in a stable order
  /** @type {Feature[]} */ const features = [];
  const add = (bid, cls, x, y, z) => features.push({ id: features.length, bid, cls, x: +x.toFixed(2), y: +y.toFixed(2), z: +z.toFixed(2) });
  for (const b of buildings) {
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    const fy = b.front === 's' ? b.y0 : b.y1;
    if (b.soft) add(b.id, 2, cx, fy, b.gf / 2);
    if (b.added) add(b.id, 1, ...addedBox(b).c);
    if (b.tank) { const t = tankBox(b); add(b.id, 0, (t[0] + t[2]) / 2, (t[1] + t[3]) / 2, (t[4] + t[5]) / 2); }
    if (b.parapet) add(b.id, 3, cx, fy, b.h + 0.9);
  }
  // pounding: attached neighbours at very different heights. The taller one's
  // floor slabs strike the shorter one's wall at its roof line.
  for (const b of buildings) for (const o of b.attached) {
    if (o < b.id) continue;
    const c = buildings[o];
    const sb = b.storeys + (b.added ? 1 : 0), sc = c.storeys + (c.added ? 1 : 0);
    if (Math.abs(sb - sc) < 3) continue;
    const lo = sb < sc ? b : c;
    const wx = b.x1 <= c.x0 + 0.01 ? b.x1 : b.x0;
    add(lo.id, 4, wx, (Math.max(b.y0, c.y0) + Math.min(b.y1, c.y1)) / 2, lo.h);
  }

  // hospitals: one in the district, two off-map reached through boundary nodes
  const hb = buildings.find((b) => b.use === 'hospital');
  const hblk = blocks[hb.blk];
  const hospitals = [
    { id: 0, name: 'District Hospital', node: nid(hblk.bi + (r() < 0.5 ? 0 : 1), hblk.bj), offmap: 0, bid: hb.id,
      beds: 0, accepts: [], needs: [], icu: ri(r, 6, 12), surgery: ri(r, 3, 6), dialysis: ri(r, 8, 16) },
    { id: 1, name: 'Harbour Hospital', node: nid(cols, ri(r, 1, rows - 1)), offmap: 5, beds: 4,
      accepts: ['icu', 'surgery', 'dialysis', 'general'], needs: ['power'] },
    { id: 2, name: 'Hill Medical Centre', node: nid(ri(r, 1, cols - 1), rows), offmap: 11, beds: 5,
      accepts: ['icu', 'surgery', 'dialysis', 'general'], needs: ['water'] }
  ];
  const depot = { name: 'Supply depot', node: nid(0, ri(r, 1, rows - 1)), offmap: 4 };

  // neighbourhoods: built blocks grouped by column
  const hoodNames = ['West', 'Central', 'East'];
  const hoods = [];
  for (let bi = 0; bi < cols; bi++) {
    const bl = blocks.filter((b) => b.bi === bi && (b.kind === 'built' || b.kind === 'hospital'));
    if (!bl.length) continue;
    const bs = buildings.filter((b) => bl.some((k) => k.id === b.blk) && b.use !== 'hospital');
    const pop = Math.max(150, Math.round(bs.reduce((a, b) => a + (b.x1 - b.x0) * (b.y1 - b.y0) * (b.storeys + (b.added ? 1 : 0)), 0) / 110 / 10) * 10);
    // gather at the street corner nearest the neighbourhood's centre of mass
    const cx = bs.reduce((a, b) => a + (b.x0 + b.x1) / 2, 0) / Math.max(1, bs.length);
    const cy = bs.reduce((a, b) => a + (b.y0 + b.y1) / 2, 0) / Math.max(1, bs.length);
    let best = 0, bd = 1e9;
    for (const n of nodes) {
      if (spaces.some((sp) => sp.entry.includes(n.id))) continue;
      const dd = (n.x - cx) ** 2 + (n.y - cy) ** 2;
      if (dd < bd && !hoods.some((h) => h.node === n.id)) { bd = dd; best = n.id; }
    }
    hoods.push({ id: hoods.length, name: hoodNames[bi], node: best, pop: Math.min(pop, 600), blocks: bl.map((b) => b.id) });
  }

  return { format: FORMAT, seed: s, name: NAMES[s % NAMES.length], cols, rows, P,
    nodes, edges, blocks, buildings, features, spaces, hospitals, depot, hoods,
    extent: { x0: -20, y0: -20, x1: cols * P + 20, y1: rows * P + 20 } };
}

function mk(id, blk, x0, y0, x1, y1, storeys, use, front, fronts) {
  return { id, blk, x0: +x0.toFixed(2), y0: +y0.toFixed(2), x1: +x1.toFixed(2), y1: +y1.toFixed(2),
    storeys, added: false, soft: false, tank: false, parapet: false, use, front, fronts,
    adj: [], attached: [], h: 0, hBase: 0, gf: STOREY };
}
/** @param {Building} b */
export function heights(b) {
  b.gf = b.soft ? SOFT_GF : STOREY;
  b.hBase = +(b.gf + (b.storeys - 1) * STOREY).toFixed(2);
  b.h = +(b.hBase + (b.added ? STOREY : 0)).toFixed(2);
}
/** The informal storey: a lighter box set back from the front, on part of the roof.
 *  @param {Building} b @returns {{box:number[],c:number[]}} box = [x0,y0,x1,y1,z0,z1] */
export function addedBox(b) {
  const w = b.x1 - b.x0, dpt = b.y1 - b.y0;
  const x0 = b.x0 + w * 0.12, x1 = b.x1 - w * 0.3;
  const y0 = b.front === 's' ? b.y0 + dpt * 0.3 : b.y0 + dpt * 0.08;
  const y1 = b.front === 's' ? b.y1 - dpt * 0.08 : b.y1 - dpt * 0.3;
  const box = [x0, y0, x1, y1, b.hBase, b.hBase + STOREY];
  return { box, c: [(x0 + x1) / 2, (y0 + y1) / 2, b.hBase + STOREY / 2] };
}
/** Rooftop tank / plant: a heavy mass near a back corner of the roof.
 *  @param {Building} b @param {number} [slot] @returns {number[]} [x0,y0,x1,y1,z0,z1] */
export function tankBox(b, slot = 0) {
  const s = 4.2;
  const x = slot ? b.x0 + 2.5 : b.x1 - 2.5 - s;
  const y = b.front === 's' ? b.y1 - 2.5 - s : b.y0 + 2.5;
  const top = b.h;
  return [x, y, x + s, y + s, top, top + 3.2];
}

// ---------------------------------------------------------------- graph
/** Adjacency list of open edges. @param {District} d @param {Set<number>} blocked */
export function adjacency(d, blocked) {
  const adj = d.nodes.map(() => []);
  for (const e of d.edges) {
    if (blocked && blocked.has(e.id)) continue;
    adj[e.a].push([e.b, e.id]); adj[e.b].push([e.a, e.id]);
  }
  return adj;
}
/** Edge between two nodes, or -1. */
export function edgeBetween(d, a, b) {
  for (const e of d.edges) if ((e.a === a && e.b === b) || (e.a === b && e.b === a)) return e.id;
  return -1;
}
/** Dijkstra over open edges. Returns distance (m) from src to every node, Infinity if cut off. */
export function distances(d, blocked, src) {
  const adj = adjacency(d, blocked);
  const dist = d.nodes.map(() => Infinity);
  dist[src] = 0;
  const done = new Set();
  for (;;) {
    let u = -1, bd = Infinity;
    for (let k = 0; k < dist.length; k++) if (!done.has(k) && dist[k] < bd) { bd = dist[k]; u = k; }
    if (u < 0) break;
    done.add(u);
    for (const [v, eid] of adj[u]) {
      const nd = bd + d.edges[eid].len;
      if (nd < dist[v]) dist[v] = nd;
    }
  }
  return dist;
}
