// World-coherence rules for Brace HD (R-P029-7). Deterministic checks on the
// scene manifest that apps/brace-hd/src/world/compose.js produces and the
// renderer instantiates. A rule returns findings; `error` blocks the build,
// `warn` is reported. Rule set: research/R-brace-02-viral-ai3d-qa.md §4b.
//
//  1 grounded            nothing floats or sinks (2 cm), roof items rest on a roof or on legs
//  2 no_interpenetration solids of different objects do not overlap (allowed pairs listed)
//  3 scale               storeys, doors, windows, people, cars, trees within real ranges
//  4 structural          added storey within the roof below; soft storeys carried by columns;
//                        tanks/AC only on roofs or brackets; wall parts on a wall
//  5 label_truth         every risk feature is depicted by a part tagged with its id and class,
//                        no tagged part without a feature, and each is visible from a game camera
//  6 road_graph          after the event: all key places connected, a route exists for every
//                        neighbourhood, and every closed street shows debris or water
//  7 facility            hospital/shelter tags match the triage data the game scores with
//  8 palette             every colour within dE 10 of the skin's art bible
//  9 setting             only the skin's own kit; no props from the other setting
// 10 ethics              no figures under rubble; no casualty depiction
// 11 perf_budget         draw calls, triangles, instances within budget
// 12 licence             every part used has a licence and a source on record
import { SCALE, FORBIDDEN, PALETTE, BUDGET, TOL } from '../../apps/brace-hd/src/world/artbible.js';
import { connected } from '../../apps/brace/src/risk.js';
import { adjacency } from '../../apps/brace/src/district.js';
import { scenario } from '../../apps/brace/src/triage.js';
import { basis, project, NEAR } from '../../apps/brace/src/cam.js';
import { fitCam } from '../../apps/brace/src/view.js';

const round = (v) => Math.round(v * 1000) / 1000;

/** Surfaces and roof tops under a point. */
function groundZ(m, x, y) {
  let z = -Infinity;
  for (const s of m.surfaces) if (x >= s.x0 - 1e-6 && x <= s.x1 + 1e-6 && y >= s.y0 - 1e-6 && y <= s.y1 + 1e-6) z = Math.max(z, s.z);
  return z;
}
const SOLID_BOX = new Set(['base', 'body', 'core', 'added', 'annex', 'roof', 'slab', 'bulkhead']);
function topsUnder(m, x, y, bid) {
  const out = [];
  for (const it of m.items) if (it.kind === 'box' && SOLID_BOX.has(it.role) && (bid == null || it.bid === bid || bid < 0)) {
    const a = it.aabb;
    if (x >= a[0] - 0.01 && x <= a[3] + 0.01 && y >= a[1] - 0.01 && y <= a[4] + 0.01) out.push(a[5]);
  }
  return out;
}

/** Snap free-standing items that float or sink a little back onto their surface (safe auto-fix). */
export function autofix(m) {
  const fixes = [];
  for (const it of m.items) {
    if (it.kind !== 'part' || it.support !== 'ground') continue;
    const g = groundZ(m, (it.aabb[0] + it.aabb[3]) / 2, (it.aabb[1] + it.aabb[4]) / 2), dz = g - it.aabb[2];
    if (Math.abs(dz) > TOL.ground && Math.abs(dz) < 0.6) {
      it.z = round(it.z + dz); it.aabb[2] = round(it.aabb[2] + dz); it.aabb[5] = round(it.aabb[5] + dz);
      fixes.push({ rule: 'grounded', i: it.i, role: it.role, dz: round(dz) });
    }
  }
  return fixes;
}

// ---------------------------------------------------------------- 1 grounded
function grounded(m, out) {
  for (const it of m.items) {
    if (it.kind === 'flat' || it.role === 'plinth' || it.support === 'air' || it.layer === 'ambient' && it.anim === 'fly') continue;
    const a = it.aabb, cx = (a[0] + a[3]) / 2, cy = (a[1] + a[4]) / 2;
    if (it.support === 'ground') {
      const g = groundZ(m, cx, cy);
      if (Math.abs(a[2] - g) > TOL.ground) out.push({ rule: 'grounded', level: 'error', i: it.i, role: it.role, msg: `${it.role} base at ${a[2]} m, ground at ${g} m` });
    } else if (it.support === 'roof') {
      if (it.role === 'leg') continue;
      const tops = topsUnder(m, cx, cy, it.bid);
      const embed = it.role === 'roofcap' || it.role === 'mushcap' ? (a[5] - a[2]) * 0.45 : 0;
      const ok = tops.some((t) => a[2] <= t + TOL.ground && a[2] >= t - embed - TOL.ground);
      if (!ok && !it.legs) out.push({ rule: 'grounded', level: 'error', i: it.i, role: it.role, msg: `${it.role} on building ${it.bid} rests on no roof (base ${a[2]} m; roofs under it at ${tops.join(', ') || 'none'})` });
      if (it.legs) {
        const legs = m.items.filter((l) => l.role === 'leg' && l.fid === it.fid && l.bid === it.bid);
        if (!legs.length) out.push({ rule: 'grounded', level: 'error', i: it.i, role: it.role, msg: 'raised roof plant has no legs' });
        for (const l of legs) {
          const lt = topsUnder(m, l.x, l.y, l.bid);
          if (!lt.some((t) => Math.abs(l.aabb[2] - t) <= TOL.ground)) out.push({ rule: 'grounded', level: 'error', i: l.i, role: 'leg', msg: `leg base ${l.aabb[2]} m is not on a roof (${lt.join(', ')})` });
          if (Math.abs(l.aabb[5] - it.aabb[2]) > TOL.ground) out.push({ rule: 'grounded', level: 'error', i: l.i, role: 'leg', msg: `leg top ${l.aabb[5]} m does not meet the plant at ${it.aabb[2]} m` });
        }
      }
    }
  }
}

// ---------------------------------------------------------------- 2 no_interpenetration
/** Collision shapes: a tree is a trunk plus a canopy, not one big box. */
function shapes(it, kit) {
  const a = it.aabb;
  if (it.rwc === 'tree') {      // trunk + a canopy box that does not grow with the yaw
    const s = it.sz, crown = 2.4 * s, cx = it.x, cy = it.y, r = 0.35 * s;
    const bb = kit.skins[it._skin].parts[it.role].bbox, h = Math.max(-bb[0], bb[3], -bb[1], bb[4]) * s * 0.92;
    return [[cx - r, cy - r, a[2], cx + r, cy + r, a[2] + crown], [cx - h, cy - h, a[2] + crown, cx + h, cy + h, a[5]]];
  }
  if (it.rwc === 'street_lamp' || it.rwc === 'lantern_post' || it.rwc === 'utility_pole') {   // pole, plus the arm up high
    const cx = it.x, cy = it.y;
    return [[cx - 0.2, cy - 0.2, a[2], cx + 0.2, cy + 0.2, a[5]], [a[0], a[1], a[5] - 1.0, a[3], a[4], a[5]]];
  }
  return [a];
}
function overlap(p, q, tol) {
  return Math.min(p[3], q[3]) - Math.max(p[0], q[0]) > tol && Math.min(p[4], q[4]) - Math.max(p[1], q[1]) > tol && Math.min(p[5], q[5]) - Math.max(p[2], q[2]) > tol;
}
/** Coplanar ground decals of different kinds that overlap must sit >= 3 cm apart or they z-fight (flicker). */
function zfight(m, out) {
  const flats = m.items.filter((it) => it.kind === 'flat' && it.layer !== 'post' && it.role !== 'terrain');
  for (let i = 0; i < flats.length; i++) for (let j = i + 1; j < flats.length; j++) {
    const A = flats[i], B = flats[j];
    if (A.col === B.col) continue;                       // same colour: no visible fight
    if (Math.abs(A.z - B.z) >= 0.03) continue;
    const a = A.aabb, b = B.aabb;
    const o = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[3], b[3]), Math.min(a[4], b[4])];
    if (o[2] - o[0] <= 0.01 || o[3] - o[1] <= 0.01) continue;
    const top = Math.max(A.z, B.z);
    if (flats.some((C) => C.z >= top + 0.03 && C.aabb[0] <= o[0] + 1e-6 && C.aabb[1] <= o[1] + 1e-6 && C.aabb[3] >= o[2] - 1e-6 && C.aabb[4] >= o[3] - 1e-6)) continue;   // hidden under a decal above
    out.push({ rule: 'no_interpenetration', level: 'error', i: A.i, j: B.i, msg: `${A.role} and ${B.role} are coplanar (${A.z} vs ${B.z} m) and will z-fight` });
  }
}
function interpenetration(m, out, kit) {
  zfight(m, out);
  const solids = m.items.filter((it) => it.solid && it.kind !== 'flat' && it.role !== 'plinth' && it.layer !== 'ambient' && !it.rubble);
  const cell = 12, grid = new Map();
  const sh = solids.map((it) => shapes({ ...it, _skin: m.skin }, kit));
  solids.forEach((it, k) => {
    const a = it.aabb;
    for (let gx = Math.floor(a[0] / cell); gx <= Math.floor(a[3] / cell); gx++)
      for (let gy = Math.floor(a[1] / cell); gy <= Math.floor(a[4] / cell); gy++) {
        const key = gx + ',' + gy;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(k);
      }
  });
  const seen = new Set();
  for (const list of grid.values()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const A = solids[list[i]], B = solids[list[j]];
    if (A.group === B.group) continue;
    if ((A.allow || []).includes(B.group) || (B.allow || []).includes(A.group)) continue;
    const key = Math.min(A.i, B.i) + ':' + Math.max(A.i, B.i);
    if (seen.has(key)) continue;
    seen.add(key);
    const hit = sh[list[i]].some((p) => sh[list[j]].some((q) => overlap(p, q, 0.02)));
    if (hit) out.push({ rule: 'no_interpenetration', level: 'error', i: A.i, j: B.i, msg: `${A.role}${A.bid >= 0 ? ' (b' + A.bid + ')' : ''} intersects ${B.role}${B.bid >= 0 ? ' (b' + B.bid + ')' : ''}` });
  }
}

// ---------------------------------------------------------------- 3 scale
function scale(m, out, kit) {
  const parts = kit.skins[m.skin].parts;
  for (const it of m.items) {
    if (it.storeyH != null) {
      const r = SCALE.storey;
      if (it.storeyH < r.min || it.storeyH > r.max) out.push({ rule: 'scale', level: 'error', i: it.i, msg: `storey ${it.storeyH} m outside ${r.min}-${r.max}` });
      continue;
    }
    if (it.kind !== 'part') continue;
    const r = SCALE[it.rwc]; if (!r) continue;
    const p = parts[it.role], bb = p.bbox;
    const h = (p.h ?? (bb[5] - bb[2])) * it.sz, len = Math.max(p.length ?? 0, (bb[3] - bb[0]) * it.sx, (bb[4] - bb[1]) * it.sy);
    const v = r.dim === 'h' ? h : len;
    if (v < r.min - 1e-6 || v > r.max + 1e-6) out.push({ rule: 'scale', level: 'error', i: it.i, role: it.role, msg: `${it.rwc} ${r.dim} ${round(v)} m outside ${r.min}-${r.max} m` });
  }
}

// ---------------------------------------------------------------- 4 structural
function structural(m, out) {
  const byB = new Map();
  for (const it of m.items) if (it.bid >= 0) { if (!byB.has(it.bid)) byB.set(it.bid, []); byB.get(it.bid).push(it); }
  const EDGE = ['leg', 'coping', 'parapet', 'roofcap', 'mushcap', 'roof', 'slab'];
  const onRoof = (it) => (it.support === 'roof' || it.role === 'added') && !EDGE.includes(it.role);
  for (const [bid, list] of byB) {
    // things on the same roof must not run into each other (a tank into the added storey, a sign into a bulkhead)
    const roof = list.filter(onRoof);
    for (let i = 0; i < roof.length; i++) for (let j = i + 1; j < roof.length; j++) {
      const A = roof[i], B = roof[j];
      if (A.fid >= 0 && A.fid === B.fid) continue;
      if (overlap(A.aabb, B.aabb, 0.05)) out.push({ rule: 'structural', level: 'error', i: A.i, msg: `${A.role} and ${B.role} on the roof of b${bid} run into each other` });
    }
    for (const it of list) {
      if (it.role === 'added' && it.supportBox) {
        const [x0, y0, x1, y1] = it.supportBox, a = it.aabb, o = TOL.overhang;
        if (a[0] < x0 - o || a[1] < y0 - o || a[3] > x1 + o || a[4] > y1 + o)
          out.push({ rule: 'structural', level: 'error', i: it.i, msg: `added storey on b${bid} overhangs its support by more than ${o} m` });
        if (Math.abs(a[2] - it.supportBox[4]) > TOL.ground) out.push({ rule: 'structural', level: 'error', i: it.i, msg: `added storey on b${bid} does not sit on the roof` });
      }
      if (it.role === 'body' && it.support === 'columns') {
        const cols = list.filter((c) => c.role === 'column');
        const core = list.find((c) => c.role === 'core');
        if (cols.length < 2) out.push({ rule: 'structural', level: 'error', i: it.i, msg: `soft storey on b${bid} has ${cols.length} columns` });
        for (const c of cols) if (Math.abs(c.aabb[5] - it.aabb[2]) > TOL.ground) out.push({ rule: 'structural', level: 'error', i: c.i, msg: `column under b${bid} is ${round(c.aabb[5])} m tall, floor above at ${it.aabb[2]} m` });
        if (!core || Math.abs(core.aabb[5] - it.aabb[2]) > TOL.ground) out.push({ rule: 'structural', level: 'error', i: it.i, msg: `soft storey on b${bid} has no core reaching the floor above` });
        // the open bay must still be carried: columns spaced no wider than 7.5 m
        const xs = cols.map((c) => c.x).sort((a, b) => a - b);
        for (let k = 1; k < xs.length; k++) if (xs[k] - xs[k - 1] > 7.5) out.push({ rule: 'structural', level: 'error', i: it.i, msg: `soft storey on b${bid}: ${round(xs[k] - xs[k - 1])} m between columns` });
      }
      if (it.rwc === 'roof_tank' || it.rwc === 'honey_pot') if (it.support !== 'roof') out.push({ rule: 'structural', level: 'error', i: it.i, msg: 'roof mass not on a roof' });
      if (it.rwc === 'ac_unit' || it.rwc === 'flower_box') if (it.support !== 'bracket') out.push({ rule: 'structural', level: 'error', i: it.i, msg: 'AC unit not on a bracket' });
      if (it.kind === 'part' && (it.support === 'wall' || it.support === 'bracket' || it.support === 'cantilever')) {
        const z = it.support === 'bracket' ? it.z - 0.18 : it.z;
        const host = list.some((h) => h.kind === 'box' && SOLID_BOX.has(h.role) && it.x >= h.aabb[0] - 0.05 && it.x <= h.aabb[3] + 0.05 &&
          it.y >= h.aabb[1] - 0.05 && it.y <= h.aabb[4] + 0.05 && z >= h.aabb[2] - 0.05 && z <= h.aabb[5] + 0.05);
        if (!host && it.role !== 'seam') out.push({ rule: 'structural', level: 'error', i: it.i, msg: `${it.role} on b${bid} is not on a wall` });
      }
    }
  }
}

// ---------------------------------------------------------------- 5 label truth + visibility
export function poses(d, aspect) {
  const out = [];
  // the opening camera (main.js newGame) and the eight yaws the rotate buttons reach, plus closer looks
  for (const zoom of [0.4, 0.32]) for (let k = 0; k < 8; k++) {
    const c = fitCam(d, aspect, 0.86, 0.55 + (k * Math.PI) / 4, 0.0);
    c.dist *= zoom; out.push(c);
    if (zoom < 0.5) {                       // closer looks centred on each block
      for (const b of d.blocks) out.push({ ...c, tx: (b.x0 + b.x1) / 2, ty: (b.y0 + b.y1) / 2 });
    }
  }
  return out;
}
function rayBlocked(B, px, py, pz, boxes) {
  const dx = px - B.ex, dy = py - B.ey, dz = pz - B.ez;
  for (const a of boxes) {
    let t0 = 0, t1 = 1;
    let ok = true;
    for (const [o, dd, lo, hi] of [[B.ex, dx, a[0] + 0.06, a[3] - 0.06], [B.ey, dy, a[1] + 0.06, a[4] - 0.06], [B.ez, dz, a[2] + 0.06, a[5] - 0.06]]) {
      if (Math.abs(dd) < 1e-9) { if (o < lo || o > hi) { ok = false; break; } continue; }
      let p = (lo - o) / dd, q = (hi - o) / dd; if (p > q) [p, q] = [q, p];
      t0 = Math.max(t0, p); t1 = Math.min(t1, q);
      if (t0 > t1) { ok = false; break; }
    }
    if (ok && t0 < 0.985) return true;
  }
  return false;
}
function labelTruth(m, out, d, aspect) {
  const feats = d.features.filter((f) => !f.change || m.change === f.id);
  const occl = m.items.filter((it) => it.kind === 'box' && ['base', 'body', 'core', 'added', 'annex', 'bulkhead'].includes(it.role)).map((it) => it.aabb);
  const P = poses(d, aspect).map((c) => ({ c, B: basis(c) }));
  for (const f of feats) {
    const tagged = m.items.filter((it) => it.fid === f.id);
    if (!tagged.length) { out.push({ rule: 'label_truth', level: 'error', msg: `feature ${f.id} (cls ${f.cls}, b${f.bid}) is not depicted by any tagged part` }); continue; }
    if (tagged.some((it) => it.cls !== f.cls && it.role !== 'leg')) out.push({ rule: 'label_truth', level: 'error', msg: `feature ${f.id}: tagged part class differs from ground truth` });
    const u = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const it of tagged) for (let k = 0; k < 3; k++) { u[k] = Math.min(u[k], it.aabb[k]); u[k + 3] = Math.max(u[k + 3], it.aabb[k + 3]); }
    const r = TOL.labelReach;
    if (f.x < u[0] - r || f.x > u[3] + r || f.y < u[1] - r || f.y > u[4] + r || f.z < u[2] - r || f.z > u[5] + r)
      out.push({ rule: 'label_truth', level: 'error', msg: `feature ${f.id} (cls ${f.cls}) at [${f.x}, ${f.y}, ${f.z}] lies outside its depicted part [${u.map(round).join(', ')}]` });
    // visible from at least one allowed camera pose (in frustum, not occluded)
    let seen = 0;
    for (const { B } of P) {
      const [uu, vv, z] = project(B, aspect, f.x, f.y, f.z);
      if (z <= NEAR || uu < 0.02 || uu > 0.98 || vv < 0.02 || vv > 0.98) continue;
      if (!rayBlocked(B, f.x, f.y, f.z, occl)) { seen++; if (seen >= 1) break; }
    }
    if (!seen) out.push({ rule: 'label_truth', level: 'error', msg: `feature ${f.id} (cls ${f.cls}, b${f.bid}) is not visible from any game camera pose` });
  }
  const ids = new Set(feats.map((f) => f.id));
  for (const it of m.items) if (it.cls >= 0 && it.role !== 'leg' && !ids.has(it.fid))
    out.push({ rule: 'label_truth', level: 'error', i: it.i, msg: `${it.role} depicts a risk class (${it.cls}) with no ground-truth feature: a decoy the game cannot score` });
}

// ---------------------------------------------------------------- 6 road graph
function roadGraph(m, out, d, outcome) {
  if (!outcome) {
    if (!connected(d, new Set())) out.push({ rule: 'road_graph', level: 'error', msg: 'district not connected before the event' });
    return;
  }
  if (!connected(d, outcome.blocked)) out.push({ rule: 'road_graph', level: 'error', msg: 'a key place is cut off after the event' });
  const adj = adjacency(d, outcome.blocked);
  for (const h of d.hoods) {
    const seen = new Set([h.node]), st = [h.node];
    while (st.length) for (const [v] of adj[st.pop()]) if (!seen.has(v)) { seen.add(v); st.push(v); }
    if (!d.spaces.some((s) => s.entry.some((n) => seen.has(n)))) out.push({ rule: 'road_graph', level: 'error', msg: `neighbourhood ${h.id} has no route to open space` });
  }
  for (const eid of outcome.blocked) {
    const shown = m.items.filter((it) => it.eid === eid && it.blockedBy).length;
    if (shown < 1) out.push({ rule: 'road_graph', level: 'error', msg: `street ${eid} is closed but shows no debris or water` });
  }
  for (const it of m.items) if (it.blockedBy === 'debris' && !outcome.blocked.has(it.eid)) out.push({ rule: 'road_graph', level: 'error', i: it.i, msg: `debris on open street ${it.eid}` });
  for (const bid of outcome.collapsed) if (!m.items.some((it) => it.rubble && it.bidNear === bid)) out.push({ rule: 'road_graph', level: 'warn', msg: `collapsed b${bid} shows no rubble` });
}

// ---------------------------------------------------------------- 7 facility capability
function facility(m, out, d, outcome) {
  const sc = scenario(d, outcome ? outcome.blocked : new Set());
  const tagged = m.items.filter((it) => it.hosp);
  const want = (h) => ({ beds: h.beds, accepts: h.accepts.join(','), needs: h.needs.join(','), icu: h.icu, surgery: h.surgery, dialysis: h.dialysis });
  for (const h of d.hospitals) {
    const t = tagged.filter((it) => it.hosp.id === h.id);
    if (!t.length) { out.push({ rule: 'facility', level: 'error', msg: `hospital ${h.id} (${h.name}) is not in the scene` }); continue; }
    for (const it of t) {
      const g = { beds: it.hosp.beds, accepts: it.hosp.accepts.join(','), needs: it.hosp.needs.join(','), icu: it.hosp.icu, surgery: it.hosp.surgery, dialysis: it.hosp.dialysis };
      if (JSON.stringify(g) !== JSON.stringify(want(h))) out.push({ rule: 'facility', level: 'error', i: it.i, msg: `hospital ${h.id} tags ${JSON.stringify(g)} differ from the triage data ${JSON.stringify(want(h))}` });
    }
  }
  sc.dests.forEach((D, k) => {
    if (D.kind === 'shelter') {
      const s = m.items.find((it) => it.shelter);
      if (!s || s.shelter.beds !== D.beds || s.shelter.accepts.join() !== D.accepts.join() || s.shelter.needs.join() !== D.needs.join())
        out.push({ rule: 'facility', level: 'error', msg: 'park shelter tags differ from the triage data' });
    } else {
      const h = d.hospitals[k + 1];
      if (h.accepts.join() !== D.accepts.join() || h.beds !== D.beds) out.push({ rule: 'facility', level: 'error', msg: `destination ${k} differs from hospital ${h.id}` });
    }
  });
  if (!m.items.some((it) => it.depot)) out.push({ rule: 'facility', level: 'error', msg: 'supply depot not in the scene' });
}

// ---------------------------------------------------------------- 8 palette
function lab(hex) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const X = (c[0] * 0.4124 + c[1] * 0.3576 + c[2] * 0.1805) / 0.95047, Y = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722, Z = (c[0] * 0.0193 + c[1] * 0.1192 + c[2] * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
export const deltaE = (a, b) => { const p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
function palette(m, out, kit) {
  const P = PALETTE[m.skin];
  const world = Object.values(P.world).flat().filter((c) => typeof c === 'string');
  const seen = new Set();
  for (const it of m.items) if (it.col && !seen.has(it.col)) {
    seen.add(it.col);
    const best = Math.min(...world.map((c) => deltaE(c, it.col)));
    if (best > 10) out.push({ rule: 'palette', level: 'error', i: it.i, msg: `colour ${it.col} on ${it.role} is off the ${m.skin} art bible (dE ${best.toFixed(1)})` });
  }
  const used = new Set(m.items.filter((it) => it.kind === 'part').map((it) => it.role));
  for (const role of used) for (const c of kit.skins[m.skin].parts[role].colors) {
    const best = Math.min(...P.kit.map((k) => deltaE(k, c)));
    if (best > 10) out.push({ rule: 'palette', level: 'error', msg: `kit part ${role} uses ${c}, off the ${m.skin} kit palette (dE ${best.toFixed(1)})` });
  }
}

// ---------------------------------------------------------------- 9 setting, 10 ethics, 11 perf, 12 licence
function setting(m, out, kit) {
  const parts = kit.skins[m.skin].parts;
  for (const it of m.items) if (it.kind === 'part') {
    const p = parts[it.role];
    if (!p) { out.push({ rule: 'setting', level: 'error', i: it.i, msg: `${it.role} is not in the ${m.skin} kit` }); continue; }
    if (p.skin !== m.skin || !p.name.startsWith(m.skin + '.')) out.push({ rule: 'setting', level: 'error', i: it.i, msg: `${p.name} comes from another skin` });
    if (FORBIDDEN[m.skin].includes(it.rwc)) out.push({ rule: 'setting', level: 'error', i: it.i, msg: `${it.rwc} does not belong in ${m.skin}` });
  }
}
function ethics(m, out, d, outcome) {
  if (!outcome) return;
  for (const it of m.items) if (it.rwc === 'person' || it.rwc === 'villager') for (const bid of outcome.collapsed) {
    const b = d.buildings[bid];
    if (it.x > b.x0 - 3 && it.x < b.x1 + 3 && it.y > b.y0 - 3 && it.y < b.y1 + 3) out.push({ rule: 'ethics', level: 'warn', i: it.i, msg: `a figure stands in the rubble of b${bid}; hide figures near collapses` });
  }
}
export function perfStats(m, kit) {
  const parts = kit.skins[m.skin].parts, roles = new Set();
  let tris = 0, inst = 0;
  for (const it of m.items) {
    if (it.kind === 'part') { roles.add(it.role + (it.layer === 'post' ? ':post' : '')); tris += parts[it.role].tris; inst++; }
    else tris += it.kind === 'box' ? 12 : 2;
  }
  return { drawCalls: roles.size + 4, tris, instances: inst };
}
function perf(m, out, kit, scene) {
  const s = perfStats(m, kit);
  if (s.drawCalls > BUDGET.drawCalls) out.push({ rule: 'perf_budget', level: 'error', msg: `${s.drawCalls} draw calls > ${BUDGET.drawCalls}` });
  if (s.tris > BUDGET.tris) out.push({ rule: 'perf_budget', level: 'error', msg: `${s.tris} triangles > ${BUDGET.tris}` });
  if (s.instances > BUDGET.instances) out.push({ rule: 'perf_budget', level: 'error', msg: `${s.instances} instances > ${BUDGET.instances}` });
  if (scene) {
    if (scene.draws > BUDGET.drawCalls) out.push({ rule: 'perf_budget', level: 'error', msg: `rendered scene: ${scene.draws} draw calls` });
    if (scene.tris > BUDGET.tris * 1.15) out.push({ rule: 'perf_budget', level: 'error', msg: `rendered scene: ${scene.tris} triangles` });
  }
}
function licence(m, out, kit, assetsMd) {
  const parts = kit.skins[m.skin].parts, ok = ['CC0-1.0', 'CC-BY-4.0', 'MIT'];
  for (const role of new Set(m.items.filter((it) => it.kind === 'part').map((it) => it.role))) {
    const p = parts[role];
    if (!p.licence || !ok.includes(p.licence) || !p.source) out.push({ rule: 'licence', level: 'error', msg: `${p.name}: licence ${p.licence || 'missing'} / source ${p.source || 'missing'}` });
  }
  if (assetsMd != null && !assetsMd.includes(kit.skins[m.skin].file)) out.push({ rule: 'licence', level: 'error', msg: `${kit.skins[m.skin].file} has no provenance entry in ASSETS.md` });
}

/** The actual three.js scene (exported by the app) shows what was linted. */
export function sceneMatches(m, scene) {
  const out = [];
  const byRole = new Map();
  for (const it of m.items) if (it.kind === 'part' && it.layer !== 'ambient' && it.layer !== 'post') {
    if (!byRole.has(it.role)) byRole.set(it.role, []);
    byRole.get(it.role).push(it);
  }
  const got = new Map();
  for (const s of scene.instances) { if (!got.has(s.mesh)) got.set(s.mesh, []); got.get(s.mesh).push(s); }
  for (const [role, list] of byRole) {
    const g = got.get(role) || [];
    if (g.length !== list.length) { out.push({ rule: 'scene_match', level: 'error', msg: `${role}: manifest has ${list.length}, scene has ${g.length}` }); continue; }
    let bad = 0;
    list.forEach((it, k) => { if (it.aabb.some((v, j) => Math.abs(v - g[k].aabb[j]) > 0.06)) bad++; });
    if (bad) out.push({ rule: 'scene_match', level: 'error', msg: `${role}: ${bad} instances differ from the manifest by > 6 cm` });
  }
  return out;
}

/**
 * Run every rule. @param {any} m manifest @param {{kit:any, district:any, outcome?:any, aspect?:number, scene?:any, assetsMd?:string}} ctx
 */
export function lint(m, ctx) {
  const out = [];
  const aspect = ctx.aspect || 390 / (844 - 64 - 150);
  grounded(m, out);
  interpenetration(m, out, ctx.kit);
  scale(m, out, ctx.kit);
  structural(m, out);
  labelTruth(m, out, ctx.district, aspect);
  roadGraph(m, out, ctx.district, ctx.outcome);
  facility(m, out, ctx.district, ctx.outcome);
  palette(m, out, ctx.kit);
  setting(m, out, ctx.kit);
  ethics(m, out, ctx.district, ctx.outcome);
  perf(m, out, ctx.kit, ctx.scene);
  licence(m, out, ctx.kit, ctx.assetsMd);
  if (ctx.scene) out.push(...sceneMatches(m, ctx.scene));
  return { errors: out.filter((f) => f.level === 'error'), warnings: out.filter((f) => f.level === 'warn'), stats: perfStats(m, ctx.kit) };
}
export const RULES = ['grounded', 'no_interpenetration', 'scale', 'structural', 'label_truth', 'road_graph', 'facility', 'palette', 'setting', 'ethics', 'perf_budget', 'licence'];
