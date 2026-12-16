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

async function open(width, height, url = base + '?seed=' + SEED) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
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

/** Play all four stages through the UI. Returns the final summary. */
async function playThrough(page, w, h) {
  await page.tap('#begin');
  assert.equal(await stage(page), 'spot');
  await minTarget(page, '#tools button, #top button, #camctl button');
  // label every on-screen feature with the right tool
  const n = await page.evaluate(() => window.__brace.game().d.features.length);
  let hits = 0;
  for (let f = 0; f < n; f++) {
    const [x, y] = await page.evaluate((f) => window.__brace.featureXY(f), f);
    if (x < 8 || x > w - 60 || y < 80 || y > h - 150) continue;
    const cls = await page.evaluate((f) => window.__brace.game().d.features[f].cls, f);
    await page.tap('#tool' + cls);
    await page.touchscreen.tap(x, y);
    hits++;
  }
  assert.ok(hits >= 3, 'some features on screen at start');
  const s = await page.evaluate(() => window.__brace.game().spotStats());
  assert.ok(s.found >= 3, `found ${s.found}`);
  await page.waitForFunction(() => /found/.test(document.getElementById('live').textContent));
  assert.equal(await overflow(page), 0, 'overflow in spot');
  await page.tap('#finish');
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
    assert.match(await page.textContent('#toolrow'), /Honey pot/);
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
    await page.tap('#finish'); await page.tap('#resnext');
    assert.equal(await stage(page), 'score');
    assert.deepEqual(requests, [], 'bundle made network requests');
    assert.equal(await page.evaluate(() => navigator.serviceWorker?.controller ?? null), null);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});
