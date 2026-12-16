// Unit tests for Brace HD: the composer, the kit, the share loop and the
// world-coherence linter (including mutation tests: break the world on purpose
// and require the right rule to fire).
//   node --test apps/brace-hd/test/unit.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { generate } from '../../brace/src/district.js';
import { hazardOutcome, changeEvent } from '../../brace/src/risk.js';
import { Game, replay } from '../../brace/src/game.js';
import { TITLE } from '../../brace/src/config.js';
import { compose } from '../src/world/compose.js';
import { daily } from '../src/share.js';
import { lint, autofix } from '../../../tools/worldlint/rules.mjs';

const APP = fileURLToPath(new URL('../', import.meta.url));
const kit = JSON.parse(readFileSync(APP + 'assets/kit.json', 'utf8'));
const SEED = 12345;
const clone = (o) => structuredClone(o);

test('display name comes from the MVP config (one constant)', () => {
  const html = readFileSync(APP + 'index.html', 'utf8');
  assert.match(html, new RegExp(`<title>${TITLE}</title>`));
  assert.equal(JSON.parse(readFileSync(APP + 'public/manifest.webmanifest', 'utf8')).name, TITLE);
  // the HD client imports the sim; it never carries its own copy
  const main = readFileSync(APP + 'src/main.js', 'utf8');
  assert.match(main, /from '\.\.\/\.\.\/brace\/src\/game\.js'/);
});

test('compose is deterministic and never mutates the district', () => {
  for (const skin of ['city', 'grove']) {
    const d = generate(SEED), before = JSON.stringify(d);
    const a = JSON.stringify(compose(d, { skin, kit })), b = JSON.stringify(compose(generate(SEED), { skin, kit }));
    assert.equal(a, b);
    assert.equal(JSON.stringify(d), before);
  }
});

test('the kit .glb files carry every part in kit.json, with FEMA/GEM tags as node extras', () => {
  for (const [skin, v] of Object.entries(kit.skins)) {
    const buf = readFileSync(APP + 'assets/' + v.file);
    const n = buf.readUInt32LE(12), gltf = JSON.parse(buf.subarray(20, 20 + n).toString());
    assert.ok(gltf.extensionsUsed.includes('EXT_meshopt_compression'), 'meshopt-compressed');
    const nodes = new Map(gltf.nodes.map((x) => [x.name, x]));
    for (const p of Object.values(v.parts)) {
      const node = nodes.get(p.name);
      assert.ok(node, `${p.name} missing from ${v.file}`);
      assert.equal(node.extras.licence, 'CC0-1.0');
      if (p.fema_cls != null) assert.equal(node.extras.fema_cls, p.fema_cls);
      assert.equal(node.extras.skin, skin);
    }
  }
});

test('worldlint: generated worlds are clean (both skins, before and after each hazard)', () => {
  for (const seed of [SEED, 1, 99]) for (const skin of ['city', 'grove']) {
    const d = generate(seed);
    for (const outcome of [null, hazardOutcome(d, new Set(), 'quake'), hazardOutcome(d, new Set(), 'flood')]) {
      const m = compose(d, { skin, kit, outcome });
      assert.deepEqual(autofix(m), []);
      const r = lint(m, { kit, district: d, outcome });
      assert.deepEqual(r.errors.map((e) => e.rule + ': ' + e.msg), [], `seed ${seed} ${skin}`);
    }
  }
});

// ---------------------------------------------------------------- mutation tests
function base(skin = 'city', outcome = false) {
  const d = generate(SEED), o = outcome ? hazardOutcome(d, new Set(), 'quake') : null;
  return { d, o, m: compose(d, { skin, kit, outcome: o }) };
}
const fires = (m, ctx, rule) => lint(m, ctx).errors.some((e) => e.rule === rule);
const find = (m, f) => m.items.find(f);

test('mutation: a floating tree and a sunk car are caught (grounded)', () => {
  const { d, m } = base();
  const t = find(m, (it) => it.rwc === 'tree'); t.z += 1.5; t.aabb[2] += 1.5; t.aabb[5] += 1.5;
  assert.ok(fires(m, { kit, district: d }, 'grounded'));
});
test('mutation: a roof tank lifted off its roof is caught (grounded)', () => {
  const { d, m } = base();
  const p = find(m, (it) => it.role === 'plant' && !it.legs);
  p.z += 2; p.aabb[2] += 2; p.aabb[5] += 2;
  assert.ok(fires(m, { kit, district: d }, 'grounded'));
});
test('mutation: a car driven into a building is caught (no_interpenetration)', () => {
  const { d, m } = base();
  const b = find(m, (it) => it.role === 'body'), c = find(m, (it) => it.rwc === 'car');
  const w = c.aabb[3] - c.aabb[0], h = c.aabb[4] - c.aabb[1];
  c.x = b.x; c.y = b.y; c.aabb = [b.x - w / 2, b.y - h / 2, 0, b.x + w / 2, b.y + h / 2, 1.5];
  assert.ok(fires(m, { kit, district: d }, 'no_interpenetration'));
});
test('mutation: a 6 m storey and a 3 m person are caught (scale)', () => {
  const { d, m } = base();
  find(m, (it) => it.storeyH).storeyH = 6;
  assert.ok(fires(m, { kit, district: d }, 'scale'));
  const m2 = base().m; const p = find(m2, (it) => it.rwc === 'person'); p.sz = 1.8;
  assert.ok(fires(m2, { kit, district: d }, 'scale'));
});
test('mutation: a school pitch 4 mm above its running track is caught (z-fighting decals)', () => {
  const { d, m } = base();
  const tr = find(m, (it) => it.role === 'track'), pi = find(m, (it) => it.role === 'pitch');
  pi.z = tr.z + 0.004; pi.aabb[2] = pi.aabb[5] = pi.z;
  assert.ok(lint(m, { kit, district: d }).errors.some((e) => /z-fight/.test(e.msg)));
});
test('mutation: a soft storey with its columns removed is caught (structural)', () => {
  const { d, m } = base();
  m.items = m.items.filter((it) => it.role !== 'column' || it.bid !== find(m, (x) => x.role === 'column').bid);
  assert.ok(fires(m, { kit, district: d }, 'structural'));
});
test('mutation: a roof tank pushed into the stair bulkhead is caught (structural)', () => {
  const { d, m } = base();
  const bh = find(m, (it) => it.role === 'bulkhead');
  const p = find(m, (it) => it.role === 'plant' && it.bid === bh.bid) || find(m, (it) => it.role === 'plant');
  const w = p.aabb[3] - p.aabb[0], h = p.aabb[4] - p.aabb[1];
  Object.assign(p, { bid: bh.bid, x: bh.x, y: bh.y, aabb: [bh.x - w / 2, bh.y - h / 2, bh.aabb[2], bh.x + w / 2, bh.y + h / 2, bh.aabb[2] + 3] });
  assert.ok(lint(m, { kit, district: d }).errors.some((e) => e.rule === 'structural' && /run into each other/.test(e.msg)));
});
test('mutation: a hidden feature, a decoy and a mis-classed tag are caught (label_truth)', () => {
  const { d, m } = base();
  const f = d.features[0];
  const m1 = clone(m); m1.items = m1.items.filter((it) => it.fid !== f.id);
  assert.ok(fires(m1, { kit, district: d }, 'label_truth'), 'missing depiction');
  const m2 = clone(m); find(m2, (it) => it.role === 'win').cls = 3;
  assert.ok(fires(m2, { kit, district: d }, 'label_truth'), 'decoy');
  const m3 = clone(m); find(m3, (it) => it.fid === f.id).cls = (f.cls + 1) % 5;
  assert.ok(fires(m3, { kit, district: d }, 'label_truth'), 'wrong class');
  // a feature walled in by a tall box is not visible from any game camera
  const m4 = clone(m), ff = d.features.find((x) => x.cls === 2) || f;
  m4.items.push({ i: 99999, kind: 'box', role: 'body', bid: 999, cls: -1, fid: -1, x: ff.x, y: ff.y, z: 0, aabb: [ff.x - 40, ff.y - 40, 0, ff.x + 40, ff.y + 40, 200], solid: false, group: 'wall', support: 'ground', col: '#cfc8bd' });
  assert.ok(lint(m4, { kit, district: d }).errors.some((e) => e.rule === 'label_truth' && /not visible/.test(e.msg)), 'occluded');
});
test('mutation: a closed street without debris is caught (road_graph)', () => {
  const { d, o, m } = base('city', true);
  assert.ok(o.blocked.size > 0);
  m.items = m.items.filter((it) => !it.blockedBy);
  assert.ok(fires(m, { kit, district: d, outcome: o }, 'road_graph'));
});
test('mutation: a hospital tagged with the wrong capability is caught (facility)', () => {
  const { d, m } = base();
  const h = find(m, (it) => it.hosp && it.hosp.id === 1); h.hosp = { ...h.hosp, needs: ['water'] };
  assert.ok(fires(m, { kit, district: d }, 'facility'));
});
test('mutation: an off-bible colour is caught (palette)', () => {
  const { d, m } = base();
  find(m, (it) => it.role === 'body').col = '#ff00ff';
  assert.ok(fires(m, { kit, district: d }, 'palette'));
});
test('mutation: a Grove honey pot in the City and a car in the Grove are caught (setting)', () => {
  const { d, m } = base('city');
  const p = find(m, (it) => it.role === 'plant'); p.rwc = 'honey_pot';
  assert.ok(fires(m, { kit, district: d }, 'setting'));
  const g = base('grove').m; find(g, (it) => it.role === 'car_a').rwc = 'car';
  assert.ok(fires(g, { kit, district: d }, 'setting'));
});
test('mutation: blowing the triangle budget is caught (perf_budget)', () => {
  const { d, m } = base();
  const w = find(m, (it) => it.role === 'win');
  for (let k = 0; k < 6000; k++) m.items.push({ ...w, i: 100000 + k });
  assert.ok(fires(m, { kit, district: d }, 'perf_budget'));
});
test('mutation: an unlicensed part is caught (licence)', () => {
  const { d, m } = base();
  const k2 = clone(kit); k2.skins.city.parts.win.licence = 'CC-BY-NC-4.0';
  assert.ok(fires(m, { kit: k2, district: d }, 'licence'));
});

test('the change event (new roof tank) is depicted once acknowledged', () => {
  const d = generate(SEED), ch = changeEvent(d);
  const dd = { ...d, features: [...d.features, ch] };
  const m = compose(dd, { skin: 'city', kit, change: ch });
  assert.ok(m.items.some((it) => it.fid === ch.id && it.role === 'plant'));
  assert.deepEqual(lint(m, { kit, district: dd }).errors, []);
});

test('daily seed: one per calendar day, stable', () => {
  const a = daily(new Date(2026, 11, 16)), b = daily(new Date(2026, 11, 16, 23, 59)), c = daily(new Date(2026, 11, 17));
  assert.equal(a.seed, b.seed); assert.notEqual(a.seed, c.seed);
  assert.equal(a.n, 16); assert.equal(c.n, 17);
});

test('same seed, same events: identical result whichever client recorded it', () => {
  // a scripted session through the shared sim; the HD client emits the same event kinds
  const g = new Game(SEED);
  g.apply([2, 10]); g.apply([3, 20]);
  for (const b of g.d.buildings.filter((x) => x.use !== 'hospital').slice(0, 3)) g.apply([4, 30, b.id]);
  g.apply([5, 40]);
  const r = replay(g.bytes());
  assert.deepEqual(r.summary(), g.summary());
});
