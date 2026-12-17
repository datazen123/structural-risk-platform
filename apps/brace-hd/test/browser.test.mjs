// Browser tests for Brace HD in headless Chromium (WebGL via SwiftShader) at
// phone sizes. Needs `npm run build` and `npm run build:single` first.
//   node --test apps/brace-hd/test/browser.test.mjs
// Plays every stage through synthetic taps on a pinned seed, then replays the
// event log through the MVP's own sim and requires the identical result (the
// same seeded game in either version, ADR-011). Also: no console errors, no
// horizontal overflow, 44 px targets, the single-file build with the network
// refused, and the rendered three.js scene checked by worldlint.
// What this cannot tell you: real iOS Safari / Android GPU behaviour or frame rate.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { replay } from '../../brace/src/game.js';
import { fromB64 } from '../../brace/src/tele.js';
import { generate } from '../../brace/src/district.js';
import { lint } from '../../../tools/worldlint/rules.mjs';

const require = createRequire(import.meta.url);
let pw = null;
try { pw = require('playwright'); } catch {
  try { pw = require(join(execSync('npm root -g').toString().trim(), 'playwright')); } catch {}
}
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const DIST = join(REPO, 'dist-brace-hd/');
const SINGLE = join(REPO, 'dist-brace-hd-single/index.html');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.glb': 'model/gltf-binary', '.json': 'application/json' };
const SEED = 12345;
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
let server, base, browser;
const skip = (!pw && 'playwright not installed') || (!existsSync(join(DIST, 'index.html')) && 'run `npm run build` in apps/brace-hd first');

before(async () => {
  if (skip) return;
  server = createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = normalize(join(DIST, p));
    if (!f.startsWith(DIST)) { res.writeHead(403).end(); return; }
    try { res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' }).end(await readFile(f)); }
    catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await pw.chromium.launch({ args: ARGS });
});
after(async () => { await browser?.close(); server?.close(); });

async function open(width, height, url = base + '?seed=' + SEED) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__braceHD && window.__braceHD.ready(), null, { timeout: 90000 });
  return { ctx, page, errors };
}
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const stage = (page) => page.evaluate(() => window.__brace.game().stage);
async function minTarget(page, sel) {
  const boxes = await page.$$eval(sel, (els) => els.filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(); return [r.width, r.height, e.id || e.className]; }));
  for (const [w, h, id] of boxes) assert.ok(w >= 44 && h >= 44, `${id} is ${w}x${h}, under 44px`);
}

/** Show, don't tell (apps/brace/docs/ux-principles.md, same check as the MVP): no overlay text block over
 *  25 words (About and .honest whitelisted); debrief and reveal cards, move chips and hand labels at most 8. */
async function wordCheck(page, where) {
  const bad = await page.evaluate(() => {
    const vis = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
    const roots = [...document.querySelectorAll('#panel, #tools, #coach, #toast, #reveal, #rdeck, #rcmp, #timeup, .hand, .sheet .box')].filter(vis);
    const own = (el) => { let t = ''; for (const n of el.childNodes) { if (n.nodeType === 3) t += n.textContent + ' '; else if (n.nodeType === 1 && getComputedStyle(n).display === 'inline') t += own(n) + ' '; } return t; };
    const count = (t) => t.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length;
    const out = [];
    for (const r of roots) for (const el of [r, ...r.querySelectorAll('*')]) {
      if (el.closest('#about, .honest') || !vis(el) || getComputedStyle(el).display === 'inline') continue;
      const n = count(own(el));
      if (n > 25) out.push(`${n} words: "${own(el).trim().replace(/\s+/g, ' ').slice(0, 90)}"`);
    }
    for (const c of document.querySelectorAll('#reveal .say, #rdeck .say, .dchip, .hand b')) { const n = count(c.textContent); if (n > 8) out.push(`card ${n} words: ${c.textContent}`); }
    return out;
  });
  assert.deepEqual(bad, [], `text-heavy overlay in ${where}`);
}

/** Play all four stages through the UI. */
async function playThrough(page, w, h) {
  await page.tap('#begin');
  assert.equal(await stage(page), 'spot');
  await minTarget(page, '#tools button, #top button, #camctl button');
  // adaptive rounds (shared adapt.js through the spotRoundConfig() seam): the tutorial asks for one type
  await page.waitForFunction(() => window.__brace.game().inRound);
  const cfg0 = await page.evaluate(() => window.__brace.game().round.cfg);
  assert.equal(cfg0.level, 1, 'a first-timer starts at level 1');
  assert.equal(await page.$$eval('#toolrow button', (b) => b.length), 1, 'tutorial: one risk type');
  assert.match(await page.textContent('#locks'), /4 more risk types unlock/);
  await page.waitForFunction(() => window.__brace.flashes() >= 1, null, { timeout: 5000 });   // the 1.2 s 'Like this' flash was shown
  assert.ok(await page.evaluate(() => window.__brace.game().round.hints.some((h) => h.why === 0)), 'hint logged');
  for (let r = 0; r < 2; r++) {
    await page.waitForFunction(() => window.__brace.game().inRound && window.__brace.settled());
    const targets = await page.evaluate(() => window.__brace.game().round.targets);
    for (const f of targets) {
      const cls = await page.evaluate((f) => window.__brace.game().d.features[f].cls, f);
      if (await page.getAttribute('#tool' + cls, 'aria-pressed') !== 'true') await page.tap('#tool' + cls);
      const [x, y] = await page.evaluate((f) => window.__brace.featureXY(f), f);
      await page.touchscreen.tap(x, y);
    }
    await page.waitForSelector('#result:not([hidden])');
    assert.equal(await overflow(page), 0, 'overflow in spot');
    if (r === 0) { assert.match(await page.textContent('#resultbox'), /Round 1 complete/); await page.tap('#resnext'); }
  }
  const s = await page.evaluate(() => window.__brace.game().spotStats());
  assert.ok(s.found >= 3, `found ${s.found}`);
  assert.ok(await page.evaluate(() => window.__brace.skill().intro) > 0, 'skill learned and kept');
  // on to the block
  if (await page.$('#toblock')) await page.tap('#toblock');
  else { await page.tap('#result [id=resnext]'); if (await stage(page) === 'spot') { await page.tap('#mbtn'); await page.tap('#skipblock'); } }
  await page.tap('#resnext');
  assert.equal(await stage(page), 'score');
  await page.tap('#ack');
  await page.waitForTimeout(400);
  assert.ok(await page.evaluate(() => window.__braceHD.manifest().items.some((it) => it.fid === window.__brace.game().change.id)), 'the new roof tank is drawn');
  for (let k = 0; k < 8; k++) {
    const bid = await page.evaluate(() => { const g = window.__brace.game(); return g.d.buildings.find((b) => b.use !== 'hospital' && !g.braced.has(b.id) && (() => { const [x, y] = window.__brace.buildingXY(b.id); return x > 20 && x < innerWidth - 70 && y > 90 && y < innerHeight * 0.5; })())?.id; });
    if (bid == null) break;
    const [x, y] = await page.evaluate((b) => window.__brace.buildingXY(b), bid);
    await page.touchscreen.tap(x, y);
    if (await page.$('#brace')) await page.tap('#brace');
    if (await page.evaluate(() => window.__brace.game().braced.size) >= 3) break;
  }
  assert.ok(await page.evaluate(() => window.__brace.game().braced.size) >= 1, 'braced at least one');
  assert.equal(await overflow(page), 0, 'overflow in score');
  await page.tap('#quake');
  // the quake reveal (P031): no modal; every outcome marked on the map, cards to step through
  await page.waitForSelector('#reveal');
  assert.equal(await stage(page), 'route');
  assert.equal(await page.isVisible('#result'), false, 'no modal over the map');
  await page.waitForFunction(() => window.__brace.settled());
  const rv = await page.evaluate(() => window.__brace.reveal());
  const mk = await page.evaluate(() => window.__brace.markers());
  assert.deepEqual(mk.filter((m) => m.kind === 'failed').map((m) => m.bid).sort((a, b) => a - b), [...rv.failed].sort((a, b) => a - b), 'N failed markers = N failed buildings');
  assert.deepEqual(mk.filter((m) => m.kind === 'held').map((m) => m.bid).sort((a, b) => a - b), [...rv.held].sort((a, b) => a - b));
  for (const m of mk) assert.ok(m.y < rv.deckTop, `${m.kind} marker under the deck`);
  assert.ok(rv.deckTop >= h * 0.55, 'the deck covers at most 45%');
  assert.equal(await overflow(page), 0, 'overflow in the reveal');
  await minTarget(page, '#reveal button, #rcmp button');
  for (let i = 1; i < rv.cards; i++) {
    await page.tap('#rnext');
    const c = await page.evaluate(() => window.__brace.reveal());
    if (rv.failed.includes(c.bid)) {
      await page.waitForFunction(() => window.__brace.settled());
      const feats = await page.evaluate((b) => window.__brace.game().d.features.filter((f) => f.bid === b).length, c.bid);
      assert.equal(await page.$$eval('#calls .call', (e) => e.length), feats, 'feature callouts anchored on the failed building');
    }
  }
  assert.equal(await page.textContent('#rgo'), 'Plan the routes →');
  await page.tap('#rgo');
  const plans = await page.evaluate(() => {
    const g = window.__brace.game(), d = g.d, bl = g.outcome.blocked;
    const adj = d.nodes.map(() => []); for (const e of d.edges) if (!bl.has(e.id)) { adj[e.a].push(e.b); adj[e.b].push(e.a); }
    return d.hoods.map((h) => { const prev = { [h.node]: -1 }, q = [h.node]; while (q.length) { const u = q.shift();
      if (d.spaces.some((s) => s.entry.includes(u))) { const p = []; for (let x = u; x !== -1; x = prev[x]) p.unshift(x); return p; }
      for (const v of adj[u]) if (!(v in prev)) { prev[v] = u; q.push(v); } } return null; });
  });
  for (const [hd, p] of plans.entries()) {
    await page.tap(`[data-hood="${hd}"]`);
    for (const nid of p.slice(1)) { const [x, y] = await page.evaluate((n) => window.__brace.nodeXY(n), nid); await page.touchscreen.tap(x, y); }
  }
  assert.equal(await page.evaluate(() => window.__brace.game().routes.filter(Boolean).length), plans.length, 'every route drawn by tapping');
  await page.tap('#run');
  await page.tap('#skip', { timeout: 1500 }).catch(() => {});
  // v0.4.0: the route debrief (ghost ideal, pointer, cards) replaces the result sheet
  await page.waitForSelector('#rdeck');
  await wordCheck(page, 'route debrief');
  while (await page.evaluate(() => { const r = window.__brace.routeDebrief(); return r.i < r.cards - 1; })) await page.tap('#rnext');
  assert.equal(await page.textContent('#rgo'), 'Move the patients →');
  await page.tap('#rgo');
  assert.equal(await stage(page), 'triage');
  await wordCheck(page, 'triage');
  assert.ok(await page.$$eval('#panel .need svg', (e) => e.length) >= 2, 'needs shown as icons');
  const plan = await page.evaluate(() => window.__brace.solve().assign);
  for (const [i, a] of plan.entries()) {
    if (a < 0) continue;
    const type = await page.evaluate((i) => { const t = window.__brace.game().sc.tokens[i]; return t.kind + t.type; }, i);
    const chip = await page.evaluateHandle((type) => [...document.querySelectorAll('#yard [data-tok]')].find((e) => { const t = window.__brace.game().sc.tokens[+e.dataset.tok]; return t.kind + t.type === type; }), type);
    await chip.asElement().tap();
    await page.tap(`[data-dest="${a}"] .h`);
  }
  await minTarget(page, '#panel button');
  assert.equal(await overflow(page), 0, 'overflow in triage');
  await page.tap('#dispatch');
  const r = await page.evaluate(() => window.__brace.game().summary());
  assert.equal(r.stage, 'done');
  assert.equal(r.triage.score, r.triage.best, 'solver plan placed through the UI scores the best');
  assert.ok(await page.isVisible('.dok'), 'a best-possible dispatch is celebrated');
  assert.equal(await page.$$eval('.darrow', (e) => e.length), 0);
  await page.tap('#dsum');
  await page.waitForSelector('#fexport');
  return r;
}

for (const [w, h] of [[390, 844], [360, 800]]) {
  test(`${w}x${h}: loads clean, honest intro, every stage playable by touch, same result as the MVP sim`, { skip }, async () => {
    const { ctx, page, errors } = await open(w, h);
    try {
      assert.equal(await page.title(), 'Brace: Before the Quake');
      assert.match(await page.textContent('#intro'), /Brace is a game\.\s*Its risk scores are not engineering assessments\. Labels stay on your device\./);
      assert.equal(await overflow(page), 0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), true, 'no page scroll');
      await minTarget(page, '#intro button');
      const r = await playThrough(page, w, h);
      // parity: the HD client's event log, replayed by the MVP's own sim, gives the same game
      const log = await page.evaluate(() => JSON.parse(localStorage.getItem('brace.last')).log);
      const g = replay(fromB64(log));
      assert.deepEqual(g.summary(), r, 'MVP replay of the HD log differs');
      assert.ok(r.events > 10);
      // the rendered three.js scene is the linted world
      const scene = await page.evaluate(() => ({ man: window.__braceHD.manifest(), scene: window.__braceHD.scene(), kit: window.__braceHD.kitMeta }));
      const d = generate(SEED);
      const res = lint(scene.man, { kit: scene.kit, district: { ...d, features: [...d.features, g.change] }, scene: scene.scene });
      assert.deepEqual(res.errors.filter((e) => e.rule === 'scene_match' || e.rule === 'perf_budget'), []);
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
}

test('skin switch changes the look, not the game; sound is off by default', { skip }, async () => {
  const { ctx, page, errors } = await open(390, 844);
  try {
    await page.tap('#begin');
    assert.equal(await page.getAttribute('#sbtn', 'aria-pressed'), 'false');
    const before = await page.evaluate(() => JSON.stringify(window.__brace.game().d));
    await page.tap('#mbtn');
    await page.tap('[data-skin="grove"]');
    await page.waitForFunction(() => window.__braceHD.manifest().skin === 'grove');
    await page.tap('#settings [data-close]');
    assert.match(await page.textContent('#toolrow'), /Stilt floor/);
    assert.equal(await page.evaluate(() => JSON.stringify(window.__brace.game().d)), before);
    assert.equal(await page.evaluate(() => window.__braceHD.manifest().items.some((it) => it.rwc === 'car')), false, 'no cars in the Grove');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('single-file build: no network requests, no service worker, playable with storage blocked', { skip: skip || (!existsSync(SINGLE) && 'run `npm run build:single` first') }, async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [], requests = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.route('**/*', (r) => { const u = r.request().url(); if (u === 'http://bundle.test/') return r.fallback(); requests.push(u); return r.abort(); });
  const html = await readFile(SINGLE, 'utf8');
  await page.route('http://bundle.test/', (r) => r.fulfill({ body: html, contentType: 'text/html' }));
  await page.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); });
  try {
    await page.goto('http://bundle.test/', { waitUntil: 'load' });
    await page.waitForFunction(() => window.__braceHD && window.__braceHD.ready(), null, { timeout: 90000 });
    await page.tap('#begin');
    await page.tap('#mbtn'); await page.tap('#skipblock'); await page.tap('#resnext');
    assert.equal(await stage(page), 'score');
    assert.deepEqual(requests.filter((u) => !u.startsWith('data:') && !u.startsWith('blob:')), [], 'bundle made network requests');
    assert.equal(await page.evaluate(() => navigator.serviceWorker?.controller ?? null), null);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('frame rate (indicative only: headless SwiftShader, no GPU)', { skip }, async () => {
  const { ctx, page } = await open(390, 844, base + '?seed=' + SEED);
  try {
    await page.tap('#begin');
    await page.waitForTimeout(4000);
    const fps = await page.evaluate(() => window.__braceHD.fps());
    const dpr = await page.evaluate(() => window.__braceHD.dpr());
    const out = join(REPO, 'apps/brace-hd/test/.last-fps.json');
    await mkdir(join(REPO, 'apps/brace-hd/test'), { recursive: true });
    await writeFile(out, JSON.stringify({ fps: Math.round(fps * 10) / 10, dpr, note: 'headless SwiftShader; not a phone measurement' }) + '\n');
    console.log(`   headless fps ${fps.toFixed(1)} at dpr ${dpr}`);
    assert.ok(fps > 0);
  } finally { await ctx.close(); }
});
void readFileSync;

// ---------------------------------------------------------------- v0.4.0 (P032): the debriefs and Spot to 100% in 3D
async function hdToRouteDebrief(page) {
  await page.tap('#begin');
  await page.tap('#mbtn'); await page.tap('#skipblock'); await page.tap('#resnext');
  await page.tap('#ack');
  await page.tap('#quake');
  await page.waitForSelector('#reveal');
  await page.tap('#rgo');
  // the longest drawable route (up to 7 corners) for neighbourhood 1, the shortest for 2, none for 3
  const rt = await page.evaluate(() => { const g = window.__brace.game(), d = g.d, bl = g.outcome.blocked;
    const adj = d.nodes.map(() => []); for (const e of d.edges) if (!bl.has(e.id)) { adj[e.a].push(e.b); adj[e.b].push(e.a); }
    const ent = new Set(d.spaces.flatMap((s) => s.entry));
    let best = null; const go = (p) => { const u = p[p.length - 1]; if (p.length > 1 && ent.has(u)) { if (!best || p.length > best.length) best = p.slice(); return; } if (p.length > 7) return; for (const v of adj[u]) if (!p.includes(v)) go([...p, v]); };
    go([d.hoods[0].node]);
    const bfs = (s) => { const prev = { [s]: -1 }, q = [s]; while (q.length) { const u = q.shift(); if (ent.has(u)) { const p = []; for (let x = u; x !== -1; x = prev[x]) p.unshift(x); return p; } for (const v of adj[u]) if (!(v in prev)) { prev[v] = u; q.push(v); } } };
    return [best, bfs(d.hoods[1].node), null]; });
  for (const [hd, p] of rt.entries()) {
    if (!p) continue;
    await page.tap(`[data-hood="${hd}"]`);
    for (const nid of p.slice(1)) { const [x, y] = await page.evaluate((n) => window.__brace.nodeXY(n), nid); await page.touchscreen.tap(x, y); }
  }
  assert.ok(await page.isVisible('#panel .howto svg'), 'route instruction is an example drawing');
  await wordCheck(page, 'route panel');
  await page.tap('#run');
  await page.tap('#skip', { timeout: 1500 }).catch(() => {});
  await page.waitForSelector('#rdeck');
}
for (const [w, h] of [[390, 844], [360, 800]]) {
  test(`HD ${w}x${h}: route debrief (3D ghost ribbon + pointer at the first wrong corner, Try again to the ideal) and dispatch debrief (N arrows, best replay)`, { skip }, async () => {
    const { ctx, page, errors } = await open(w, h, base + '?seed=777');
    try {
      await hdToRouteDebrief(page);
      await wordCheck(page, 'route debrief');
      assert.equal(await overflow(page), 0);
      await minTarget(page, '#rdeck button');
      await page.tap('#rnext');
      await page.waitForFunction(() => window.__brace.settled());
      const x = (await page.evaluate(() => window.__brace.routeDebrief())).hoods[0];
      assert.ok(!['ideal', 'good'].includes(x.cue), `a poor route gets a cue (${x.cue})`);
      await page.waitForFunction((n) => window.__brace.markers().some((m) => m.kind === 'pointer' && m.node === n), x.at);
      assert.ok((await page.evaluate(() => window.__brace.markers())).some((m) => m.kind === 'ghost' && m.hood === 0), 'the ideal is drawn');
      assert.ok(await page.evaluate(() => window.__braceHD.world().ghostMats.length >= 1), 'the ideal is a glowing ribbon in the 3D scene');
      await page.tap('[data-try="0"]');
      for (const nid of x.best.slice(1)) { const [px, py] = await page.evaluate((n) => window.__brace.nodeXY(n), nid); await page.touchscreen.tap(px, py); }
      await page.waitForFunction(() => window.__brace.routeDebrief().hoods[0].tryIdeal);
      // P033: the new route replays first, then the result is named
      await page.waitForFunction(() => /Same as ideal|As good as ideal/.test(document.querySelector('#rpoint b')?.textContent || ''), null, { timeout: 20000 });
      while (await page.evaluate(() => { const r = window.__brace.routeDebrief(); return r.i < r.cards - 1; })) await page.tap('#rnext');
      await page.tap('#rgo');
      assert.equal(await stage(page), 'triage');
      const n = await page.evaluate(() => window.__brace.game().sc.tokens.length);
      for (let i = 0; i < n; i++) {
        if (i % 4 === 3) continue;
        const k = await page.evaluate((i) => { const g = window.__brace.game(); for (let k = g.sc.dests.length - 1; k >= 0; k--) if (g.check(i, k).ok) return k; return -1; }, i);
        if (k < 0) continue;
        const chip = await page.evaluateHandle((i) => { const t = window.__brace.game().sc.tokens[i]; return [...document.querySelectorAll('#yard [data-tok]')].find((e) => { const u = window.__brace.game().sc.tokens[+e.dataset.tok]; return u.kind + u.type === t.kind + t.type; }); }, i);
        if (!chip.asElement()) continue;
        await chip.asElement().tap(); await page.tap(`[data-dest="${k}"] .h`);
      }
      await page.tap('#dispatch');
      const dd = await page.evaluate(() => window.__brace.dispatchDebrief());
      assert.ok(dd.moves.length >= 1);
      await page.waitForSelector('.darrows');
      assert.equal(await page.$$eval('.darrow', (e) => e.length), dd.moves.length, 'N arrows = N misplacements');
      assert.ok(await page.$('#dpoint'));
      await wordCheck(page, 'dispatch debrief');
      await minTarget(page, '#panel button');
      assert.equal(await overflow(page), 0);
      await page.tap('[data-dv="best"]');
      assert.equal(await page.$$eval('.pin.moved', (e) => e.length), dd.moves.length);
      // the HD log still replays exactly in the MVP sim, debrief events and tries included
      const s = await page.evaluate(() => window.__brace.game().summary());
      const g = replay(Uint8Array.from(await page.evaluate(() => Array.from(window.__brace.game().bytes()))));
      assert.deepEqual(g.summary(), s);
      assert.equal(s.tries.length, 1);
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
}
test('HD: Spot time-up offers +30 s / Keep looking / Show me / End round; Show me reaches 100%', { skip }, async () => {
  const { ctx, page, errors } = await open(390, 844);
  try {
    await page.tap('#begin');
    await page.waitForFunction(() => window.__brace.game().inRound && window.__brace.settled());
    const t0 = await page.evaluate(() => window.__brace.game().round.targets[0]);
    for (let k = 0; k < 3 && !(await page.evaluate((f) => window.__brace.game().found.has(f), t0)); k++) {
      await page.waitForTimeout(300);
      const [x, y] = await page.evaluate((f) => window.__brace.featureXY(f), t0);
      await page.touchscreen.tap(x, y);
    }
    await page.evaluate(() => window.__brace.expire());
    await page.waitForSelector('#timeup:not([hidden])');
    assert.deepEqual(await page.$$eval('#timeup button', (b) => b.map((e) => e.textContent)), ['+30 s', 'Keep looking', 'Show me', 'End round']);
    await minTarget(page, '#timeup button');
    await wordCheck(page, 'time up');
    await page.tap('#tushow');
    for (let k = 0; k < 6 && await page.evaluate(() => window.__brace.game().inRound); k++) {
      await page.waitForFunction(() => window.__brace.markers().some((m) => m.kind === 'show'));
      const m = await page.evaluate(() => window.__brace.markers().find((m) => m.kind === 'show'));
      await page.touchscreen.tap(m.x, m.y);
      await page.waitForTimeout(150);
    }
    await page.waitForSelector('#result:not([hidden])');
    const R = await page.evaluate(() => { const g = window.__brace.game(); return { why: g.rounds[0].why, st: g.roundStats() }; });
    assert.equal(R.why, 'complete'); assert.equal(R.st.found, R.st.total);
    assert.ok(await page.$('#resultbox .ring'));
    assert.match(await page.textContent('#resultbox h2'), /100%/);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// ---------------------------------------------------------------- brace-hd 0.4.0 (P033): a fair, self-explanatory reveal in 3D
async function hdToQuake(page) {
  await page.tap('#begin');
  await page.tap('#mbtn'); await page.tap('#skipblock'); await page.tap('#resnext');
  await page.tap('#ack');
  const ids = await page.evaluate(() => { const g = window.__brace.game(), sc = g.truthScores();
    return g.d.buildings.filter((b) => b.use !== 'hospital').sort((a, b) => sc[b.id].score - sc[a.id].score).slice(0, 3).map((b) => b.id); });
  for (const bid of ids) {
    await page.evaluate((b) => window.__brace.focus(b), bid);
    await page.waitForTimeout(150);
    const [x, y] = await page.evaluate((b) => window.__brace.buildingXY(b), bid);
    await page.touchscreen.tap(x, y);
    if (await page.$('#brace')) await page.tap('#brace');
  }
  await page.tap('#quake');
  await page.waitForFunction(() => !!window.__brace.reveal(), null, { timeout: 30000, polling: 300 });
  await page.waitForFunction(() => window.__brace.settled(), null, { timeout: 30000, polling: 300 });
}
test('HD 390x844: reveal marks, legend, leader lines (remembered), meter, before views rendered in 3D, good call (P033)', { skip }, async () => {
  const { ctx, page, errors } = await open(390, 844, base + '?seed=777');
  try {
    await hdToQuake(page);
    const rv = await page.evaluate(() => window.__brace.reveal());
    const mk = await page.evaluate(() => window.__brace.markers());
    assert.ok(mk.some((m) => m.kind === 'failed' && m.style === 'ring'));
    for (const m of mk.filter((x) => x.kind === 'closed')) assert.equal(m.icon, 'barrier');
    await page.waitForSelector('#rlegend', { timeout: 6000 });
    await wordCheck(page, 'legend');
    await page.tap('#lgot');
    await page.waitForFunction((n) => window.__brace.markers().filter((m) => m.kind === 'link').length === n, rv.failed.length + rv.held.length, { timeout: 5000, polling: 200 });
    await page.tap('#reveal [data-links]');
    assert.equal(await page.evaluate(() => localStorage.getItem('brace.pref.links')), '0');
    await page.waitForFunction(() => window.__brace.markers().filter((m) => m.kind === 'link').length === 0, null, { polling: 200 });
    await page.tap('#reveal [data-links]');
    await minTarget(page, '#reveal button, #rcmp button');
    await page.tap('#rnext');
    await page.waitForFunction(() => window.__brace.settled(), null, { polling: 300 });
    assert.match(await page.$eval('#reveal .rcard.on .rzl', (e) => e.textContent), /Flag 60/);
    const btn = await page.$('#reveal .rcard.on [data-before]');
    if (btn) {
      await btn.tap();
      await page.waitForSelector('#bsheet');
      const n = await page.$$eval('#bsheet canvas', (e) => e.length);
      assert.ok(n >= 2 && n <= 3);
      assert.ok(await page.$eval('#bsheet canvas', (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const v = new Set(); for (let i = 0; i < d.length; i += 400) v.add(d[i] >> 4); return v.size > 3; }), 'the 3D view is drawn');
      assert.ok(await page.$$eval('#bsheet .bc2', (e) => e.length) >= 1);
      await wordCheck(page, 'before views');
      await page.tap('#bdone');
      // the live scene is back: rubble still there
      assert.ok(await page.evaluate(() => window.__braceHD.world().post.visible));
    }
    while (await page.evaluate(() => { const r = window.__brace.reveal(); return r.i < r.cards - 1; })) await page.tap('#rnext');
    if (await page.evaluate(() => window.__brace.game().summary().braced.some((b) => window.__brace.game().truthScores()[b].score >= 60))) assert.ok(await page.$('#reveal .rcard.on .bc.high'));
    await wordCheck(page, 'held card');
    // version string in Settings
    await page.tap('#mbtn');
    assert.match(await page.textContent('#buildv'), /^brace-hd 0\.4\.0 \(sim 0\.5\.0\)$/);
    await page.tap('#settings [data-close]');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});
