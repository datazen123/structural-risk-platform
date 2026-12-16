// Browser tests for Brace in headless Chromium at phone sizes.
//   node --test apps/brace/test/browser.test.mjs
// Playwright is resolved from the project, then the global npm root; the suite
// skips (not fails) if neither has it. It plays every stage through synthetic
// taps on a pinned seed, switches skins, pauses, reloads offline via the
// service worker, and loads the single-file bundle with all network refused.
// What this cannot tell you: anything about real iOS Safari or Android WebView.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let pw = null;
try { pw = require('playwright'); } catch {
  try { pw = require(join(execSync('npm root -g').toString().trim(), 'playwright')); } catch {}
}
const ROOT = fileURLToPath(new URL('../../', import.meta.url));          // apps/
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const SEED = 12345;
let server, base, browser;

before(async () => {
  if (!pw) return;
  server = createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = normalize(join(ROOT, p));
    if (!f.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    try { res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' }).end(await readFile(f)); }
    catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/brace/`;
  browser = await pw.chromium.launch();
});
after(async () => { await browser?.close(); server?.close(); });

async function open(width, height, url = base + '?seed=' + SEED, o = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: o.dpr || 2, isMobile: true, hasTouch: true, reducedMotion: o.reducedMotion || 'no-preference' });
  if (o.skill) await ctx.addInitScript((s) => localStorage.setItem('brace.skill', s), JSON.stringify(o.skill));
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__brace && window.__brace.game());
  return { ctx, page, errors };
}
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const stage = (page) => page.evaluate(() => window.__brace.game().stage);
async function minTarget(page, sel) {
  const boxes = await page.$$eval(sel, (els) => els.filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(); return [r.width, r.height, e.id || e.className]; }));
  for (const [w, h, id] of boxes) assert.ok(w >= 44 && h >= 44, `${id} is ${w}x${h}, under 44px`);
}

/** Wait until the round's camera move has finished. */
const settled = (page) => page.waitForFunction(() => window.__brace.settled());
/** Find every target of the current round by tapping its tool, then it.
 *  Returns the number tapped; waits for the result card. */
async function playRound(page) {
  await page.waitForFunction(() => window.__brace.game().inRound);
  await settled(page);
  const targets = await page.evaluate(() => window.__brace.game().round.targets);
  let tapped = 0;
  for (const f of targets) {
    if (await page.evaluate((f) => window.__brace.game().found.has(f), f)) continue;
    const cls = await page.evaluate((f) => window.__brace.game().d.features[f].cls, f);
    if (await page.getAttribute('#tool' + cls, 'aria-pressed') !== 'true') await page.tap('#tool' + cls);
    const [x, y] = await page.evaluate((f) => window.__brace.featureXY(f), f);
    await page.touchscreen.tap(x, y);
    tapped++;
  }
  await page.waitForSelector('#result:not([hidden])');
  return tapped;
}
/** Next round, or a fresh district when this one has nothing left at the player's level. */
async function nextRound(page) {
  if ((await page.textContent('#resnext')) === 'Next round') { await page.tap('#resnext'); return; }
  await page.tap('#resnext');                       // continue to the block
  await page.tap('#resnext');                       // past the spot summary
  await page.tap('#mbtn'); await page.tap('#newgame');
}

/** Play all four stages through the UI. Returns the final summary. */
async function playThrough(page, w, h) {
  await page.tap('#begin');
  assert.equal(await stage(page), 'spot');
  await minTarget(page, '#tools button, #top button, #camctl button');
  // three short rounds, then on to the block
  for (let r = 0; r < 3; r++) {
    assert.ok(await playRound(page) >= 1);
    assert.equal(await overflow(page), 0, 'overflow in spot');
    await minTarget(page, '#result button');
    if (r < 2 && (await page.textContent('#resnext')) === 'Next round') await page.tap('#resnext');
    else break;
  }
  const s = await page.evaluate(() => window.__brace.game().spotStats());
  assert.ok(s.found >= 3, `found ${s.found}`);
  await page.waitForFunction(() => /found/.test(document.getElementById('live').textContent));
  if (await page.$('#toblock')) await page.tap('#toblock'); else await page.tap('#resnext');
  await page.tap('#resnext');
  assert.equal(await stage(page), 'score');
  await page.tap('#ack');
  await page.waitForTimeout(700);
  // brace up to three buildings by tapping them on the map
  for (let k = 0; k < 6; k++) {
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
  await page.tap('#resnext');
  assert.equal(await stage(page), 'route');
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
  await page.tap('#skip');
  await page.waitForSelector('#result:not([hidden])');
  await page.tap('#resnext');
  assert.equal(await stage(page), 'triage');
  const sol = await page.evaluate(() => { const g = window.__brace.game(); return g.best ?? null; });
  assert.equal(sol, null);
  // place every token where the exact solver would, by tapping chip then card
  const plan = await page.evaluate(() => window.__brace.solve().assign);
  for (const [i, a] of plan.entries()) {
    if (a < 0) continue;
    const type = await page.evaluate((i) => { const t = window.__brace.game().sc.tokens[i]; return t.kind + t.type; }, i);
    // the yard groups by type; tap the group chip, then the card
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
  await page.tap('#resnext');
  await page.waitForSelector('#fexport');
  return r;
}

for (const [w, h] of [[390, 844], [360, 800]]) {
  test(`${w}x${h}: clean load, honest intro, all four stages playable by touch`, { skip: !pw && 'playwright not installed' }, async () => {
    const { ctx, page, errors } = await open(w, h);
    try {
      const vp = await page.getAttribute('meta[name=viewport]', 'content');
      assert.doesNotMatch(vp, /user-scalable|maximum-scale/);
      assert.equal(await page.title(), 'Brace: Before the Quake');
      const intro = await page.textContent('#intro');
      assert.match(intro, /Brace is a game\.\s*Its risk scores are not engineering assessments\. Labels stay on your device\./);
      assert.match(await page.textContent('#about'), /could one day help train models that screen buildings, with consent/);
      assert.equal(await overflow(page), 0);
      await minTarget(page, '#intro button');
      const r = await playThrough(page, w, h);
      assert.ok(r.events > 10);
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('brace.labels')));
      assert.equal(saved.info.synthetic, true);
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
}

test('skin switch changes the look, not the game; pause stops the clock', { skip: !pw && 'playwright not installed' }, async () => {
  const { ctx, page, errors } = await open(390, 844);
  try {
    await page.tap('#begin');
    const before = await page.evaluate(() => JSON.stringify(window.__brace.game().d));
    const acc0 = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
    await page.tap('#mbtn');
    await page.tap('[data-skin="grove"]');
    await page.tap('#settings [data-close]');
    assert.equal(await page.evaluate(() => window.__brace.skin()), 'grove');
    const acc1 = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
    assert.notEqual(acc0, acc1);
    assert.match(await page.textContent('#toolrow'), /Stilt floor/);
    assert.equal(await page.evaluate(() => JSON.stringify(window.__brace.game().d)), before);
    // pause: clock stops
    await page.tap('#pbtn');
    assert.equal(await page.isVisible('#paused'), true);
    const c0 = await page.textContent('#clock');
    await page.waitForTimeout(1300);
    assert.equal(await page.textContent('#clock'), c0);
    await page.waitForFunction(() => /Paused/.test(document.getElementById('live').textContent));
    await page.tap('#resume');
    assert.equal(await page.evaluate(() => window.__brace.paused()), false);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('offline: a second visit works with the network gone (service worker)', { skip: !pw && 'playwright not installed' }, async () => {
  const { ctx, page, errors } = await open(390, 844, base);
  try {
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload({ waitUntil: 'load' });                     // now controlled
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await ctx.setOffline(true);
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.__brace && window.__brace.game());
    await page.tap('#begin');
    assert.equal(await stage(page), 'spot');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

const SINGLE = join(REPO, 'dist-brace-single/index.html');
test('single-file bundle: no network requests, no service worker, playable', { skip: (!pw && 'playwright not installed') || (!existsSync(SINGLE) && 'run scripts/bundle-brace.py first') }, async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [], requests = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith('http://bundle.test/')) return r.fulfill({ body: '', contentType: 'text/html' }); requests.push(u); return r.abort(); });
  const html = await readFile(SINGLE, 'utf8');
  await page.route('http://bundle.test/', (r) => r.fulfill({ body: html, contentType: 'text/html' }));
  try {
    await page.goto('http://bundle.test/', { waitUntil: 'load' });
    await page.waitForFunction(() => window.__brace && window.__brace.game());
    // localStorage blocked, as in a sandboxed iframe: the game must still run
    await page.evaluate(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); });
    await page.tap('#begin');
    await page.tap('#mbtn'); await page.tap('#skipblock'); await page.tap('#resnext');
    assert.equal(await stage(page), 'score');
    assert.deepEqual(requests, [], 'bundle made network requests');
    assert.equal(await page.evaluate(() => navigator.serviceWorker?.controller ?? null), null);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// ---------------------------------------------------------------- v0.2.0: onboarding + adaptive difficulty
const live = (page) => page.textContent('#live');
test('first load: a 15-20 s tutorial with one risk type, a hint flash, and big success feedback', { skip: !pw && 'playwright not installed' }, async () => {
  const { ctx, page, errors } = await open(390, 844);
  try {
    await page.tap('#begin');
    // one tool only, the rest locked; a coach line; one example flashes, then stops
    assert.equal(await page.$$eval('#toolrow button', (b) => b.length), 1);
    assert.match(await page.textContent('#toolrow'), /Soft storey/);
    assert.match(await page.textContent('#locks'), /4 more risk types unlock/);
    assert.match(await page.textContent('#coach'), /open ground floors on thin columns/i);
    await page.waitForFunction(() => /open ground floors/i.test(document.getElementById('live').textContent));
    await page.waitForSelector('#flash i', { state: 'visible', timeout: 500 });
    const g = await page.evaluate(() => { const r = window.__brace.game().round; return { n: r.targets.length, hints: r.hints, cfg: r.cfg }; });
    assert.ok(g.n >= 2 && g.n <= 3, `${g.n} targets`);
    assert.equal(g.hints.length, 1); assert.equal(g.hints[0].why, 0);
    assert.equal(g.cfg.level, 1);
    await page.waitForSelector('#flash', { state: 'hidden', timeout: 2500 });
    assert.equal(await overflow(page), 0);
    await minTarget(page, '#tools button, #top button, #camctl button');
    await playRound(page);
    assert.ok(await page.evaluate(() => window.__brace.clock()) < 20000, 'tutorial took under 20 s of game time');
    assert.match(await page.textContent('#resultbox'), /Round 1 complete/);
    assert.ok(await page.isVisible('#resultbox .burst'));
    const sk = await page.evaluate(() => window.__brace.skill());
    assert.equal(sk.intro, 1 << 2);
    assert.deepEqual(JSON.parse(await page.evaluate(() => localStorage.getItem('brace.skill'))), sk, 'skill persisted');
    await page.tap('#resnext');
    // round 2 brings in exactly one new type, with its own flash
    await page.waitForFunction(() => window.__brace.game().rounds.length === 2);
    const r2 = await page.evaluate(() => window.__brace.game().round);
    assert.ok([1, 2].includes(Object.keys([...Array(5)]).filter((k) => r2.cfg.news & (1 << k)).length));
    assert.ok(r2.hints.length >= 1 && r2.hints.every((h) => h.why === 0));
    assert.match(await page.textContent('#coach'), /New/);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('reduced motion: the hint is a static outline, not a pulse', { skip: !pw && 'playwright not installed' }, async () => {
  const { ctx, page, errors } = await open(390, 844, undefined, { reducedMotion: 'reduce' });
  try {
    await page.tap('#begin');
    await page.waitForSelector('#flash i', { state: 'visible', timeout: 500 });
    assert.equal(await page.$eval('#flash i', (e) => getComputedStyle(e).animationName), 'none');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('a scripted expert reaches level 4 within 6 rounds; skill survives a reload', { skip: !pw && 'playwright not installed' }, async () => {
  const { ctx, page, errors } = await open(390, 844);
  try {
    await page.tap('#begin');
    const levels = [];
    for (let r = 0; r < 6; r++) {
      await playRound(page);
      levels.push(await page.evaluate(() => window.__brace.skill().level));
      if (levels[levels.length - 1] >= 4) break;
      await nextRound(page);
    }
    assert.ok(Math.max(...levels) >= 4, `levels ${levels}`);
    await page.waitForFunction(() => /Level/.test(document.getElementById('resultbox').textContent));
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.__brace && window.__brace.game());
    assert.ok(await page.evaluate(() => window.__brace.skill().level) >= 4);
    await page.tap('#begin');
    await page.waitForFunction(() => window.__brace.game().inRound);
    const cfg = await page.evaluate(() => window.__brace.game().round.cfg);
    assert.ok(cfg.level >= 4 && cfg.targets >= 5, 'a returning expert skips the tutorial');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

/** A spot on the map with no feature near it, for a deliberate miss. */
const emptyXY = (page) => page.evaluate(() => {
  const g = window.__brace.game(), pts = g.d.features.map((f) => window.__brace.featureXY(f.id));
  for (let y = 140; y < innerHeight - 260; y += 23) for (let x = 30; x < innerWidth - 80; x += 19)
    if (pts.every(([u, v]) => Math.hypot(u - x, v - y) > 70)) return [x, y];
  return [40, 150];
});
test('a scripted novice (misses, needs hints) stays at level 2 or below and gets more help', { skip: !pw && 'playwright not installed' }, async () => {
  const { ctx, page, errors } = await open(390, 844);
  try {
    await page.tap('#begin');
    const cfgs = [];
    for (let r = 0; r < 3; r++) {
      await page.waitForFunction(() => window.__brace.game().inRound);
      await settled(page);
      cfgs.push(await page.evaluate(() => window.__brace.game().round.cfg));
      // two wrong taps -> an auto-hint; tap only what the game points at, then give up
      for (let k = 0; k < 2; k++) { const [x, y] = await emptyXY(page); await page.touchscreen.tap(x, y); }
      await page.waitForFunction(() => window.__brace.game().round.hints.some((h) => h.why === 2));
      const fid = await page.evaluate(() => window.__brace.game().round.hints.find((h) => h.why === 2).fid);
      const [x, y] = await page.evaluate((f) => window.__brace.featureXY(f), fid);
      await page.touchscreen.tap(x, y);
      if (await page.evaluate(() => window.__brace.game().inRound)) await page.tap('#finish');
      await page.waitForSelector('#result:not([hidden])');
      assert.ok(await page.evaluate(() => window.__brace.skill().level) <= 2);
      await nextRound(page);
    }
    assert.ok(cfgs.every((c) => c.level <= 2));
    assert.ok(cfgs[2].hints > cfgs[0].hints && cfgs[2].idle < cfgs[0].idle, 'more and sooner hints');
    assert.ok(cfgs.every((c) => Object.keys([...Array(5)]).filter((k) => c.cats & (1 << k)).length <= 2), 'no new types piled on');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

for (const [w, h] of [[390, 844], [360, 800]]) {
  test(`${w}x${h}: round layout fits (tutorial, a level-4 round)`, { skip: !pw && 'playwright not installed' }, async () => {
    for (const skill of [null, { v: 1, level: 4, intro: 31, rounds: 9, assist: 0, pace: 1, r: [110, 110, 110, 110, 110], n: [9, 9, 9, 9, 9] }]) {
      const { ctx, page, errors } = await open(w, h, undefined, skill ? { skill } : {});
      try {
        await page.tap('#begin');
        await page.waitForFunction(() => window.__brace.game().inRound);
        await settled(page);
        assert.equal(await overflow(page), 0);
        await minTarget(page, '#tools button, #top button, #camctl button');
        const box = await page.$eval('#tools', (e) => e.getBoundingClientRect().bottom);
        assert.ok(box <= h + 0.5, 'tool strip on screen');
        // every target is on screen and above the tool strip
        const top = await page.$eval('#tools', (e) => e.getBoundingClientRect().top);
        const xy = await page.evaluate(() => window.__brace.game().round.targets.map((f) => window.__brace.featureXY(f)));
        for (const [x, y] of xy) assert.ok(x > 0 && x < w && y > 50 && y < top, `target at ${x},${y}`);
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    }
  });
}
