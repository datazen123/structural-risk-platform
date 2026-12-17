// Unit tests for Brace's pure modules. node --test apps/brace/test/logic.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generate, CLS, FORMAT, distances } from '../src/district.js';
import { scoreAll, truth, aggregate, hazardOutcome, connected, WEIGHTS, base, screening, FLAG_AT } from '../src/risk.js';
import { simulate, routeValid, Flow, idealRoutes, candidateRoutes, planBetter, entryMap } from '../src/evac.js';
import { scenario, evaluate, solve, canPlace } from '../src/triage.js';
import { Game, replay } from '../src/game.js';
import { encode, decode, EV, VER, cocoExport, toB64, fromB64 } from '../src/tele.js';
import { quantCam, dequantCam, basis, project, resolveTap } from '../src/cam.js';
import { SKINS } from '../src/skins.js';
import { TITLE, CLASSES } from '../src/config.js';
import { mulberry32 } from '../../game/src/rng.js';
import { newSkill, nextRoundConfig, updateSkill, planRound, roundBytes, fromRoundBytes, tutorialSeed, roundSeed,
  loadSkill, saveSkill, firstTimerSeconds, listOf, INTRO_ORDER, LEVELS, showCam, EVIDENCE, queueTeach, beforeCams, maskOf } from '../src/adapt.js';
import { session } from './players.mjs';
import { revealModel, cardLine, HELD_CARD, OVERVIEW_CARD, taughtMask, teachMask, REASON, BRACE_CALL } from '../src/reveal.js';
import { routeDebrief, triageDebrief, divergence, nextFix, CUE } from '../src/debrief.js';
import { quantTap } from '../src/cam.js';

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

// ---------------------------------------------------------------- v0.4.0: ideal debriefs, Spot to 100% (P032)
/** A small hand-made district: an n x m grid of corners, random street widths,
 *  some streets closed, two neighbourhoods, two open spaces. Only the fields the
 *  flow sim and the route search read. */
function tinyDistrict(seed) {
  const r = mulberry32(seed), cols = 2 + (seed % 5 === 0 ? 1 : 0), rows = 2, P = 100;
  const nodes = [], edges = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) nodes.push({ id: nodes.length, x: i * P, y: j * P, elev: 0 });
  const id = (i, j) => j * (cols + 1) + i;
  const add = (a, b) => { const wide = r() < 0.5; edges.push({ id: edges.length, a, b, w: wide ? 16 : 9, cap: wide ? 3 : 1.2, len: P }); };
  for (let j = 0; j <= rows; j++) for (let i = 0; i < cols; i++) add(id(i, j), id(i + 1, j));
  for (let j = 0; j < rows; j++) for (let i = 0; i <= cols; i++) add(id(i, j), id(i, j + 1));
  const spaces = [{ id: 0, kind: 'park', cap: 200 + Math.floor(r() * 500), entry: [id(cols, rows)] },
    { id: 1, kind: 'school', cap: 200 + Math.floor(r() * 400), entry: [id(cols, 0)] }];
  const hoods = [{ id: 0, name: 'a', node: id(0, 0), pop: 200 + Math.floor(r() * 500) }, { id: 1, name: 'b', node: id(0, rows), pop: 200 + Math.floor(r() * 500) }];
  const blocked = new Set();
  for (const e of edges) if (r() < 0.15) blocked.add(e.id);
  return { d: { P, nodes, edges, spaces, hoods }, blocked };
}
/** Every route a player could draw, by plain recursion (independent of candidateRoutes). */
function allDrawable(d, blocked, h) {
  const ent = entryMap(d), out = [];
  const go = (path) => {
    const u = path[path.length - 1];
    if (path.length > 1 && ent.has(u)) { out.push({ hood: h, space: ent.get(u), nodes: path.slice() }); return; }
    for (const e of d.edges) {
      if (blocked.has(e.id)) continue;
      const v = e.a === u ? e.b : e.b === u ? e.a : -1;
      if (v >= 0 && !path.includes(v)) go([...path, v]);
    }
  };
  go([d.hoods[h].node]);
  return out;
}
test('ideal routes: on small graphs the search is the brute-force optimum over every drawable plan', () => {
  let checked = 0;
  for (let s = 1; s <= 100; s++) {
    const { d, blocked } = tinyDistrict(s);
    // the ideal gives every neighbourhood that can reach open space a route
    const lists = d.hoods.map((h) => { const l = allDrawable(d, blocked, h.id); return l.length ? l : [null]; });
    let best = null;
    for (const a of lists[0]) for (const b of lists[1]) {
      const routes = [a, b], rs = routes.filter(Boolean);
      const p = { routes, res: simulate(d, blocked, rs), n: rs.length, len: rs.reduce((x, r) => x + r.nodes.length - 1, 0) };
      if (planBetter(p, best)) best = p;
    }
    const id = idealRoutes(d, { blocked }, [], { slack: 99 });
    assert.equal(id.res.evac, best.res.evac, `seed ${s}: people safe`);
    assert.equal(id.res.t, best.res.t, `seed ${s}: time`);
    assert.equal(id.len, best.len, `seed ${s}: length`);
    id.routes.forEach((r) => r && assert.ok(routeValid(d, blocked, r), 'every ideal route is drawable'));
    checked++;
  }
  assert.equal(checked, 100);
});
test('ideal routes: never worse than the player in the same flow sim (random plans, 60 districts)', () => {
  const r = mulberry32(99);
  for (const s of SEEDS) {
    const d = generate(s), o = hazardOutcome(d, new Set(), s % 3 ? 'quake' : 'flood');
    const player = d.hoods.map((h) => { const c = candidateRoutes(d, o.blocked, h.id, { slack: 6 }); return r() < 0.15 || !c.length ? null : c[Math.floor(r() * c.length)]; });
    const mine = simulate(d, o.blocked, player.filter(Boolean));
    const id = idealRoutes(d, o, player);
    assert.ok(id.res.evac >= mine.evac, `seed ${s}: ideal ${id.res.evac} < player ${mine.evac}`);
    assert.equal(id.res.evac, simulate(d, o.blocked, id.routes.filter(Boolean)).evac, 'the ideal result is the sim of the ideal routes');
    id.routes.forEach((rt, h) => { if (rt) { assert.ok(routeValid(d, o.blocked, rt)); assert.equal(rt.hood, h); } });
    assert.deepEqual(idealRoutes(d, o, player), id, 'deterministic');
  }
});
test('route debrief: the pointer is the first corner where the routes part, with a cue', () => {
  let seen = new Set();
  for (const s of SEEDS) {
    const d = generate(s), g = new Game(s);
    g.apply([EV.END_SPOT, 1]); g.apply([EV.ACK, 2]); g.apply([EV.QUAKE, 3]);
    d.hoods.forEach((h, i) => { const c = candidateRoutes(g.d, g.outcome.blocked, h.id); const rt = c[(s + i) % Math.max(1, c.length)]; if (rt && (s + i) % 5) g.apply([EV.ROUTE, 4, h.id, rt.space, rt.nodes.length, ...rt.nodes]); });
    g.apply([EV.EVAC, 5]);
    const m = routeDebrief(g);
    assert.ok(m.ideal >= m.you);
    for (const x of m.hoods) {
      seen.add(x.cue);
      assert.ok(CUE[x.cue]);
      if (!x.mine) { assert.equal(x.cue, 'start'); assert.equal(x.at, g.d.hoods[x.hood].node); continue; }
      if (x.cue === 'ideal' || x.cue === 'good') { assert.equal(x.at, -1); continue; }
      // the routes agree up to the pointer and part right after it
      assert.deepEqual(x.mine.nodes.slice(0, x.k), x.best.nodes.slice(0, x.k));
      assert.equal(x.at, x.mine.nodes[x.k - 1]);
      assert.notEqual(x.mine.nodes[x.k], x.best.nodes[x.k]);
    }
  }
  for (const c of ['start', 'turn', 'ideal']) assert.ok(seen.has(c), 'exercised cue ' + c);
  assert.ok(seen.has('narrow') || seen.has('full'), 'a reason cue is exercised');
});
test('route try-again: scored in the same sim, logged, never changes the evacuation result; replays', () => {
  const g = new Game(777);
  g.apply([EV.END_SPOT, 1]); g.apply([EV.ACK, 2]); g.apply([EV.QUAKE, 3]);
  const c = candidateRoutes(g.d, g.outcome.blocked, 0);
  const worst = c[c.length - 1];
  g.apply([EV.ROUTE, 4, 0, worst.space, worst.nodes.length, ...worst.nodes]);
  assert.equal(g.apply([EV.ROUTE_TRY, 5, 0, worst.space, worst.nodes.length, ...worst.nodes]), null, 'no tries before Evacuate');
  g.apply([EV.EVAC, 6]);
  const before = JSON.stringify(g.evac), m = routeDebrief(g), ideal = m.hoods[0].best;
  const tr = g.apply([EV.ROUTE_TRY, 7, 0, ideal.space, ideal.nodes.length, ...ideal.nodes]);
  assert.ok(tr && tr.evac === m.ideal, 'the ideal route, with the ideal elsewhere, is the ideal total');
  assert.equal(JSON.stringify(g.evac), before, 'evacuation result unchanged');
  const m2 = routeDebrief(g);
  assert.equal(m2.hoods[0].tries, 1); assert.ok(m2.hoods[0].tryIdeal);
  assert.equal(g.apply([EV.ROUTE_TRY, 8, 0, 0, 2, 0, 15]), null, 'an undrawable route is refused');
  g.apply([EV.DEBRIEF, 9, 1, 0]);
  const r = replay(g.bytes());
  assert.deepEqual(r.summary(), g.summary());
  assert.equal(r.summary().tries.length, 1);
});
test('dispatch debrief: lists exactly the misplaced tokens; fixing them reaches the optimum', () => {
  const r = mulberry32(7);
  for (const s of SEEDS) {
    const d = generate(s), o = hazardOutcome(d, new Set(), 'quake'), sc = scenario(d, o.blocked);
    const assign = sc.tokens.map(() => -1);
    for (const t of sc.tokens) { const a = Math.floor(r() * (sc.dests.length + 1)) - 1; if (a < 0 || canPlace(sc, assign, t.id, a).ok) assign[t.id] = a; }
    const plain = solve(sc), near = solve(sc, assign);
    assert.equal(near.score, plain.score, 'the preferred optimum is still optimal');
    assert.equal(evaluate(sc, near.assign).score, plain.score);
    const g = { sc, assign, triage: evaluate(sc, assign), best: near };
    const m = triageDebrief(g);
    const diff = sc.tokens.filter((t) => assign[t.id] !== near.assign[t.id]).map((t) => t.id);
    assert.deepEqual(m.moves.map((x) => x.tok), diff, 'exactly the tokens that differ');
    const fixed = assign.slice(); for (const x of m.moves) fixed[x.tok] = x.to;
    assert.equal(evaluate(sc, fixed).score, m.best, 'moving them gives the best score');
    const dPlain = sc.tokens.filter((t) => assign[t.id] !== plain.assign[t.id]).length;
    assert.ok(m.moves.length <= dPlain, 'the nearest optimum moves no more than an arbitrary one');
    if (m.you === m.best) assert.ok(m.moves.length === 0 || m.moves.every((x) => x.pts === 0 || x.why !== 'ok'));
    for (const x of m.moves) assert.ok(['stayed', 'late', 'no-power', 'no-water', 'full', 'cut', 'accepts', 'unneeded', 'bed', 'better'].includes(x.why), x.why);
  }
});
test('dispatch try-again: REDO reopens triage, the first score is kept, attempts are logged and replay', () => {
  const g = playRandom(11);
  assert.equal(g.stage, 'done');
  const first = g.triage.score;
  assert.ok(g.apply([EV.REDO, 9000]));
  assert.equal(g.stage, 'triage');
  for (const [i, a] of g.best.assign.entries()) g.apply([EV.ASSIGN, 9001, i, a + 1]);
  g.apply([EV.DISPATCH, 9002]);
  assert.equal(g.triage.score, g.best.score);
  const s = g.summary();
  assert.deepEqual(s.triage.attempts, [first, g.best.score]);
  assert.equal(s.triage.first, first);
  assert.equal(triageDebrief(g).moves.length, 0, 'a perfect retry has nothing to move');
  assert.deepEqual(replay(g.bytes()).summary(), s);
});

/** Drive a whole round through "show me": EXTEND 3, then HINT and a tap at showCam for each target. */
function showMeRound(g, skill, t, aspect) {
  const cfg = nextRoundConfig(skill, roundSeed(g.seed, g.rounds.length));
  const R = g.apply([EV.ROUND, t, ...roundBytes(cfg, skill)]);
  if (!R) return null;
  assert.ok(g.apply([EV.EXTEND, t + 450, 3]));
  for (const fid of R.targets) {
    if (g.found.has(fid)) continue;
    assert.ok(g.apply([EV.HINT, t + 451, fid, 3]));
    const f = g.d.features[fid], q = quantCam(showCam(g.d, fid, aspect), aspect), { cam, aspect: a } = dequantCam(q);
    const [u, v] = project(basis(cam), a, f.x, f.y, f.z);
    const l = g.apply([EV.LABEL, t + 460, f.cls, ...quantTap(u, v), ...q]);
    assert.equal(l.result, 'hit', `fid ${fid} tappable from showCam`);
    assert.equal(l.mode, 3);
  }
  assert.equal(R.why, 'complete');
  return R;
}
test('Spot: every round of 200 districts can reach 100% (show me: each target tappable from its camera)', () => {
  let rounds = 0;
  for (let s = 0; s < 200; s++) {
    const seed = (s * 2654435761 + 17) >>> 0, aspect = s % 2 ? 0.56 : 0.5;
    // every feature, from the show-me camera, through the quantised log path
    const d = generate(seed);
    for (const f of d.features) {
      const q = quantCam(showCam(d, f.id, aspect), aspect), { cam, aspect: a } = dequantCam(q);
      const [u, v, z] = project(basis(cam), a, f.x, f.y, f.z);
      assert.ok(z > 0 && u > 0.05 && u < 0.95 && v > 0.05 && v < 0.95, `seed ${seed} feature ${f.id} on screen`);
      const [su, sv] = quantTap(u, v);
      assert.equal(resolveTap(d, q, su, sv, f.cls, new Set()).fid, f.id, `seed ${seed} feature ${f.id} resolves`);
    }
    // and whole rounds, a novice's and the level-5 hunt, completed through the game
    const g = new Game(seed);
    let skill = newSkill(), t = 0;
    for (let k = 0; k < 3; k++) { const R = showMeRound(g, skill, t, aspect); if (!R) break; rounds++; skill = updateSkill(skill, g.roundReport()); t += 600; }
    const g5 = new Game(seed), R5 = showMeRound(g5, { v: 1, level: 5, intro: 31, rounds: 9, assist: 0, pace: 1, r: [120, 120, 120, 120, 120], n: [9, 9, 9, 9, 9] }, 0, aspect);
    assert.equal(R5.targets.length, g5.d.features.length, 'level 5 is the full hunt');
    assert.equal(g5.roundStats().found, g5.roundStats().total);
    rounds++;
  }
  assert.ok(rounds >= 600, `${rounds} rounds completed`);
});
test('Spot: +30 s and practice finish the round too; their labels are marked; replay is exact', () => {
  const g = new Game(tutorialSeed(4242));
  const cfg = nextRoundConfig(newSkill(), roundSeed(g.seed, 0));
  const R = g.apply([EV.ROUND, 0, ...roundBytes(cfg, newSkill())]);
  assert.equal(g.apply([EV.EXTEND, 1, 4]), null, 'unknown mode refused');
  assert.ok(g.apply([EV.EXTEND, 450, 1]));
  const q = (fid) => { const f = g.d.features[fid], q6 = quantCam(showCam(g.d, fid, 0.5), 0.5), { cam, aspect } = dequantCam(q6); const [u, v] = project(basis(cam), aspect, f.x, f.y, f.z); return [f.cls, ...quantTap(u, v), ...q6]; };
  const l1 = g.apply([EV.LABEL, 460, ...q(R.targets[0])]);
  assert.equal(l1.mode, 1);
  assert.ok(g.apply([EV.EXTEND, 760, 2]));
  for (const fid of R.targets.slice(1)) assert.equal(g.apply([EV.LABEL, 800, ...q(fid)]).mode, 2);
  assert.equal(R.why, 'complete');
  assert.equal(g.apply([EV.EXTEND, 801, 1]), null, 'nothing to extend once complete');
  const rep = g.roundReport();
  assert.deepEqual(rep.ext, [1, 2]);
  assert.deepEqual(rep.targets.map((x) => x.mode), [1, ...R.targets.slice(1).map(() => 2)]);
  const coco = cocoExport(g);
  assert.ok(coco.annotations.some((a) => a.assist === 'extra_time' && !a.practice));
  assert.ok(coco.annotations.some((a) => a.assist === 'practice' && a.practice));
  assert.deepEqual(replay(g.bytes()).summary(), g.summary());
  assert.deepEqual(replay(g.bytes()).roundReport(), rep);
});
test('skill: finds after the timer are weaker evidence (in time > +30 s > practice; show me = a miss)', () => {
  const base = { v: 1, level: 2, intro: (1 << 2) | (1 << 3), rounds: 3, assist: 0, pace: 1, r: [0, 0, 70, 70, 0], n: [6, 6, 6, 6, 6] };
  const cfg = { n: 3, level: 2, cats: (1 << 2) | (1 << 3), news: 0, targets: 3, radius: 60, distract: 2, timer: 50, idle: 8, wrong: 2, hints: 2 };
  const rep = (mode, at) => ({ cfg, dur: 500, why: 'complete', autoHints: 0, wrong: [], extra: [],
    targets: [{ fid: 1, cls: 2, at: 60, hinted: false, mode: 0 }, { fid: 2, cls: 3, at: 120, hinted: false, mode: 0 }, { fid: 3, cls: 2, at, hinted: mode === 3, mode }] });
  const inTime = updateSkill(base, rep(0, 200)).r[2];
  const extra = updateSkill(base, rep(1, 520)).r[2];
  const practice = updateSkill(base, rep(2, 900)).r[2];
  const shown = updateSkill(base, rep(3, 900)).r[2];
  const missed = updateSkill(base, { ...rep(0, -1), why: 'timeout' }).r[2];
  assert.ok(inTime > extra && extra > shown, `in time ${inTime} > +30 s ${extra} > shown ${shown}`);
  assert.ok(practice > shown, `practice ${practice} > shown ${shown}`);
  assert.equal(shown, missed, 'show me rates exactly like a miss');
  assert.ok(Math.abs(practice - base.r[2]) <= Math.abs(extra - base.r[2]) + 1, 'practice moves the rating least');
  assert.deepEqual(EVIDENCE.slice(1).map((e) => e.shift), [1, 2, 0]);
  // pace uses in-time finds only: a round finished in extra time is not "fast"
  assert.notEqual(updateSkill(base, rep(1, 520)).pace, 2);
});
test('log v3: new events encode, decode and replay; v2 logs still decode', () => {
  const ev = [[EV.EXTEND, 5, 2], [EV.ROUTE_TRY, 9, 1, 0, 3, 4, 5, 6], [EV.DEBRIEF, 10, 3, 2], [EV.REDO, 11]];
  const { head, events } = decode(encode({ seed: 1, hazard: 'quake', skin: 0 }, ev));
  assert.equal(head.ver, VER);
  assert.deepEqual(events.map((e) => [...e]), ev);
  const g = playRandom(6), b = g.bytes(); b[2] = 2;
  assert.deepEqual(replay(b).summary(), g.summary());
  assert.equal(new Game(1).apply([EV.DEBRIEF, 1, 0, 0]), null, 'no debrief before Evacuate');
});

// ---------------------------------------------------------------- v0.5.0: a fair, self-explanatory reveal (P033)
/** A game whose Spot stage was one adaptive round with the given skill: the
 *  player found every target, then ended Spot, braced and the quake hit. */
function roundQuake(seed, skill = newSkill(), braces = 1) {
  const g = new Game(seed), cfg = nextRoundConfig(skill, roundSeed(seed, 0));
  if (!g.apply([EV.ROUND, 1, ...roundBytes(cfg, skill)])) return null;
  for (const f of g.round.targets) g.found.add(f);
  g.apply([EV.END_SPOT, 9]); g.apply([EV.ACK, 10]);
  const sc = g.truthScores();
  g.d.buildings.filter((b) => b.use !== 'hospital').sort((a, b) => sc[b.id].score - sc[a.id].score || a.id - b.id).slice(0, braces).forEach((b, k) => g.apply([EV.BRACE, 11 + k, b.id]));
  g.apply([EV.QUAKE, 20]);
  return g;
}
test('fairness: features of types never taught are never counted as missed (P033)', () => {
  let fresh = 0, games = 0;
  for (const s of SEEDS) {
    const g = roundQuake(s);
    if (!g) continue;
    games++;
    const m = revealModel(g), taught = taughtMask(g);
    assert.equal(taught, maskOf([2]), 'after the tutorial round only soft storeys are taught');
    assert.equal(m.taught, taught);
    for (const c of m.cards.filter((x) => x.kind === 'failed')) {
      for (const f of c.b.feats) assert.equal(f.taught, f.spotted || f.cls === 2, `feature ${f.fid} taught flag`);
      assert.equal(c.b.missed, c.b.feats.filter((f) => !f.spotted && f.cls === 2).length, 'only taught types count as missed');
      assert.equal(c.b.fresh, c.b.feats.filter((f) => !f.spotted && f.cls !== 2).length);
      const line = cardLine(c);
      if (!c.b.missed) assert.doesNotMatch(line, /Missed|never flagged/, `"${line}" blames an untaught type`);
      if (c.b.missed) assert.ok(c.b.risk >= FLAG_AT ? /Missed/.test(line) || c.b.braced : true, line);
      assert.ok(words(line) <= 8, line);
      fresh += c.b.fresh;
    }
    // the taught set comes from the log alone (the found set here was seeded directly)
    assert.equal(taughtMask(replay(g.bytes())), taught);
  }
  assert.ok(games > 30 && fresh > 10, `seeds exercise untaught failures (${games} games, ${fresh} untaught features)`);
  // a game without rounds asked for every type at once: all taught (the v0.1 hunt and older logs)
  assert.equal(taughtMask(new Game(7)), 31);
});
test('honest lines: a failure below the flag line never implies fault (P033)', () => {
  let low = 0;
  for (const s of SEEDS) for (const hz of ['quake', 'flood']) {
    const g = toQuake(s, hz, { braces: 0 });
    for (const c of revealModel(g).cards.filter((x) => x.kind === 'failed')) {
      const line = cardLine(c);
      if (c.b.risk < FLAG_AT) { low++; assert.match(line, /failed anyway|by chance/, line); assert.doesNotMatch(line, /Missed|flagged/, line); }
    }
  }
  assert.ok(low > 5, `seeds exercise sub-flag failures (${low})`);
  assert.deepEqual(Object.keys(BRACE_CALL), ['high', 'moderate', 'low']);
  for (const r of REASON) assert.ok(words(r) <= 8, r);
});
test('queue-teach: a failure from untaught types only queues them; the next round teaches them first (P033)', () => {
  let queued = 0;
  for (const s of SEEDS) {
    const g = roundQuake(s);
    if (!g) continue;
    const m = revealModel(g), fails = m.cards.filter((c) => c.kind === 'failed').map((c) => c.b);
    assert.equal(m.teach, teachMask(fails));
    let want = 0;
    for (const b of fails) if (!b.braced && !b.missed && b.fresh) for (const f of b.feats) if (!f.taught) want |= 1 << f.cls;
    assert.equal(m.teach, want);
    assert.equal(m.teach & m.taught, 0, 'never queues a taught type');
    if (m.teach) { queued++; assert.equal(g.summary().teachNext, m.teach, 'logged in the summary'); }
  }
  assert.ok(queued > 5, `seeds queue types (${queued})`);
  // the queue jumps the intro order and opens the gate: roof mass (third in line) is taught next
  const sk = { ...newSkill(), intro: maskOf([2]), r: [0, 0, 20, 0, 0], n: [0, 0, 4, 0, 0], pace: 0 };
  assert.equal(nextRoundConfig(sk, 1).news, 0, 'gate closed without a queue');
  const q = queueTeach(sk, maskOf([0, 2]));
  assert.equal(q.due, maskOf([0]), 'taught types are not queued');
  assert.deepEqual(listOf(nextRoundConfig(q, 1).news), [0]);
  // once taught, the type leaves the queue
  const cfg = nextRoundConfig(q, 1);
  const after = updateSkill(q, { cfg, dur: 100, why: 'complete', autoHints: 0, targets: [], extra: [], wrong: [] });
  assert.equal(after.due, 0);
  // the queue survives storage and rides in the ROUND snapshot (pace byte, bits 2-6)
  assert.equal(loadSkill(saveSkill(q)).due, maskOf([0]));
  const rb = fromRoundBytes(roundBytes(cfg, q));
  assert.equal(rb.skill.due, maskOf([0])); assert.equal(rb.skill.pace, q.pace);
  assert.equal(fromRoundBytes(roundBytes(cfg, { ...q, due: 0, pace: 2 })).skill.due, 0, 'older logs read due 0');
});
test('before views: two or three cameras that see the building standing (P033)', () => {
  const d = generate(SEEDS[3]);
  for (const b of d.buildings.slice(0, 20)) {
    const cams = beforeCams(d, b.id, 0.75);
    assert.ok(cams.length >= 2 && cams.length <= 3);
    for (const c of cams) {
      const [u, v, z] = project(basis(c), 0.75, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.h / 2);
      assert.ok(z > 0 && u > 0.2 && u < 0.8 && v > 0.2 && v < 0.8, 'the building is in the middle of each view');
    }
  }
});
test('route debrief "Space full" names the full space (the player\'s) and the one with room (the ideal\'s) (P033)', () => {
  let n = 0;
  for (const s of SEEDS) {
    const d = generate(s), o = hazardOutcome(d, new Set(), 'quake');
    for (const h of d.hoods) {
      const cands = candidateRoutes(d, o.blocked, h.id);
      const a = cands.find((c) => c.nodes.length > 2);
      const b = a && cands.find((c) => c.space !== a.space && c.nodes[1] === a.nodes[1]);
      if (!b) continue;
      const fill = d.spaces.map((sp) => (sp.id === a.space ? sp.cap : 0));
      const dv = divergence(d, a, b, 10, 20, fill);
      if (dv.cue !== 'full') continue;
      n++;
      assert.equal(dv.full, a.space, 'the full space is the player\'s'); assert.equal(dv.room, b.space, 'the room is the ideal\'s');
      assert.ok(fill[dv.full] >= d.spaces[dv.full].cap);
    }
  }
  assert.ok(n > 3, `seeds exercise the full cue (${n})`);
  const g = playRandom(SEEDS[5]), rd = routeDebrief(g);
  assert.deepEqual(rd.fill, g.evac.fill); assert.deepEqual(rd.idealFill, g.ideal().res.fill);
  for (const x of rd.hoods) if (x.cue !== 'full') assert.equal(x.full, -1);
});
test('dispatch "Here": DEBRIEF what 5 is logged as practice and never changes the score (P033)', () => {
  const g = playRandom(SEEDS[2]);
  if (g.stage !== 'done') return;
  const before = JSON.stringify(g.triage);
  assert.ok(g.apply([EV.DEBRIEF, 900, 5, 0]));
  assert.equal(JSON.stringify(g.triage), before);
  assert.equal(g.apply([EV.DEBRIEF, 901, 6, 0]), null);
  assert.deepEqual(replay(g.bytes()).summary(), g.summary());
  // nextFix visits every move once, best gain first; all moved = the best plan
  let tested = 0;
  for (const s of SEEDS.slice(0, 20)) {
    const h = playRandom(s);
    if (h.stage !== 'done') continue;
    const m = triageDebrief(h), fixed = new Set();
    for (let k = nextFix(h.sc, h.assign, m.moves, fixed); k >= 0; k = nextFix(h.sc, h.assign, m.moves, fixed)) { assert.ok(!fixed.has(k)); fixed.add(k); }
    assert.equal(fixed.size, m.moves.length);
    const plan = h.assign.slice(); for (const x of m.moves) plan[x.tok] = x.to;
    assert.equal(evaluate(h.sc, plan).score, m.best);
    tested++;
  }
  assert.ok(tested > 5);
});
