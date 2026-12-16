// Compose a 3D world from the sim's district: a pure function, no three.js,
// no DOM, no Math.random. Its output (the scene manifest, `brace-hd.scene.v1`)
// is what the renderer instantiates AND what tools/worldlint checks, so the
// linter judges exactly the world the player sees.
//
// The sim (apps/brace/src) is imported read-only. Nothing here feeds back into
// it: positions of risk features come from the sim's ground truth, and every
// kit part that depicts one is tagged with that feature's id (ADR-010, ADR-011).
//
// Coordinates are the sim's: metres, x east, y north, z up. Each item:
//   { i, kind:'box'|'part'|'flat', role, part?, bid, cls, fid, x,y,z, yaw, sx,sy,sz,
//     aabb:[x0,y0,z0,x1,y1,z1], col?, solid, group, support, rwc, layer, tags? }
// x,y,z is the base centre (a part's local origin); yaw turns about +z.
import { addedBox, tankBox, hash, STOREY } from '../../../brace/src/district.js';
import { PALETTE } from './artbible.js';

export const FORMAT = 'brace-hd.scene.v1';
export const ROAD_Z = -0.12;          // carriageway surface; blocks and sidewalks are at 0
export const BAY = 3.6;               // façade bay pitch (m)
const FACE = { s: 0, e: Math.PI / 2, n: Math.PI, w: -Math.PI / 2 };

const u01 = (a, b) => hash(a, b) / 4294967296;

/** AABB of a kit part bbox [x0,y0,z0,x1,y1,z1] under scale, yaw and translation. */
export function partAabb(bb, x, y, z, yaw, sx, sy, sz) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const px of [bb[0], bb[3]]) for (const py of [bb[1], bb[4]]) {
    const lx = px * sx, ly = py * sy;
    const wx = x + lx * c - ly * s, wy = y + lx * s + ly * c;
    x0 = Math.min(x0, wx); x1 = Math.max(x1, wx); y0 = Math.min(y0, wy); y1 = Math.max(y1, wy);
  }
  const r = (v) => Math.round(v * 1000) / 1000;
  return [r(x0), r(y0), r(z + bb[2] * sz), r(x1), r(y1), r(z + bb[5] * sz)];
}

/**
 * @param {import('../../../brace/src/district.js').District} d
 * @param {{skin:'city'|'grove', kit:any, change?:any, outcome?:{collapsed:Set<number>,blocked:Set<number>,flooded:Set<number>}|null}} o
 */
export function compose(d, o) {
  const skin = o.skin, K = o.kit.skins[skin].parts, P = PALETTE[skin].world;
  const items = [], surfaces = [];
  let n = 0;
  const has = (role) => !!K[role];
  const push = (it) => { it.i = n++; items.push(it); return it; };
  const box = (x0, y0, z0, x1, y1, z1, col, extra = {}) => push({
    kind: 'box', role: extra.role || 'box', bid: -1, cls: -1, fid: -1, x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: z0,
    yaw: 0, sx: x1 - x0, sy: y1 - y0, sz: z1 - z0, aabb: [x0, y0, z0, x1, y1, z1].map((v) => Math.round(v * 1000) / 1000),
    col, solid: true, group: 'g' + n, support: 'ground', rwc: 'structure', layer: 'base', ...extra });
  const part = (role, x, y, z, yaw = 0, sx = 1, sy = 1, sz = 1, extra = {}) => {
    const p = K[role];
    if (!p) return null;
    return push({ kind: 'part', role, part: p.name, bid: -1, cls: p.fema_cls ?? -1, fid: -1, x, y, z, yaw, sx, sy, sz,
      aabb: partAabb(p.bbox, x, y, z, yaw, sx, sy, sz), solid: true, group: 'g' + n, support: p.support,
      rwc: p.realWorldClass, layer: 'base', ...extra });
  };
  const flat = (x0, y0, x1, y1, z, col, role, extra = {}) => push({
    kind: 'flat', role, bid: -1, cls: -1, fid: -1, x: (x0 + x1) / 2, y: (y0 + y1) / 2, z, yaw: 0, sx: x1 - x0, sy: y1 - y0, sz: 0,
    aabb: [x0, y0, z, x1, y1, z], col, solid: false, group: 'flat', support: 'ground', rwc: role, layer: 'base', ...extra });

  // ------------------------------------------------------------ ground and streets
  const E = d.extent, M = 140;
  flat(E.x0 - M, E.y0 - M, E.x1 + M, E.y1 + M, ROAD_Z, P.ground, 'terrain');
  surfaces.push({ x0: E.x0 - M, y0: E.y0 - M, x1: E.x1 + M, y1: E.y1 + M, z: ROAD_Z, kind: 'terrain' });
  const W = d.nodes.map(() => 0);
  for (const e of d.edges) { W[e.a] = Math.max(W[e.a], e.w); W[e.b] = Math.max(W[e.b], e.w); }
  const edgeRect = (e) => {
    const a = d.nodes[e.a], b = d.nodes[e.b], h = e.w / 2;
    return a.y === b.y ? [Math.min(a.x, b.x), a.y - h, Math.max(a.x, b.x), a.y + h] : [a.x - h, Math.min(a.y, b.y), a.x + h, Math.max(a.y, b.y)];
  };
  const roads = d.edges.map((e) => ({ eid: e.id, rect: edgeRect(e), w: e.w, horiz: d.nodes[e.a].y === d.nodes[e.b].y }));
  for (const r of roads) {
    const [x0, y0, x1, y1] = r.rect;
    // carry the road out past the district edge so it does not end in a field
    const ex = (v, lo, hi) => (v <= lo + 0.01 ? lo - 30 : v >= hi - 0.01 ? hi + 30 : v);
    const X0 = r.horiz ? ex(x0, 0, d.cols * d.P) : x0, X1 = r.horiz ? ex(x1, 0, d.cols * d.P) : x1;
    const Y0 = r.horiz ? y0 : ex(y0, 0, d.rows * d.P), Y1 = r.horiz ? y1 : ex(y1, 0, d.rows * d.P);
    flat(X0, Y0, X1, Y1, ROAD_Z + 0.01, r.w >= 16 ? P.roadWide : P.road, 'road', { eid: r.eid });
    if (skin === 'city' && r.w >= 16) {      // dashed centre line, kept clear of the junctions
      const L = r.horiz ? x1 - x0 : y1 - y0;
      for (let t = 12; t < L - 12; t += 6) {
        const c = (r.horiz ? x0 : y0) + t;
        if (r.horiz) flat(c, r.rect[1] + r.w / 2 - 0.08, c + 3, r.rect[1] + r.w / 2 + 0.08, ROAD_Z + 0.09, P.marking, 'marking');
        else flat(r.rect[0] + r.w / 2 - 0.08, c, r.rect[0] + r.w / 2 + 0.08, c + 3, ROAD_Z + 0.09, P.marking, 'marking');
      }
    }
  }
  for (const nd of d.nodes) {
    const h = W[nd.id] / 2;
    flat(nd.x - h, nd.y - h, nd.x + h, nd.y + h, ROAD_Z + 0.05, P.road, 'junction', { node: nd.id });
    if (skin === 'city') {                     // zebra crossings on each approach
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const e = d.edges.find((ed) => (ed.a === nd.id || ed.b === nd.id) &&
          Math.sign(d.nodes[ed.a === nd.id ? ed.b : ed.a].x - nd.x) === dx && Math.sign(d.nodes[ed.a === nd.id ? ed.b : ed.a].y - nd.y) === dy);
        if (!e) continue;
        const hw = e.w / 2 - 0.6;
        for (let k = -hw; k <= hw - 0.5; k += 1.1) {
          if (dx) { const x = nd.x + dx * (h + 1.2); flat(Math.min(x, x + dx * 2.6), nd.y + k, Math.max(x, x + dx * 2.6), nd.y + k + 0.5, ROAD_Z + 0.09, P.marking, 'marking'); }
          else { const y = nd.y + dy * (h + 1.2); flat(nd.x + k, Math.min(y, y + dy * 2.6), nd.x + k + 0.5, Math.max(y, y + dy * 2.6), ROAD_Z + 0.09, P.marking, 'marking'); }
        }
      }
    }
  }

  // ------------------------------------------------------------ blocks
  for (const k of d.blocks) {
    const x0 = k.x0 - 2, y0 = k.y0 - 2, x1 = k.x1 + 2, y1 = k.y1 + 2;
    box(x0, y0, ROAD_Z, x1, y1, 0, P.walk, { role: 'plinth', rwc: 'sidewalk', group: 'plinth', solid: false, blk: k.id });
    surfaces.push({ x0, y0, x1, y1, z: 0, kind: 'block', blk: k.id });
    if (k.kind === 'built' || k.kind === 'hospital') flat(k.x0, k.y0, k.x1, k.y1, 0.01, P.lot, 'lot', { blk: k.id });
  }

  // ------------------------------------------------------------ buildings
  const occupied = [];                         // AABBs that props must keep clear of
  for (const b of d.buildings) buildingItems(b);

  function buildingItems(b) {
    const g = 'b' + b.id, tagB = { bid: b.id, group: g };
    const hosp = b.use === 'hospital';
    const wall = hosp ? P.hospital : P.walls[(b.id * (skin === 'city' ? 7 : 5) + b.blk) % P.walls.length];
    const fs = b.front === 's';
    const gf = b.gf, hBase = b.hBase;
    const feat = (cls) => d.features.find((f) => f.bid === b.id && f.cls === cls && !f.change);
    const fid = (cls) => { const f = feat(cls); return f ? f.id : -1; };
    const softTag = b.soft ? { cls: 2, fid: fid(2) } : {};
    const hospTag = hosp ? { hosp: { id: 0, ...pickH(d.hospitals[0]) } } : {};
    const attachedSide = (side) => b.attached.some((o) => {
      const c = d.buildings[o];
      return side === 'e' ? Math.abs(c.x0 - b.x1) < 0.05 : Math.abs(c.x1 - b.x0) < 0.05;
    });
    const closeSide = (side) => b.adj.some((o) => {
      const c = d.buildings[o];
      return side === 'e' ? c.x0 - b.x1 > 0.05 && c.x0 - b.x1 < 2.5 : b.x0 - c.x1 > 0.05 && b.x0 - c.x1 < 2.5;
    });
    const ex = { e: attachedSide('e') ? 0 : 0.1, w: attachedSide('w') ? 0 : 0.1 };
    // --- body. A soft storey is a recessed core under a full-width upper body,
    // carried on a line of columns at the front: the open ground floor.
    if (b.soft) {
      const rec = Math.min(3.2, (b.y1 - b.y0) * 0.3);
      const [cy0, cy1] = fs ? [b.y0 + rec, b.y1] : [b.y0, b.y1 - rec];
      box(b.x0, cy0, 0, b.x1, cy1, gf, P.core, { ...tagB, role: 'core', rwc: 'storey', storeyH: gf, ...softTag, layer: 'base' });
      box(b.x0, b.y0, gf, b.x1, b.y1, hBase, wall, { ...tagB, role: 'body', rwc: 'storey', storeyH: STOREY, support: 'columns', ...hospTag });
      const fyc = fs ? b.y0 + 0.4 : b.y1 - 0.4, span = b.x1 - b.x0 - 0.8, nc = Math.max(2, Math.ceil(span / 5) + 1);
      for (let k = 0; k < nc; k++) part('column', b.x0 + 0.4 + (span * k) / (nc - 1), fyc, 0, 0, 1, 1, gf, { ...tagB, ...softTag });
      // a car parked in the open bay, between the columns and the core (pilotis parking)
      if (b.use === 'res' && has('car_a') && span > 9) {
        const cyc = fs ? b.y0 + 0.6 + (rec - 0.6) / 2 : b.y1 - 0.6 - (rec - 0.6) / 2;
        if (rec >= 2.6) part(u01(b.id, 3) < 0.5 ? 'car_a' : (has('car_b') ? 'car_b' : 'car_a'), b.x0 + 0.4 + span / (nc - 1) / 2 + 0.2, cyc, 0, 0, 1, 1, 1,
          { group: 'pk' + b.id, bidNear: b.id });
      }
    } else {
      // a stone/render base course on the ground storey, the upper body above it
      box(b.x0, b.y0, 0, b.x1, b.y1, gf, hosp ? wall : P.base, { ...tagB, role: 'base', rwc: 'storey', storeyH: gf, ...hospTag });
      if (hBase > gf + 0.01) box(b.x0, b.y0, gf, b.x1, b.y1, hBase, wall, { ...tagB, role: 'body', rwc: 'storey', storeyH: STOREY, support: 'host', ...hospTag });
    }
    occupied.push([b.x0 - 1.4, b.y0 - 1.4, b.x1 + 1.4, b.y1 + 1.4]);
    // floor slab lips: the storey modules read from the street
    for (let k = 0; k < b.storeys; k++) {
      const z = k === 0 ? gf : gf + k * STOREY;
      if (z >= hBase - 0.01) break;
      box(b.x0 - ex.w, b.y0 - 0.1, z - 0.12, b.x1 + ex.e, b.y1 + 0.1, z + 0.12, P.slab, { ...tagB, role: 'slab', rwc: 'slab', support: 'host' });
    }
    // roof slab cap
    box(b.x0 - ex.w / 2, b.y0 - 0.05, hBase - 0.02, b.x1 + ex.e / 2, b.y1 + 0.05, hBase + 0.08, hosp ? P.hospRoof : P.roofs[(b.id * 3 + b.blk) % P.roofs.length], { ...tagB, role: 'roof', rwc: 'roof', support: 'host' });

    // --- façades
    const faces = [
      { side: 's', x0: b.x0, x1: b.x1, y: b.y0, len: b.x1 - b.x0 },
      { side: 'n', x0: b.x0, x1: b.x1, y: b.y1, len: b.x1 - b.x0 },
      { side: 'e', y0: b.y0, y1: b.y1, x: b.x1, len: b.y1 - b.y0 },
      { side: 'w', y0: b.y0, y1: b.y1, x: b.x0, len: b.y1 - b.y0 }
    ];
    for (const f of faces) {
      if ((f.side === 'e' || f.side === 'w') && attachedSide(f.side)) continue;   // party wall
      if ((f.side === 'e' || f.side === 'w') && closeSide(f.side)) continue;      // a 1.6 m gap: blank side wall
      const front = f.side === b.front, back = (f.side === 's' || f.side === 'n') && !front;
      const nb = Math.max(1, Math.floor((f.len - 1.2) / BAY)), pitch = f.len / nb;
      const at = (t) => (f.side === 's' || f.side === 'n')
        ? [f.side === 's' ? f.x0 + t : f.x1 - t, f.y] : [f.x, f.side === 'e' ? f.y0 + t : f.y1 - t];
      // pilasters every second bay (and at the corners): the structural grid
      // reads on the façade, which gives the big footprints a human scale
      const z0p = b.soft && front ? gf : 0;
      for (let k = 0; k <= nb; k += (k === nb - 1 ? 1 : 2)) {
        const o = 0.12, wdt = 0.22, [px, py] = at(Math.min(f.len - wdt, Math.max(wdt, pitch * k)));
        const out = { s: [0, -o], n: [0, o], e: [o, 0], w: [-o, 0] }[f.side];
        const along = f.side === 's' || f.side === 'n';
        const cx = px + out[0] / 2, cy = py + out[1] / 2;
        box(along ? cx - wdt : cx - o / 2, along ? cy - o / 2 : cy - wdt, z0p, along ? cx + wdt : cx + o / 2, along ? cy + o / 2 : cy + wdt, hBase,
          hosp ? P.slab : P.pilaster, { ...tagB, role: 'pilaster', rwc: 'pilaster', support: 'host' });
      }
      for (let s = 0; s < b.storeys; s++) {
        const z = s === 0 ? 0 : gf + (s - 1) * STOREY;
        for (let k = 0; k < nb; k++) {
          const [x, y] = at(pitch * (k + 0.5));
          const yaw = FACE[f.side];
          const h = hash(b.id * 131 + s, k * 7 + f.side.charCodeAt(0));
          if (s === 0) {
            if (b.soft && front) continue;                         // open: columns carry it
            if (b.soft) continue;                                   // recessed core: blank
            if (front && k === Math.floor(nb / 2)) { part('door', x, y, 0, yaw, 1, 1, 1, tagB); continue; }
            if (front && b.use === 'mixed' && pitch >= 3.1) { part('shop', x, y, 0, yaw, 1, 1, 1, tagB); continue; }
            if (front && hosp && k === Math.floor(nb / 2) + 1) { part('door', x, y, 0, yaw, 1, 1, 1, tagB); continue; }
          }
          if (s > 0 && front && b.use === 'res' && h % 3 === 0 && pitch >= 3.0) {
            part('balcony', x, y, z, yaw, 1, 1, 1, tagB);
            part('door', x, y, z, yaw, 1, 1, 1, tagB);
            continue;
          }
          part('win', x, y, z, yaw, 1.3, 1, 1, tagB);
          // wall AC units sit on brackets under a window, back and sides only
          if (s > 0 && !front && h % 19 === 0 && has('ac')) part('ac', x, y, z + 0.18, yaw, 1, 1, 1, tagB);
        }
      }
    }

    // --- informal added storey (vertical irregularity)
    let ab = null;
    if (b.added) {
      ab = addedBox(b).box;
      box(ab[0], ab[1], ab[4], ab[2], ab[3], ab[5], P.added, { ...tagB, role: 'added', rwc: 'storey', storeyH: STOREY,
        cls: 1, fid: fid(1), support: 'roof', supportBox: [b.x0, b.y0, b.x1, b.y1, hBase] });
      const fy = fs ? ab[1] : ab[3], by = fs ? ab[3] : ab[1];
      const w = ab[2] - ab[0], nw = Math.max(1, Math.floor(w / 3.2));
      for (let k = 0; k < nw; k++) {
        const x = ab[0] + (w * (k + 0.5)) / nw;
        part('win_added', x, fy, ab[4], fs ? 0 : Math.PI, 1, 1, 1, { ...tagB, cls: 1, fid: fid(1) });
        part('win_added', x, by, ab[4], fs ? Math.PI : 0, 1, 1, 1, { ...tagB, cls: 1, fid: fid(1) });
      }
      box(ab[0] - 0.08, ab[1] - 0.08, ab[5], ab[2] + 0.08, ab[3] + 0.08, ab[5] + 0.12, P.added, { ...tagB, role: 'roof', rwc: 'roof', cls: 1, fid: fid(1), support: 'host' });
    }

    // --- roof edge: heavy parapet (falling hazard) or a light coping
    const fy = fs ? b.y0 : b.y1, yawF = FACE[b.front];
    // roof-edge parts sit on the roof slab with their outer face flush with the wall
    const edgeRun = (side, x0, x1, y, kind, tag) => {
      const L = x1 - x0, dep = -K[kind].bbox[1], inn = { s: dep, n: -dep, e: -dep, w: dep }[side];
      if (side === 's' || side === 'n') part(kind, (x0 + x1) / 2, y + inn, hBase + 0.08, FACE[side], L, 1, 1, { ...tag, support: 'roof' });
      else part(kind, y + inn, (x0 + x1) / 2, hBase + 0.08, FACE[side], L, 1, 1, { ...tag, support: 'roof' });
    };
    const pTag = { ...tagB, cls: 3, fid: fid(3) };
    if (b.parapet && !b.added) edgeRun(b.front, b.x0, b.x1, fy, 'parapet', pTag);
    else edgeRun(b.front, b.x0, b.x1, fy, 'coping', tagB);
    if (b.parapet && b.added) {
      // the added storey is set back, so the hazard is a tall rooftop sign at the front edge
      const f = feat(3), need = f ? (f.z + 0.6 - (hBase + 0.08)) / K.sign.bbox[5] : 1;
      part('sign', (b.x0 + b.x1) / 2, fs ? b.y0 + 0.6 : b.y1 - 0.6, hBase + 0.08, yawF, 1, 1, Math.max(1, need), pTag);
    }
    edgeRun(fs ? 'n' : 's', b.x0, b.x1, fs ? b.y1 : b.y0, 'coping', tagB);
    if (!attachedSide('e')) edgeRun('e', b.y0, b.y1, b.x1, 'coping', tagB);
    if (!attachedSide('w')) edgeRun('w', b.y0, b.y1, b.x0, 'coping', tagB);

    // --- rooftop plant / tank (roof mass). The sim puts it at roof height b.h;
    // where the added storey does not reach under it, it stands on steel legs
    // from the main roof (a tank tower), so nothing floats.
    const chg = o.change && o.change.bid === b.id ? o.change : null;
    for (const [slot, f] of [[0, b.tank ? feat(0) : null], [1, chg]]) {
      if (!f) continue;
      const t = tankBox(b, slot), tTag = { ...tagB, cls: 0, fid: f.id };
      const it = part('plant', (t[0] + t[2]) / 2, (t[1] + t[3]) / 2, t[4], fs ? Math.PI : 0, 1, 1, 1,
        { ...tTag, support: 'roof' });
      if (it && ab && t[4] > hBase + 0.2) {
        const over = (x, y) => x >= ab[0] - 0.01 && x <= ab[2] + 0.01 && y >= ab[1] - 0.01 && y <= ab[3] + 0.01;
        for (const [x, y] of [[t[0] + 0.15, t[1] + 0.15], [t[2] - 0.15, t[1] + 0.15], [t[0] + 0.15, t[3] - 0.15], [t[2] - 0.15, t[3] - 0.15]])
          if (!over(x, y)) part('leg', x, y, hBase + 0.08, 0, 1, 1, t[4] - hBase - 0.08, { ...tTag, role: 'leg' });
        it.legs = true;
      }
    }

    // --- stair bulkhead: every flat-roofed mid-rise has one; it gives the roof a
    // human scale. Front-left quarter, clear of the tank slots (back) and the
    // added storey (which replaces it).
    if (!b.added && b.storeys >= 3 && !hosp && (b.x1 - b.x0) > 14 && (b.y1 - b.y0) > 18) {
      const bx0 = b.x0 + 2.2, bx1 = bx0 + 3.6, by0 = fs ? b.y0 + 4.5 : b.y1 - 7.7, by1 = by0 + 3.2;
      box(bx0, by0, hBase + 0.08, bx1, by1, hBase + 2.78, wall, { ...tagB, role: 'bulkhead', rwc: 'stair_bulkhead', support: 'roof' });
      box(bx0 - 0.1, by0 - 0.1, hBase + 2.78, bx1 + 0.1, by1 + 0.1, hBase + 2.92, P.slab, { ...tagB, role: 'slab', rwc: 'slab', support: 'host' });
      part('door', (bx0 + bx1) / 2, fs ? by0 : by1, hBase + 0.08, fs ? 0 : Math.PI, 1, 1, 1, tagB);
    }

    // --- hospital roof sign
    if (hosp) part('hosp_sign', (b.x0 + b.x1) / 2, fs ? b.y1 - 3 : b.y0 + 3, hBase + 0.08, yawF, 1, 1, 1, { ...tagB, ...hospTag });

    // --- Grove: a leafy or mushroom cap on huts with nothing on the roof
    if (skin === 'grove' && !b.tank && !b.added && !b.parapet && !hosp) {
      const w = b.x1 - b.x0, dp = b.y1 - b.y0, hc = Math.min(7, 0.32 * Math.min(w, dp));
      const role = b.id % 3 === 0 ? 'mushcap' : 'roofcap';
      // the cap stays inside its own footprint so it never reaches over a neighbour
      const bb = K[role].bbox;
      const sx = w / (bb[3] - bb[0]), sy = dp / (bb[4] - bb[1]), sz = hc / (bb[5] - bb[2]);
      part(role, (b.x0 + b.x1) / 2 - ((bb[0] + bb[3]) / 2) * sx, (b.y0 + b.y1) / 2 - ((bb[1] + bb[4]) / 2) * sy, hBase - 0.3 * hc - bb[2] * sz, 0, sx, sy, sz, { ...tagB, support: 'roof' });
    }
  }

  // pounding: the dark joint where the lower roof meets the taller wall
  for (const f of d.features) {
    if (f.cls !== 4 || f.change) continue;
    const lo = d.buildings[f.bid];
    const hi = d.buildings[lo.attached.find((o) => {
      const c = d.buildings[o];
      return Math.abs(c.x0 - f.x) < 0.05 || Math.abs(c.x1 - f.x) < 0.05;
    })];
    const ya = Math.max(lo.y0, hi ? hi.y0 : lo.y0), yb = Math.min(lo.y1, hi ? hi.y1 : lo.y1);
    const tag = { bid: lo.id, group: 'b' + lo.id, cls: 4, fid: f.id, allow: hi ? ['b' + hi.id] : [] };
    part('seam', f.x, (ya + yb) / 2, lo.h - 0.25, Math.PI / 2, yb - ya, 0.5, 0.6, tag);   // along the roof line
    const fy = lo.front === 's' ? lo.y0 : lo.y1;
    part('seam', f.x, fy, 0, FACE[lo.front], 0.3, 0.12, lo.h + 0.3, tag);                // down the façade
  }

  // ------------------------------------------------------------ hospitals off map, depot, open spaces
  const annex = (node, label, extra, colour) => {
    const nd = d.nodes[node], X = d.cols * d.P, Y = d.rows * d.P, h = W[node] / 2 + 10, m = 8;
    let x0, y0, x1, y1;
    if (nd.x >= X - 0.01) { x0 = nd.x + h; x1 = x0 + 14; y0 = nd.y + 8; y1 = y0 + 20; }
    else if (nd.x <= 0.01) { x1 = nd.x - h; x0 = x1 - 14; y0 = nd.y + 8; y1 = y0 + 20; }
    else if (nd.y >= Y - 0.01) { y0 = nd.y + h; y1 = y0 + 14; x0 = nd.x + 8; x1 = x0 + 20; }
    else { y1 = nd.y - h; y0 = y1 - 14; x0 = nd.x + 8; x1 = x0 + 20; }
    const it = box(x0, y0, 0, x1, y1, 3 * STOREY, colour, { role: 'annex', rwc: 'storey', storeyH: STOREY, group: 'an' + node, label, ...extra });
    box(x0 - m, y0 - m, ROAD_Z, x1 + m, y1 + m, 0, P.walk, { role: 'plinth', rwc: 'sidewalk', group: 'plinth', solid: false });
    surfaces.push({ x0: x0 - m, y0: y0 - m, x1: x1 + m, y1: y1 + m, z: 0, kind: 'annex' });
    box(x0 - 0.05, y0 - 0.05, 3 * STOREY - 0.02, x1 + 0.05, y1 + 0.05, 3 * STOREY + 0.08, P.roof, { role: 'roof', rwc: 'roof', group: 'an' + node, support: 'host' });
    occupied.push([x0 - m, y0 - m, x1 + m, y1 + m]);
    return { it, x0, y0, x1, y1 };
  };
  for (const h of d.hospitals.slice(1)) {
    const a = annex(h.node, h.name, { hosp: { id: h.id, ...pickH(h) } }, P.hospital);
    part('hosp_sign', (a.x0 + a.x1) / 2, (a.y0 + a.y1) / 2, 3 * STOREY + 0.08, 0, 1, 1, 1, { group: 'an' + h.node, hosp: a.it.hosp });
  }
  const dep = annex(d.depot.node, d.depot.name, { depot: true }, P.warehouse);
  part('truck', (dep.x0 + dep.x1) / 2, dep.y0 - 4, 0, 0, 1, 1, 1, { depot: true });

  for (const s of d.spaces) {
    const park = s.kind === 'park';
    flat(s.x0, s.y0, s.x1, s.y1, 0.01, park ? P.lawn : P.field, park ? 'lawn' : 'field',
      park ? { shelter: { beds: 4, accepts: ['general'], needs: ['water', 'food'] }, space: s.id } : { space: s.id });
    const cx = (s.x0 + s.x1) / 2, cy = (s.y0 + s.y1) / 2;
    if (park) {
      flat(cx - 1.5, s.y0, cx + 1.5, s.y1, 0.05, P.path, 'path');
      flat(s.x0, cy - 1.5, s.x1, cy + 1.5, 0.05, P.path, 'path');
      flat(cx + 8, cy + 8, cx + 26, cy + 20, 0.09, P.water, 'pond');
      // tree clusters in the four lawns, kept off the paths
      for (let k = 0; k < 18; k++) {
        const qx = k % 2 ? 1 : -1, qy = (k >> 1) % 2 ? 1 : -1;
        const x = cx + qx * (6 + u01(s.id * 97 + k, 1) * ((s.x1 - s.x0) / 2 - 12));
        const y = cy + qy * (6 + u01(s.id * 97 + k, 2) * ((s.y1 - s.y0) / 2 - 12));
        tree(x, y, k);
      }
      for (let k = 0; k < 4; k++) part('bench', cx + (k < 2 ? -1 : 1) * 3.2, cy + (k % 2 ? 9 : -9), 0, Math.PI / 2 * (k < 2 ? 1 : -1), 1, 1, 1);
      if (has('animal')) for (let k = 0; k < 7; k++)
        part('animal', cx - 20 + u01(k, 31) * 14, cy - 22 + u01(k, 32) * 12, 0, u01(k, 33) * 6.28, 1, 1, 1, { layer: 'ambient', anim: 'graze' });
    } else {
      // a playing field: track ring and pitch, goals at both ends
      flat(s.x0 + 4, s.y0 + 4, s.x1 - 4, s.y1 - 4, 0.05, P.track, 'track');
      flat(s.x0 + 8, s.y0 + 8, s.x1 - 8, s.y1 - 8, 0.09, P.field, 'pitch');
      if (skin === 'city') {
        flat(cx - 0.08, s.y0 + 8, cx + 0.08, s.y1 - 8, 0.13, P.marking, 'marking');
        part('goal', s.x0 + 9.6, cy, 0, Math.PI / 2, 1, 1, 1);
        part('goal', s.x1 - 9.6, cy, 0, -Math.PI / 2, 1, 1, 1);
      } else for (let k = 0; k < 5; k++) part('goal', cx - 16 + k * 8, cy + (k % 2 ? 10 : -10), 0, 0, 1, 1, 1);
      for (const [x, y] of [[s.x0 + 2, s.y0 + 2], [s.x1 - 2, s.y0 + 2], [s.x0 + 2, s.y1 - 2], [s.x1 - 2, s.y1 - 2]]) tree(x, y, x + y);
    }
  }

  // ------------------------------------------------------------ street furniture along the block edges
  function clear(x, y, r) {
    return !occupied.some((a) => x + r > a[0] && x - r < a[2] && y + r > a[1] && y - r < a[3]);
  }
  function tree(x, y, k) {
    const role = (hash(Math.round(x * 10), Math.round(y * 10) + k) & 1) ? 'tree_a' : 'tree_b';
    const s = 0.85 + u01(Math.round(x), Math.round(y)) * 0.3;
    const r = ((K[role].bbox[3] - K[role].bbox[0]) / 2) * s + 0.3;
    if (!clear(x, y, r)) return;
    part(role, x, y, 0, u01(Math.round(y), Math.round(x)) * 6.28, s, s, s, { layer: 'base', anim: 'sway' });
    occupied.push([x - r, y - r, x + r, y + r]);
  }
  for (const k of d.blocks) {
    const x0 = k.x0 - 1.1, x1 = k.x1 + 1.1, y0 = k.y0 - 1.1, y1 = k.y1 + 1.1;
    const runs = [[x0, y0, x1, y0, 's'], [x0, y1, x1, y1, 'n'], [x0, y0, x0, y1, 'w'], [x1, y0, x1, y1, 'e']];
    runs.forEach(([ax, ay, bx, by, side], r) => {
      const L = Math.hypot(bx - ax, by - ay);
      for (let t = 9; t < L - 6; t += 12) {
        const x = ax + ((bx - ax) * t) / L, y = ay + ((by - ay) * t) / L;
        const h = hash(k.id * 17 + r, Math.round(t));
        const out = FACE[side];                      // lamp arm points to the road
        if (h % 4 === 0 && has('lamp')) { if (clear(x, y, 0.5)) { part('lamp', x, y, 0, out, 1, 1, 1, { anim: 'light' }); occupied.push([x - 0.5, y - 0.5, x + 0.5, y + 0.5]); } }
        else if (h % 4 === 1 && has('pole')) { if (clear(x, y, 0.95)) { part('pole', x, y, 0, FACE[side] + Math.PI / 2, 1, 1, 1); occupied.push([x - 0.95, y - 0.95, x + 0.95, y + 0.95]); } }
        else if (h % 4 === 2) tree(x, y, r);
      }
    });
  }
  // parked cars along kerbs (City) or carts at the path edge (Grove)
  for (const r of roads) {
    if (!has('car_a')) break;
    const [x0, y0, x1, y1] = r.rect, L = r.horiz ? x1 - x0 : y1 - y0;
    for (let t = 16; t < L - 16; t += 11) {
      const h = hash(r.eid * 31, t);
      if (h % 3) continue;
      const side = h & 4 ? 1 : -1, role = (h & 8) && has('car_b') ? 'car_b' : 'car_a';
      const off = r.w / 2 - 1.3;
      const x = r.horiz ? x0 + t : (x0 + x1) / 2 + side * off, y = r.horiz ? (y0 + y1) / 2 + side * off : y0 + t;
      part(role, x, y, ROAD_Z, r.horiz ? (side > 0 ? Math.PI : 0) : (side > 0 ? -Math.PI / 2 : Math.PI / 2), 1, 1, 1, { eid: r.eid, parked: true });
    }
  }
  // people on sidewalks and in the park (ambient; animated by the renderer)
  if (has('person')) for (let k = 0; k < 46; k++) {
    const blk = d.blocks[hash(k, 3) % d.blocks.length];
    const side = hash(k, 5) % 4, t = u01(k, 7);
    const x = side < 2 ? blk.x0 - 1 + t * (blk.x1 - blk.x0 + 2) : (side === 2 ? blk.x0 - 1.0 : blk.x1 + 1.0);
    const y = side >= 2 ? blk.y0 - 1 + t * (blk.y1 - blk.y0 + 2) : (side === 0 ? blk.y0 - 1.0 : blk.y1 + 1.0);
    if (!clear(x, y, 0.3)) continue;
    part('person', x, y, 0, side < 2 ? Math.PI / 2 * (hash(k, 9) & 1 ? 1 : -1) : (hash(k, 9) & 1 ? 0 : Math.PI), 1, 1, 1,
      { layer: 'ambient', anim: 'walk', walk: { blk: blk.id, side, t } });
  }
  if (has('bird')) for (let k = 0; k < 9; k++)
    part('bird', 60 + u01(k, 41) * 180, 60 + u01(k, 42) * 180, 38 + u01(k, 43) * 14, u01(k, 44) * 6.28, 1.4, 1.4, 1.4,
      { layer: 'ambient', anim: 'fly', solid: false, support: 'air' });

  // ------------------------------------------------------------ after the hazard
  if (o.outcome) afterHazard(o.outcome);
  function gz(x, y) {
    let z = -Infinity;
    for (const q of surfaces) if (x >= q.x0 && x <= q.x1 && y >= q.y0 && y <= q.y1) z = Math.max(z, q.z);
    return z;
  }
  /** Rest a rotated part on the surface under the centre of its footprint. */
  function snap(it) {
    if (!it) return;
    const dz = gz((it.aabb[0] + it.aabb[3]) / 2, (it.aabb[1] + it.aabb[4]) / 2) - it.aabb[2];
    it.z = Math.round((it.z + dz) * 1000) / 1000; it.aabb[2] = Math.round((it.aabb[2] + dz) * 1000) / 1000; it.aabb[5] = Math.round((it.aabb[5] + dz) * 1000) / 1000;
  }
  function afterHazard(out) {
    // nobody is drawn standing in the rubble (no casualty depiction, rule 10)
    for (let k = items.length - 1; k >= 0; k--) {
      const it = items[k];
      if (it.role !== 'person') continue;
      if ([...out.collapsed].some((bid) => { const b = d.buildings[bid]; return it.x > b.x0 - 4 && it.x < b.x1 + 4 && it.y > b.y0 - 4 && it.y < b.y1 + 4; })) items.splice(k, 1);
    }
    // debris: a ring of rubble round each failed building, and piles across every closed street
    for (const bid of out.collapsed) {
      const b = d.buildings[bid];
      // the mound: broken slabs heaped over the footprint, highest in the middle
      const nx = Math.max(2, Math.round((b.x1 - b.x0) / 7)), ny = Math.max(2, Math.round((b.y1 - b.y0) / 7));
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        const x = b.x0 + ((i + 0.5) * (b.x1 - b.x0)) / nx, y = b.y0 + ((j + 0.5) * (b.y1 - b.y0)) / ny;
        const mid = 1 - Math.hypot((i + 0.5) / nx - 0.5, (j + 0.5) / ny - 0.5);
        const s = 2.4 + 1.6 * mid + u01(bid * 31 + i, j) * 0.8;
        snap(part((i + j) & 1 ? 'debris_a' : 'debris_b', x, y, 0, u01(bid, i * 17 + j) * 6.28, s, s, s * (0.8 + mid), { group: 'rubble', rubble: true, bidNear: bid, layer: 'post' }));
      }
      const m = Math.round((b.x1 - b.x0 + b.y1 - b.y0) / 3);
      for (let k = 0; k < m; k++) {
        const a = (k / m) * Math.PI * 2, rx = (b.x1 - b.x0) / 2 + 1.5, ry = (b.y1 - b.y0) / 2 + 1.5;
        const x = (b.x0 + b.x1) / 2 + Math.cos(a) * rx * (0.8 + 0.3 * u01(bid, k)), y = (b.y0 + b.y1) / 2 + Math.sin(a) * ry * (0.8 + 0.3 * u01(k, bid));
        const s = 1.2 + u01(bid * 7, k) * 1.4;
        snap(part(k & 1 ? 'debris_a' : 'debris_b', x, y, 0, u01(bid, k + 99) * 6.28, s, s, s * 0.9, { group: 'rubble', rubble: true, bidNear: bid, layer: 'post' }));
      }
    }
    for (const eid of out.blocked) {
      const r = roads[eid];
      if (out.flooded && out.flooded.has(eid)) {
        const [x0, y0, x1, y1] = r.rect;
        flat(x0, y0, x1, y1, ROAD_Z + 0.35, P.water, 'flood', { eid, blockedBy: 'water', layer: 'post' });
        continue;
      }
      const [x0, y0, x1, y1] = r.rect;
      // the pile sits where the fallen building faces the street
      const src = [...out.collapsed].map((bid) => d.buildings[bid]).find((b) => b.fronts.includes(eid));
      const c = src ? (r.horiz ? Math.min(x1 - 8, Math.max(x0 + 8, (src.x0 + src.x1) / 2)) : Math.min(y1 - 8, Math.max(y0 + 8, (src.y0 + src.y1) / 2))) : (r.horiz ? (x0 + x1) / 2 : (y0 + y1) / 2);
      for (let k = 0; k < 9; k++) {
        const along = c + (k - 4) * 2.1, across = ((k * 5) % 9 - 4) / 4 * (r.w / 2 - 1.2);
        const x = r.horiz ? along : (x0 + x1) / 2 + across, y = r.horiz ? (y0 + y1) / 2 + across : along;
        const s = 1.3 + u01(eid * 13, k) * 1.2;
        snap(part(k & 1 ? 'debris_a' : 'debris_b', x, y, ROAD_Z, u01(eid, k) * 6.28, s, s, s, { group: 'rubble', rubble: true, eid, blockedBy: 'debris', layer: 'post' }));
      }
    }
  }

  return { format: FORMAT, seed: d.seed, skin, change: o.change ? o.change.id : -1, items, surfaces, roads: roads.map((r) => ({ eid: r.eid, rect: r.rect, w: r.w })),
    collapsed: o.outcome ? [...o.outcome.collapsed].sort((a, b) => a - b) : [], blocked: o.outcome ? [...o.outcome.blocked].sort((a, b) => a - b) : [] };
}

function pickH(h) {
  const o = { name: h.name, node: h.node, beds: h.beds, accepts: h.accepts.slice(), needs: h.needs.slice() };
  for (const k of ['icu', 'surgery', 'dialysis']) if (h[k] != null) o[k] = h[k];
  return o;
}
