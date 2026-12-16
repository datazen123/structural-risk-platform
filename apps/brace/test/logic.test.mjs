// Unit tests for Brace's pure modules. node --test apps/brace/test/logic.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generate, CLS, FORMAT, distances } from '../src/district.js';
import { scoreAll, truth, aggregate, hazardOutcome, connected, WEIGHTS, base, screening, FLAG_AT } from '../src/risk.js';
import { simulate, routeValid, Flow } from '../src/evac.js';
import { scenario, evaluate, solve, canPlace } from '../src/triage.js';
import { Game, replay } from '../src/game.js';
import { encode, decode, EV, VER, cocoExport, toB64, fromB64 } from '../src/tele.js';
import { quantCam, dequantCam, basis, project, resolveTap } from '../src/cam.js';
import { SKINS } from '../src/skins.js';
import { TITLE, CLASSES } from '../src/config.js';
import { mulberry32 } from '../../game/src/rng.js';
import { newSkill, nextRoundConfig, updateSkill, planRound, roundBytes, fromRoundBytes, tutorialSeed, roundSeed,
  loadSkill, saveSkill, firstTimerSeconds, listOf, INTRO_ORDER, LEVELS } from '../src/adapt.js';
import { session } from './players.mjs';
import { revealModel, cardLine, HELD_CARD, OVERVIEW_CARD } from '../src/reveal.js';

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
  for (const c of revealModel(g).cards) g.apply([EV.REVEAL, t += 4, c.bid]);       // the player views every reveal card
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
  assert.deepEqual(head, { ver: VER, hazard: 'flood', seed: 0xdeadbeef, skin: 1 });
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

// ---------------------------------------------------------------- adaptive onboarding (v0.2.0)
const bits = (m) => listOf(m).length;
test('tutorial: one risk type (soft storey), 2-3 targets, about 15-20 s for a first-timer', () => {
  const cfg = nextRoundConfig(newSkill(), 1);
  assert.deepEqual(listOf(cfg.cats), [2]);
  assert.deepEqual(listOf(cfg.news), [2]);
  assert.equal(cfg.level, 1);
  assert.ok(cfg.timer >= 40, 'generous timer');
  for (const s0 of SEEDS) {
    const s = tutorialSeed(s0), d = generate(s);
    const p = planRound(d, cfg, new Set(), roundSeed(s, 0));
    assert.ok(p && p.targets.length >= 2 && p.targets.length <= 3, `seed ${s}: ${p && p.targets.length} targets`);
    assert.ok(p.targets.every((f) => d.features[f].cls === 2));
    assert.equal(new Set(p.targets.map((f) => d.buildings[d.features[f].bid].front)).size, 1, 'soft storeys share one open side');
    const secs = firstTimerSeconds(cfg, p, d);
    assert.ok(secs <= 20, `seed ${s}: modelled first-timer ${secs} s`);
  }
});
test('a fast, accurate player climbs: more types and targets, fewer hints, level >= 4 within 6 rounds', () => {
  for (const seed of [12345, 77, 4242, 9]) {
    const { trace } = session('expert', seed, 6);
    const lv = trace.map((x) => x.cfg.level);
    assert.ok(Math.max(...lv) >= 4, `seed ${seed}: levels ${lv}`);
    for (let i = 1; i < trace.length; i++) {
      assert.ok(lv[i] >= lv[i - 1], 'never drops');
      assert.ok(bits(trace[i].after.intro) - bits(trace[i].before.intro) <= 2, 'at most two new types a round');
    }
    const a = trace[0].cfg, z = trace[trace.length - 1].cfg;
    assert.ok(bits(z.cats) > bits(a.cats) && z.targets > a.targets && z.hints < a.hints && z.idle > a.idle);
    assert.ok(trace[trace.length - 1].after.r[2] > trace[0].before.r[2] + 50);
  }
});
test('a slow, wrong-tapping player is not pushed: level stays <= 2 and hints increase', () => {
  for (const seed of [12345, 77, 4242]) {
    const { trace } = session('novice', seed, 5);
    assert.ok(trace.every((x) => x.cfg.level <= 2));
    assert.ok(trace.every((x) => bits(x.cfg.cats) <= 2), 'no flood of new types');
    const h = trace.map((x) => x.cfg.hints), idle = trace.map((x) => x.cfg.idle);
    for (let i = 1; i < h.length; i++) assert.ok(h[i] >= h[i - 1] && idle[i] <= idle[i - 1]);
    assert.ok(h[h.length - 1] > h[0] && idle[idle.length - 1] < idle[0]);
  }
});
test('an average player meets one new type per round and all five within about five rounds', () => {
  for (const seed of [12345, 77, 4242]) {
    const { trace } = session('average', seed, 7);
    for (const x of trace) assert.ok(bits(x.after.intro) - bits(x.before.intro) <= 1);
    const allAt = trace.findIndex((x) => bits(x.after.intro) === 5);
    assert.ok(allAt >= 3 && allAt <= 6, `seed ${seed}: all five after round ${allAt + 1}`);
    assert.deepEqual(trace.slice(0, 2).map((x) => listOf(x.cfg.news)[0]), INTRO_ORDER.slice(0, 2), 'taught in order');
  }
});
test('adaptation is deterministic and re-derivable from the event log alone', () => {
  const a = session('average', 31337, 5), b = session('average', 31337, 5);
  assert.deepEqual(a.trace.map((x) => x.cfg), b.trace.map((x) => x.cfg));
  assert.deepEqual(a.skill, b.skill);
  // every round's config and the next skill snapshot follow from what was logged
  const g = a.trace[a.trace.length - 1].game, r = replay(g.bytes());
  assert.equal(r.rounds.length, g.rounds.length);
  for (let i = 0; i < r.rounds.length; i++) {
    const R = r.rounds[i];
    assert.deepEqual(nextRoundConfig(R.skill, roundSeed(r.seed, i)), R.cfg, `round ${i} config re-derives`);
    assert.deepEqual(r.roundReport(i), g.roundReport(i));
    assert.deepEqual(R.targets, g.rounds[i].targets);
    if (i + 1 < r.rounds.length) assert.deepEqual(updateSkill(R.skill, r.roundReport(i)), r.rounds[i + 1].skill);
  }
  assert.deepEqual(r.labels, g.labels);
});
test('round bytes and stored skill round-trip; bad storage falls back to a fresh skill', () => {
  const { skill } = session('expert', 5, 4);
  const cfg = nextRoundConfig(skill, 3);
  const back = fromRoundBytes(roundBytes(cfg, skill));
  assert.deepEqual(back.cfg, cfg);
  assert.deepEqual(back.skill, skill);
  assert.deepEqual(loadSkill(saveSkill(skill)), skill);
  for (const bad of [null, '', '{', '{"v":1}', '{"v":1,"level":9,"r":[0,0,0,0,0],"n":[0,0,0,0,0],"intro":0,"rounds":0,"assist":0,"pace":0}', '[]'])
    assert.deepEqual(loadSkill(bad), newSkill());
});
test('rounds gate labels: locked types and taps between rounds are refused', () => {
  const s = tutorialSeed(12345), g = new Game(s), sk = newSkill(), cfg = nextRoundConfig(sk, roundSeed(s, 0));
  const q = quantCam({ tx: 150, ty: 150, yaw: 0.5, pitch: 1, dist: 300 }, 0.56);
  const R = g.apply([EV.ROUND, 0, ...roundBytes(cfg, sk)]);
  assert.ok(R && R.targets.length >= 2);
  assert.equal(g.apply([EV.ROUND, 1, ...roundBytes(cfg, sk)]), null, 'one round at a time');
  assert.equal(g.apply([EV.LABEL, 2, 0, 100, 100, ...q]), null, 'roof mass is still locked');
  assert.ok(g.apply([EV.LABEL, 3, 2, 100, 100, ...q]), 'soft storey is open');
  assert.equal(g.apply([EV.HINT, 4, 250, 0]), null, 'hint must name a target');
  const open = R.targets.find((f) => !g.found.has(f));
  assert.ok(g.apply([EV.HINT, 4, open, 0]));
  assert.equal(g.apply([EV.HINT, 4, 250, 0]), null);
  assert.ok(g.apply([EV.END_ROUND, 5, 2]));
  assert.equal(g.apply([EV.LABEL, 6, 2, 100, 100, ...q]), null, 'no labels between rounds');
  assert.equal(g.roundReport().why, 'ended');
});
test('a whole adaptive session (rounds, then score, route, triage) replays bit-exactly', () => {
  for (const kind of ['expert', 'novice']) {
    const { trace } = session(kind, 2024, 3);
    const g = trace[trace.length - 1].game, d = g.d;
    let t = 4000;
    assert.ok(g.apply([EV.END_SPOT, t]));
    g.apply([EV.ACK, t += 3]);
    g.apply([EV.QUAKE, t += 3]);
    for (const h of d.hoods) { const nodes = shortest(d, g.outcome.blocked, h.node, d.spaces[0].entry); if (nodes) g.apply([EV.ROUTE, t += 9, h.id, 0, nodes.length, ...nodes]); }
    g.apply([EV.EVAC, t += 2]);
    for (const [i, a] of solve(g.sc).assign.entries()) g.apply([EV.ASSIGN, t += 4, i, a + 1]);
    g.apply([EV.DISPATCH, t += 2]);
    assert.equal(g.stage, 'done');
    const r = replay(g.bytes());
    assert.deepEqual(r.summary(), g.summary());
    assert.ok(g.labels.some((l) => l.hinted), 'hinted labels are marked');
    assert.ok(cocoExport(r).annotations.some((a) => a.hinted === true));
  }
});
test('v0 logs (before rounds) still decode and replay', () => {
  const g = playRandom(4);
  const b = g.bytes(); b[2] = 0;
  assert.deepEqual(replay(b).summary(), g.summary());
});
test('level-5 round is the full hunt: every type, every remaining feature', () => {
  const sk = { ...newSkill(), level: 5, intro: 31, r: [150, 150, 150, 150, 150], n: [9, 9, 9, 9, 9], pace: 1 };
  const cfg = nextRoundConfig(sk, 1);
  assert.equal(bits(cfg.cats), 5); assert.equal(cfg.targets, 255); assert.equal(cfg.timer, LEVELS[4].timer);
  const d = generate(42), p = planRound(d, cfg, new Set(), 1);
  assert.equal(p.targets.length, d.features.length);
});

test('roundConfig(): the HD seam gets all types without rounds, and only the open ones in a round', () => {
  const s = tutorialSeed(12345), g = new Game(s), sk = newSkill();
  assert.deepEqual(g.roundConfig().classes, [0, 1, 2, 3, 4]);
  g.apply([EV.ROUND, 0, ...roundBytes(nextRoundConfig(sk, roundSeed(s, 0)), sk)]);
  assert.deepEqual(g.roundConfig(), { classes: [2], news: [2], level: 1 });
});

// ---------------------------------------------------------------- v0.3.0: quake reveal (P031)
const words = (s) => s.trim().split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length;
function toQuake(seed, hazard = 'quake', o = {}) {
  const g = new Game(seed, { hazard }), d = g.d;
  // the player found every other feature, then braced their three highest-scoring buildings
  let t = 0;
  for (const f of d.features) if (f.id % 2 === 0) g.found.add(f.id);     // found set seeded directly: reveal reads state, not taps
  g.apply([EV.END_SPOT, t += 3]); g.apply([EV.ACK, t += 3]);
  const sc = g.scores();
  d.buildings.filter((b) => b.use !== 'hospital').sort((a, b) => sc[b.id].score - sc[a.id].score || a.id - b.id).slice(0, o.braces ?? 3)
    .forEach((b) => g.apply([EV.BRACE, t += 2, b.id]));
  g.apply([EV.QUAKE, t += 2]);
  return g;
}
test('reveal: one card per failed building (worst first), the held card, and an overview; all from sim outputs', () => {
  let sawFail = 0, sawHeld = 0;
  for (const s of SEEDS) for (const hz of ['quake', 'flood']) {
    const g = toQuake(s, hz), m = revealModel(g), o = g.outcome, d = g.d;
    assert.deepEqual([...m.failed].sort((a, b) => a - b), [...o.collapsed].sort((a, b) => a - b));
    assert.deepEqual(m.held, [...g.braced].filter((b) => !o.collapsed.has(b)).sort((a, b) => a - b));
    assert.equal(m.cards[0].kind, 'overview'); assert.equal(m.cards[0].bid, OVERVIEW_CARD);
    const fc = m.cards.filter((c) => c.kind === 'failed');
    assert.equal(fc.length, o.collapsed.size);
    for (let i = 1; i < fc.length; i++) assert.ok(fc[i - 1].b.risk >= fc[i].b.risk, 'worst first');
    const tr = truth(d), kn = scoreAll(d, g.found);
    for (const c of fc) {
      assert.equal(c.b.risk, tr[c.bid].score); assert.equal(c.b.known, kn[c.bid].score);
      assert.deepEqual(c.b.feats.map((f) => f.fid).sort((a, b) => a - b), d.features.filter((f) => f.bid === c.bid).map((f) => f.id));
      for (const f of c.b.feats) assert.equal(f.spotted, g.found.has(f.fid));
      assert.equal(c.b.missed, c.b.feats.filter((f) => !f.spotted).length);
    }
    const hc = m.cards.filter((c) => c.kind === 'held');
    assert.equal(hc.length, m.held.length ? 1 : 0);
    if (hc.length) assert.equal(hc[0].bid, HELD_CARD);
    // the overview sorts every non-hospital building into exactly one band, with its outcome
    const cells = m.cards[0].bands.flatMap((b) => b.cells);
    assert.equal(cells.length, d.buildings.filter((b) => b.use !== 'hospital').length);
    assert.equal(cells.filter((c) => c.failed).length, o.collapsed.size);
    for (const c of m.cards) assert.ok(words(cardLine(c, 'building')) <= 8, `"${cardLine(c)}" is over 8 words`);
    sawFail += fc.length; sawHeld += m.held.length;
  }
  assert.ok(sawFail > 20 && sawHeld > 20, 'the seeds exercise both failures and held braces');
});
test('reveal: high-risk buildings fail more often than low-risk ones (what the overview shows is true)', () => {
  const n = { high: [0, 0], moderate: [0, 0], low: [0, 0] };
  for (const s of SEEDS) {
    const g = toQuake(s, 'quake', { braces: 0 });
    for (const b of revealModel(g).cards[0].bands) { n[b.band][0] += b.failed; n[b.band][1] += b.cells.length; }
  }
  const rate = (k) => n[k][0] / n[k][1];
  assert.ok(rate('high') > rate('moderate') && rate('moderate') > rate('low'), JSON.stringify(n));
  assert.ok(rate('low') < 0.05, 'low risk rarely fails');
});
test('a replayed session rebuilds the identical reveal, REVEAL views included', () => {
  for (const s of SEEDS.slice(0, 12)) for (const hz of ['quake', 'flood']) {
    const g = playRandom(s, hz), r = replay(g.bytes());
    assert.deepEqual(revealModel(r), revealModel(g));
    assert.deepEqual(r.views, g.views);
    assert.equal(g.views.length, revealModel(g).cards.length);
  }
});
test('REVEAL events are recorded, change nothing, and are refused outside the reveal', () => {
  const g = toQuake(SEEDS[3]);
  const before = JSON.stringify({ o: [...g.outcome.collapsed], s: g.stage, b: [...g.braced] });
  const m = revealModel(g);
  for (const c of m.cards) assert.ok(g.apply([EV.REVEAL, 900, c.bid]));
  assert.equal(g.apply([EV.REVEAL, 901, 200]), null, 'unknown building refused');
  assert.equal(JSON.stringify({ o: [...g.outcome.collapsed], s: g.stage, b: [...g.braced] }), before);
  assert.deepEqual(g.views.map((v) => v.bid), m.cards.map((c) => c.bid));
  assert.equal(new Game(5).apply([EV.REVEAL, 1, 0]), null, 'not before the quake');
  const r = replay(g.bytes());
  assert.deepEqual(r.views, g.views);
  assert.deepEqual(r.summary(), g.summary());
  const v1 = g.bytes(); v1[2] = 1;
  assert.equal(decode(v1).head.ver, 1, 'older version bytes still decode');
});
