// Unit tests for Brace's pure modules. node --test apps/brace/test/logic.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generate, CLS, FORMAT, distances } from '../src/district.js';
import { scoreAll, truth, aggregate, hazardOutcome, connected, WEIGHTS, base, screening, FLAG_AT } from '../src/risk.js';
import { simulate, routeValid, Flow } from '../src/evac.js';
import { scenario, evaluate, solve, canPlace } from '../src/triage.js';
import { Game, replay } from '../src/game.js';
import { encode, decode, EV, cocoExport, toB64, fromB64 } from '../src/tele.js';
import { quantCam, dequantCam, basis, project, resolveTap } from '../src/cam.js';
import { SKINS } from '../src/skins.js';
import { TITLE, CLASSES } from '../src/config.js';
import { mulberry32 } from '../../game/src/rng.js';

const SEEDS = Array.from({ length: 60 }, (_, i) => (i * 2654435761) >>> 0);

// ---------------------------------------------------------------- generator
test('generator is deterministic and seed-sensitive', () => {
  for (const s of SEEDS.slice(0, 10)) assert.deepEqual(generate(s), generate(s));
  assert.notDeepEqual(generate(1).buildings, generate(2).buildings);
});
test('every district is a fair puzzle and round-trips as JSON', () => {
  for (const s of SEEDS) {
    const d = generate(s);
    assert.equal(d.format, FORMAT);
    assert.ok(d.features.length >= 12 && d.features.length <= 22, `seed ${s}: ${d.features.length} features`);
    assert.equal(new Set(d.features.map((f) => f.cls)).size, CLS.length, 'all classes present');
    assert.equal(d.hospitals.length, 3); assert.equal(d.spaces.length, 2); assert.equal(d.hoods.length, 3);
    assert.ok(d.buildings.every((b) => b.x1 > b.x0 && b.y1 > b.y0 && b.h > 0));
    assert.ok(d.features.every((f) => d.buildings[f.bid]));
    assert.ok(connected(d, new Set()));
    assert.deepEqual(JSON.parse(JSON.stringify(d)), d);
  }
});
test('label schema has one class per telemetry class id', () => {
  assert.equal(CLASSES.length, CLS.length);
  CLASSES.forEach((c, i) => assert.equal(c.id, i));
  assert.equal(CLASSES[0].p154, false, 'roof mass is not a P-154 item');
});

// ---------------------------------------------------------------- scoring
test('scores are base + transparent weights, capped at 100', () => {
  const d = generate(42);
  const none = scoreAll(d, []);
  d.buildings.forEach((b, i) => assert.equal(none[i].score, Math.min(100, base(b))));
  const all = truth(d);
  for (const b of d.buildings) {
    const add = d.features.filter((f) => f.bid === b.id).reduce((a, f) => a + WEIGHTS[f.cls], 0);
    assert.equal(all[b.id].score, Math.min(100, base(b) + add));
  }
  assert.ok(WEIGHTS[0] < WEIGHTS[1] && WEIGHTS[0] < WEIGHTS[2], 'roof mass weighs least of the structural items');
  assert.match(screening(FLAG_AT), /evaluation suggested/);
  assert.doesNotMatch(screening(0), /safe/i);
});
test('aggregates are means over the right buildings', () => {
  const d = generate(7), sc = truth(d), ag = aggregate(d, sc);
  for (const k of ag.blocks) {
    const s = d.buildings.filter((b) => b.blk === k.id).map((b) => sc[b.id].score);
    assert.equal(k.mean, s.length ? Math.round(s.reduce((a, b) => a + b, 0) / s.length) : 0);
  }
});

// ---------------------------------------------------------------- hazard
test('hazard outcome is deterministic, solvable and bracing only helps', () => {
  for (const s of SEEDS) for (const hz of ['quake', 'flood']) {
    const d = generate(s);
    const a = hazardOutcome(d, new Set(), hz), b = hazardOutcome(d, new Set(), hz);
    assert.deepEqual([...a.blocked], [...b.blocked]);
    assert.ok(connected(d, a.blocked), `seed ${s} ${hz}: key places cut off`);
    const fronts = new Set([...a.collapsed].flatMap((x) => d.buildings[x].fronts));
    for (const e of a.blocked) assert.ok(fronts.has(e) || a.flooded.has(e));
    const braced = new Set([...a.collapsed].slice(0, 3));
    const c = hazardOutcome(d, braced, hz);
    for (const x of c.collapsed) assert.ok(a.collapsed.has(x), 'bracing never causes a failure');
  }
});

// ---------------------------------------------------------------- evacuation
function shortest(d, blocked, from, targets) {
  const adj = d.nodes.map(() => []);
  for (const e of d.edges) if (!blocked.has(e.id)) { adj[e.a].push(e.b); adj[e.b].push(e.a); }
  const prev = { [from]: -1 }, q = [from];
  while (q.length) { const u = q.shift(); if (targets.includes(u)) { const p = []; for (let x = u; x !== -1; x = prev[x]) p.unshift(x); return p; }
    for (const v of adj[u]) if (!(v in prev)) { prev[v] = u; q.push(v); } }
  return null;
}
test('flow sim: deterministic, conserves people, respects capacity', () => {
  const d = generate(42), o = hazardOutcome(d, new Set(), 'quake');
  const routes = d.hoods.map((h) => ({ hood: h.id, space: 0, nodes: shortest(d, o.blocked, h.node, d.spaces[0].entry) }));
  routes.forEach((r) => assert.ok(routeValid(d, o.blocked, r)));
  const a = simulate(d, o.blocked, routes), b = simulate(d, o.blocked, routes);
  assert.deepEqual(a, b);
  assert.ok(a.evac + a.turned <= a.total);
  assert.ok(a.fill[0] <= d.spaces[0].cap);
  assert.equal(simulate(d, o.blocked, []).evac, 0);
  assert.ok(Number.isInteger(a.evac));
});
test('flow sim: a route through a closed street is refused', () => {
  for (const s of SEEDS) {
    const d = generate(s), o = hazardOutcome(d, new Set(), 'quake');
    const e = d.edges.find((x) => o.blocked.has(x.id));
    if (!e) continue;
    assert.equal(routeValid(d, o.blocked, { hood: 0, space: 0, nodes: [d.hoods[0].node, e.a, e.b] }), false);
    return;
  }
});
test('flow sim: wide streets move people faster than narrow ones', () => {
  const d = generate(3);
  const mk = (cap) => ({ ...d, edges: d.edges.map((e) => ({ ...e, cap })) });
  const h = d.hoods[0], nodes = shortest(d, new Set(), h.node, d.spaces[0].entry);
  const rt = [{ hood: 0, space: 0, nodes }];
  assert.ok(simulate(mk(3), new Set(), rt).evac >= simulate(mk(1.2), new Set(), rt).evac);
});

// ---------------------------------------------------------------- triage
test('triage solver is exact: nothing random beats it, and its plan scores what it says', () => {
  for (const s of SEEDS.slice(0, 15)) {
    const d = generate(s), o = hazardOutcome(d, new Set(), 'quake'), sc = scenario(d, o.blocked);
    const best = solve(sc);
    assert.equal(evaluate(sc, best.assign).score, best.score);
    const r = mulberry32(s);
    for (let k = 0; k < 300; k++) {
      const a = sc.tokens.map(() => -1);
      for (const t of sc.tokens) { const dest = Math.floor(r() * 4) - 1; if (dest >= 0 && canPlace(sc, a, t.id, dest).ok) a[t.id] = dest; }
      assert.ok(evaluate(sc, a).score <= best.score);
    }
  }
});
test('triage rules: ICU needs power, shelters take general only, capacity is enforced', () => {
  const d = generate(42), sc = scenario(d, new Set());
  const icu = sc.tokens.find((t) => t.type === 'icu').id;
  const shelter = sc.dests.findIndex((x) => x.kind === 'shelter');
  const hp = sc.dests.findIndex((x) => x.needs.includes('power'));
  const a = sc.tokens.map(() => -1);
  assert.equal(canPlace(sc, a, icu, shelter).why, 'accepts');
  a[icu] = hp;
  assert.equal(evaluate(sc, a).rows[icu].why, 'no-power');
  a[sc.tokens.find((t) => t.type === 'power').id] = hp;
  assert.equal(evaluate(sc, a).rows[icu].why, sc.dests[hp].etaP <= 15 ? 'ok' : 'late');
  const gens = sc.tokens.filter((t) => t.kind === 'patient');
  const b = sc.tokens.map(() => -1);
  let placed = 0;
  for (const t of gens) if (canPlace(sc, b, t.id, hp).ok) { b[t.id] = hp; placed++; }
  assert.equal(placed, sc.dests[hp].beds);
});

// ---------------------------------------------------------------- telemetry + replay
function playRandom(seed, hazard = 'quake') {
  const g = new Game(seed, { hazard }), d = g.d, r = mulberry32(seed ^ 0xabc);
  const cam = { tx: 150, ty: 150, yaw: 0.6, pitch: 0.95, dist: 300 }, aspect = 0.62;
  const q = quantCam(cam, aspect), { cam: c2, aspect: a2 } = dequantCam(q), B = basis(c2);
  let t = 0;
  for (const f of d.features) {
    if (r() < 0.3) continue;
    const [u, v] = project(B, a2, f.x, f.y, f.z);
    if (u < 0 || u > 1 || v < 0 || v > 1) continue;
    const cls = r() < 0.85 ? f.cls : (f.cls + 1) % 5;
    g.apply([EV.LABEL, t += 7, cls, Math.round(u * 255), Math.round(v * 255), ...q]);
  }
  for (let k = 0; k < 4; k++) g.apply([EV.LABEL, t += 5, k % 5, Math.floor(r() * 256), Math.floor(r() * 256), ...q]);
  g.apply([EV.END_SPOT, t += 3]); g.apply([EV.ACK, t += 3]);
  const tr = g.truthScores();
  d.buildings.map((b) => b.id).filter((i) => d.buildings[i].use !== 'hospital').sort((a, b) => tr[b].score - tr[a].score).slice(0, 3)
    .forEach((b) => g.apply([EV.BRACE, t += 2, b]));
  g.apply([EV.QUAKE, t += 2]);
  for (const h of d.hoods) {
    const sp = h.id % 2, nodes = shortest(d, g.outcome.blocked, h.node, d.spaces[sp].entry);
    if (nodes) g.apply([EV.ROUTE, t += 9, h.id, sp, nodes.length, ...nodes]);
  }
  g.apply([EV.EVAC, t += 2]);
  for (const [i, a] of solve(g.sc).assign.entries()) g.apply([EV.ASSIGN, t += 4, i, a + 1]);
  g.apply([EV.DISPATCH, t += 2]);
  return g;
}
test('a whole session replays bit-exactly from its bytes', () => {
  for (const s of SEEDS.slice(0, 12)) for (const hz of ['quake', 'flood']) {
    const g = playRandom(s, hz);
    assert.equal(g.stage, 'done');
    const bytes = g.bytes();
    assert.ok(bytes.length < 8192, 'inside the C1 8 KB telemetry budget');
    const r = replay(bytes);
    assert.deepEqual(r.summary(), g.summary());
    assert.deepEqual(r.labels, g.labels);
    assert.deepEqual(replay(fromB64(toB64(bytes))).summary(), g.summary());
  }
});
test('encode/decode round trip and quantise-first refusal', () => {
  const ev = [[EV.LABEL, 12, 2, 10, 200, 1, 2, 3, 4, 5, 46], [EV.ROUTE, 300, 1, 0, 3, 4, 5, 6], [EV.ASSIGN, 65535, 3, 2], [EV.DISPATCH, 0]];
  const { head, events } = decode(encode({ seed: 0xdeadbeef, hazard: 'flood', skin: 1 }, ev));
  assert.deepEqual(head, { ver: 0, hazard: 'flood', seed: 0xdeadbeef, skin: 1 });
  assert.deepEqual(events.map((e) => [...e]), ev);
  const g = new Game(5);
  assert.equal(g.apply([EV.LABEL, 1, 0, 300, 10, 1, 2, 3, 4, 5, 46]), null, 'out-of-byte tap refused');
  assert.equal(g.apply([EV.QUAKE, 1]), null, 'out-of-order event refused');
  assert.equal(g.log.length, 0);
});
test('a tap is resolved from its quantised values', () => {
  const d = generate(11), q = quantCam({ tx: 140, ty: 160, yaw: 1.1, pitch: 1.0, dist: 260 }, 0.5);
  const { cam, aspect } = dequantCam(q), B = basis(cam);
  const f = d.features.find((x) => { const [u, v] = project(B, aspect, x.x, x.y, x.z); return u > 0.1 && u < 0.9 && v > 0.1 && v < 0.9; });
  const [u, v] = project(B, aspect, f.x, f.y, f.z);
  const r = resolveTap(d, q, Math.round(u * 255), Math.round(v * 255), f.cls, new Set());
  assert.equal(d.features[r.fid].cls, f.cls);
});
test('COCO-style export is honest and complete', () => {
  const g = playRandom(99), c = cocoExport(g);
  assert.equal(c.info.synthetic, true);
  assert.match(c.info.description, /[Ss]ynthetic/);
  assert.equal(c.categories.length, 5);
  assert.equal(c.annotations.length, g.labels.length);
  assert.ok(c.annotations.every((a) => a.synthetic && c.images.some((i) => i.id === a.image_id)));
  assert.ok(c.annotations.filter((a) => a.result === 'hit').every((a) => a.bbox && a.bbox[2] > 0));
  assert.ok(!JSON.stringify(c).match(/https?:/), 'no URLs in the export');
});

// ---------------------------------------------------------------- skins
test('skins never change the game: same events, same result', () => {
  const a = new Game(77, { skin: 0 }), b = new Game(77, { skin: 1 });
  assert.deepEqual(a.d, b.d);
  const keys = (o) => Object.keys(o).sort();
  for (const s of SKINS) {
    assert.deepEqual(keys(s.words), keys(SKINS[0].words));
    assert.deepEqual(keys(s.world), keys(SKINS[0].world));
    assert.deepEqual(keys(s.ui), keys(SKINS[0].ui));
    assert.equal(s.words.feature.length, 5);
  }
});
test('the display name lives in config.js and nowhere drifts from it', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const man = JSON.parse(readFileSync(new URL('../manifest.webmanifest', import.meta.url), 'utf8'));
  assert.ok(html.includes(`<title>${TITLE}</title>`));
  assert.equal(man.name, TITLE);
});
test('distances: cut-off nodes are Infinity', () => {
  const d = generate(1);
  const all = new Set(d.edges.map((e) => e.id));
  const dist = distances(d, all, 0);
  assert.equal(dist[0], 0); assert.equal(dist[1], Infinity);
});
