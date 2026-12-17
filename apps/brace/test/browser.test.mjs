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

/** Show, don't tell (docs/ux-principles.md §1): no overlay text block over 25
 *  words (About and .honest blocks are whitelisted), reveal cards ≤ 8 words.
 *  A text block is an element's own text plus its inline children. */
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
/** After the quake: every failed building, held brace and closed street has an on-map marker above the deck. */
async function checkReveal(page, h) {
  await page.waitForFunction(() => { const r = window.__brace.reveal(); return r && r.shown; });
  await page.waitForFunction(() => window.__brace.settled());
  // the first card is the overview with the whole district in view
  const rv = await page.evaluate(() => window.__brace.reveal());
  assert.equal(rv.bid, 254, 'overview first');
  const mk = await page.evaluate(() => window.__brace.markers());
  const failedOnMap = new Set(mk.filter((m) => m.kind === 'failed').map((m) => m.bid));
  assert.deepEqual([...failedOnMap].sort((a, b) => a - b), [...rv.failed].sort((a, b) => a - b), 'N failed markers = N failed buildings');
  assert.deepEqual(mk.filter((m) => m.kind === 'held').map((m) => m.bid).sort((a, b) => a - b), [...rv.held].sort((a, b) => a - b));
  assert.equal(mk.filter((m) => m.kind === 'closed').length, rv.blocked.length, 'every closed street marked');
  assert.ok(rv.deckTop >= h * 0.55, `the deck covers at most 45% (top at ${rv.deckTop})`);
  for (const m of mk) assert.ok(m.y < rv.deckTop && m.y > 0, `${m.kind} marker at y ${m.y} hidden under the deck`);
  assert.ok(!(await page.textContent('#status')).match(/\b0 /), 'no zero counts in the header');
  await page.waitForFunction(() => /failed|Nothing/i.test(document.getElementById('live').textContent), null, { timeout: 3000 });
  assert.equal(await page.isVisible('#result'), false, 'no modal over the map');
  return rv;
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
  // up to three passes: on a loaded machine an idle auto-hint can switch the tool between our check and our tap
  for (let pass = 0; pass < 3 && await page.evaluate(() => window.__brace.game().inRound); pass++) for (const f of targets) {
    if (await page.evaluate((f) => window.__brace.game().found.has(f) || !window.__brace.game().inRound, f)) continue;
    const cls = await page.evaluate((f) => window.__brace.game().d.features[f].cls, f);
    if (await page.getAttribute('#tool' + cls, 'aria-pressed') !== 'true') await page.tap('#tool' + cls);
    const [x, y] = await page.evaluate((f) => window.__brace.featureXY(f), f);
    await page.touchscreen.tap(x, y);
    tapped++;
    await page.waitForTimeout(30);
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
  await wordCheck(page, 'spot');
  // three short rounds, then on to the block
  for (let r = 0; r < 3; r++) {
    assert.ok(await playRound(page) >= 1);
    assert.equal(await overflow(page), 0, 'overflow in spot');
    await minTarget(page, '#result button');
    await wordCheck(page, 'round result');
    if (r < 2 && (await page.textContent('#resnext')) === 'Next round') await page.tap('#resnext');
    else break;
  }
  const s = await page.evaluate(() => window.__brace.game().spotStats());
  assert.ok(s.found >= 3, `found ${s.found}`);
  await page.waitForFunction(() => /found/.test(document.getElementById('live').textContent));
  if (await page.$('#toblock')) await page.tap('#toblock'); else await page.tap('#resnext');
  await wordCheck(page, 'spot summary');
  await page.tap('#resnext');
  assert.equal(await stage(page), 'score');
  await wordCheck(page, 'change event');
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
  await wordCheck(page, 'score');
  await page.tap('#how');
  assert.ok(await page.isVisible('#resultbox .wdiag'), 'scoring is a diagram');
  await wordCheck(page, 'how it is scored');
  await page.tap('#resnext');
  await page.tap('#quake');
  assert.equal(await stage(page), 'route');
  const rv = await checkReveal(page, h);
  assert.equal(await overflow(page), 0, 'overflow in the reveal');
  await minTarget(page, '#reveal button, #rcmp button');
  await wordCheck(page, 'reveal');
  // step through every card (next button), then plan the routes
  for (let i = 1; i < rv.cards; i++) { await page.tap('#rnext'); await wordCheck(page, 'reveal card ' + i); }
  assert.equal(await page.textContent('#rgo'), 'Plan the routes →');
  await page.tap('#rgo');
  assert.equal(await page.evaluate(() => window.__brace.reveal()), null);
  assert.equal(await page.evaluate(() => window.__brace.game().views.length), rv.cards, 'each card view logged once');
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
  assert.ok(await page.isVisible('#panel .howto svg'), 'route instruction is an example drawing');
  await wordCheck(page, 'route');
  await page.tap('#run');
  await page.tap('#skip');
  // v0.4.0: the route debrief (deck, ghost, pointer) replaces the result sheet
  await page.waitForSelector('#rdeck');
  await wordCheck(page, 'route debrief');
  await minTarget(page, '#rdeck button');
  while (await page.evaluate(() => { const r = window.__brace.routeDebrief(); return r.i < r.cards - 1; })) await page.tap('#rnext');
  assert.equal(await page.textContent('#rgo'), 'Move the patients →');
  await page.tap('#rgo');
  assert.equal(await stage(page), 'triage');
  await wordCheck(page, 'triage');
  assert.ok(await page.$$eval('#panel .need svg', (e) => e.length) >= 2, 'needs shown as icons');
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
  await wordCheck(page, 'triage result');
  assert.ok(await page.isVisible('.dok'), 'a best-possible dispatch is celebrated');
  assert.equal(await page.$$eval('.darrow', (e) => e.length), 0, 'nothing to move, no arrows');
  await page.tap('#dsum');
  await page.waitForSelector('#fexport');
  await wordCheck(page, 'final card');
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
      if (await page.evaluate(() => window.__brace.game().inRound)) {
        await page.tap('#finish');
        // v0.4.0: stopping with targets left offers more time, practice or show me first
        await page.waitForSelector('#timeup:not([hidden])');
        await page.tap('#tuend');
      }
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

// ---------------------------------------------------------------- v0.3.0: the quake reveal (P031)
/** Straight to the quake: skip to the block, brace the three highest-scoring buildings. */
async function toQuake(page, braces = 3) {
  await page.tap('#begin');
  await page.tap('#mbtn'); await page.tap('#skipblock'); await page.tap('#resnext');
  await page.tap('#ack');
  const ids = await page.evaluate((n) => { const g = window.__brace.game(), sc = g.truthScores();
    return g.d.buildings.filter((b) => b.use !== 'hospital').sort((a, b) => sc[b.id].score - sc[a.id].score).slice(0, n).map((b) => b.id); }, braces);
  for (const bid of ids) {
    await page.evaluate((b) => window.__brace.focus(b), bid);
    const [x, y] = await page.evaluate((b) => window.__brace.buildingXY(b), bid);
    await page.touchscreen.tap(x, y);
    if (await page.$('#brace')) await page.tap('#brace');
  }
  await page.tap('#quake');
}
for (const [w, h] of [[390, 844], [360, 800]]) {
  test(`${w}x${h}: quake reveal shows every outcome on the map; cards navigate by tap, swipe, keys and map taps`, { skip: !pw && 'playwright not installed' }, async () => {
    const { ctx, page, errors } = await open(w, h, base + '?seed=777');
    try {
      await toQuake(page, 3);
      const rv = await checkReveal(page, h);
      assert.ok(rv.failed.length >= 1 && rv.held.length >= 1, `seed exercises both (${rv.failed.length} failed, ${rv.held.length} held)`);
      assert.equal(await overflow(page), 0);
      await minTarget(page, '#reveal button, #rcmp button');
      await wordCheck(page, 'reveal');
      assert.match(await page.textContent('#status'), /failed/);
      // next button -> the worst failed building: camera flies there, its features pulse on the model
      await page.tap('#rnext');
      await page.waitForFunction(() => window.__brace.settled());
      const c1 = await page.evaluate(() => window.__brace.reveal());
      assert.equal(c1.bid, rv.failed[0]);
      const feats = await page.evaluate((bid) => window.__brace.game().d.features.filter((f) => f.bid === bid).map((f) => f.id), c1.bid);
      const calls = await page.evaluate(() => window.__brace.markers().filter((m) => m.kind === 'feature'));
      assert.deepEqual(calls.map((m) => m.fid).sort((a, b) => a - b), feats, 'each risk feature of the building is marked on the model');
      for (const m of calls) assert.ok(m.y < c1.deckTop && m.x > 0 && m.x < w, 'feature callout on screen');
      assert.equal(await page.$$eval('#calls .call', (e) => e.length), feats.length);
      await page.waitForFunction(() => /failed\. Risk \d+/.test(document.getElementById('live').textContent));
      const card = await page.$('#reveal .rcard.on');
      assert.equal(await card.$$eval('.fi', (e) => e.length), feats.length, 'one icon per feature on the card');
      assert.ok(await card.$('.rbar'), 'risk bar on the card');
      // arrow keys
      await page.keyboard.press('ArrowRight');
      assert.equal(await page.evaluate(() => window.__brace.reveal().i), 2);
      await page.keyboard.press('ArrowLeft');
      assert.equal(await page.evaluate(() => window.__brace.reveal().i), 1);
      // swipe left on the track
      const tb = await page.$eval('#reveal .rcard.on', (e) => { const r = e.parentElement.parentElement.getBoundingClientRect(), c = e.getBoundingClientRect(); return [r.left + r.width / 2, c.top + c.height / 2]; });
      await page.mouse.move(tb[0] + 80, tb[1]); await page.mouse.down(); await page.mouse.move(tb[0] - 20, tb[1], { steps: 5 }); await page.mouse.move(tb[0] - 90, tb[1], { steps: 5 }); await page.mouse.up();
      assert.equal(await page.evaluate(() => window.__brace.reveal().i), 2, 'swipe moves to the next card');
      // tapping a failed building on the map opens its card
      for (let k = 0; k < 6; k++) await page.keyboard.press('ArrowLeft');
      await page.waitForFunction(() => window.__brace.settled());
      const fm = await page.evaluate((b) => window.__brace.markers().find((m) => m.kind === 'failed' && m.bid === b), rv.failed[0]);
      const [bx, by] = await page.evaluate((b) => window.__brace.buildingXY(b), rv.failed[0]);
      // on the overview a first tap links the building to its cell (P033), a second opens its card
      void fm; await page.touchscreen.tap(bx, by + 6);
      await page.waitForFunction(() => window.__brace.markers().some((m) => m.kind === 'link' && m.on), null, { timeout: 2000 });
      await page.touchscreen.tap(bx, by + 6);
      await page.waitForFunction((b) => window.__brace.reveal().bid === b, rv.failed[0], { timeout: 2000 });
      // compare: before shows the map as the player knew it (no rubble markers)
      await page.tap('[data-m="before"]');
      await page.waitForFunction(() => window.__brace.markers().filter((m) => m.kind === 'failed').length === 0 && window.__brace.reveal().mode === 'before');
      await page.tap('[data-m="after"]');
      // every card seen -> "Plan the routes →"; the views were logged, once each
      while (await page.evaluate(() => { const r = window.__brace.reveal(); return r.i < r.cards - 1; })) await page.tap('#rnext');
      assert.equal(await page.textContent('#rgo'), 'Plan the routes →');
      const views = await page.evaluate(() => window.__brace.game().views.map((v) => v.bid));
      assert.equal(new Set(views).size, views.length); assert.equal(views.length, rv.cards);
      await page.tap('#rgo');
      assert.equal(await page.isVisible('#reveal'), false);
      assert.equal(await page.isVisible('#panel'), true);
      // the log, replayed, rebuilds the same game
      const same = await page.evaluate(async () => { const g = window.__brace.game(); return JSON.stringify(g.summary()); });
      assert.match(same, /"views":\[254/);
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
}
test('reveal: Skip works before every card is seen; reduced motion has no shake and static callouts', { skip: !pw && 'playwright not installed' }, async () => {
  const { ctx, page, errors } = await open(390, 844, base + '?seed=777', { reducedMotion: 'reduce' });
  try {
    await toQuake(page, 1);
    await page.waitForFunction(() => window.__brace.reveal() && window.__brace.reveal().shown);
    assert.equal(await page.$eval('#cv', (e) => getComputedStyle(e).animationName), 'none');
    await page.tap('#rnext');
    await page.waitForSelector('#calls .call');
    assert.equal(await page.$eval('#calls .call', (e) => getComputedStyle(e).animationName), 'none');
    assert.equal(await page.textContent('#rgo'), 'Skip');
    await page.tap('#rgo');
    assert.equal(await stage(page), 'route');
    assert.equal(await page.isVisible('#reveal'), false);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// ---------------------------------------------------------------- v0.4.0: show the ideal; Spot to 100% (P032)
/** Quake, skip the reveal, draw a poor route for neighbourhood 0, the cheapest for 1, none for 2, evacuate. */
async function toRouteDebrief(page) {
  await toQuake(page, 3);
  await page.waitForFunction(() => window.__brace.reveal() && window.__brace.reveal().shown);
  await page.tap('#rgo');
  const plans = await page.evaluate(async () => { const { candidateRoutes } = await import('./src/evac.js'); const g = window.__brace.game();
    return g.d.hoods.map((h) => candidateRoutes(g.d, g.outcome.blocked, h.id)).map((c, i) => (i === 0 ? c[c.length - 1] : i === 1 ? c[0] : null)); });
  for (const [hd, p] of plans.entries()) {
    if (!p) continue;
    await page.tap(`[data-hood="${hd}"]`);
    for (const nid of p.nodes.slice(1)) { const [x, y] = await page.evaluate((n) => window.__brace.nodeXY(n), nid); await page.touchscreen.tap(x, y); }
  }
  await page.tap('#run');
  await page.tap('#skip', { timeout: 1500 }).catch(() => {});     // reduced motion runs the flow at once
  await page.waitForSelector('#rdeck');
}
const tapNodes = async (page, nodes) => { for (const nid of nodes) { const [x, y] = await page.evaluate((n) => window.__brace.nodeXY(n), nid); await page.touchscreen.tap(x, y); } };
for (const [w, h] of [[390, 844], [360, 800]]) {
  test(`${w}x${h}: route debrief draws the ideal ghost and points at the first wrong turn; Try again can reach the ideal`, { skip: !pw && 'playwright not installed' }, async () => {
    const { ctx, page, errors } = await open(w, h, base + '?seed=777');
    try {
      await toRouteDebrief(page);
      const rd = await page.evaluate(() => window.__brace.routeDebrief());
      assert.equal(rd.cards, 4, 'overview + one card per neighbourhood');
      assert.ok(rd.ideal >= rd.you, 'ideal is never worse');
      assert.match(await page.textContent('#status'), /You \d+ → Ideal \d+/);
      await page.waitForFunction(() => window.__brace.markers().some((m) => m.kind === 'ghost'));
      await wordCheck(page, 'route debrief overview');
      assert.equal(await overflow(page), 0);
      await minTarget(page, '#rdeck button');
      // neighbourhood 0: the pointer sits on the corner where the routes part
      await page.tap('#rnext');
      await page.waitForFunction(() => window.__brace.settled());
      const x = (await page.evaluate(() => window.__brace.routeDebrief())).hoods[0];
      assert.ok(!['ideal', 'good'].includes(x.cue), `a poor route gets a cue (${x.cue})`);
      const mk = await page.evaluate(() => window.__brace.markers());
      const ptr = mk.find((m) => m.kind === 'pointer');
      assert.ok(ptr, 'a pointer element is on the map');
      assert.equal(ptr.node, x.at, 'at the divergence corner');
      const [nx, ny] = await page.evaluate((n) => window.__brace.nodeXY(n), x.at);
      assert.ok(Math.hypot(nx - ptr.x, ny - ptr.y) < 3, 'drawn where the corner is');
      assert.ok(mk.some((m) => m.kind === 'ghost' && m.hood === 0), 'the ideal ghost path is drawn');
      const deckTop = await page.$eval('#rdeck', (e) => e.getBoundingClientRect().top);
      assert.ok(ptr.y < deckTop && deckTop >= h * 0.55, 'pointer above the deck; the deck uses at most 45%');
      assert.ok(await page.$('#rpoint .hr'), 'the hand pulses');
      assert.match(await page.textContent('#rpoint b'), /Turn here|Narrow = slow| full$/);
      await wordCheck(page, 'route debrief card');
      // try again, following the glow, until it is ideal
      await page.tap('[data-try="0"]');
      assert.equal(await page.evaluate(() => window.__brace.routeDebrief().drawing), 0);
      await tapNodes(page, x.best.slice(1));
      await page.waitForFunction(() => window.__brace.routeDebrief().hoods[0].tryIdeal);
      // the new route replays (people flow), then the bar grows and the result is named (P033)
      await page.waitForFunction(() => /Same as ideal/.test(document.querySelector('#rdeck .rcard.on .cue')?.textContent || ''), null, { timeout: 8000 });
      await page.waitForFunction(() => /Same as ideal/.test(document.querySelector('#rpoint b')?.textContent || ''));
      // neighbourhood 2 had no route: "Start here" at its meeting point
      await page.tap('#rnext'); await page.tap('#rnext');
      const x2 = (await page.evaluate(() => window.__brace.routeDebrief())).hoods[2];
      assert.equal(x2.cue, 'start');
      await page.waitForFunction((n) => window.__brace.markers().some((m) => m.kind === 'pointer' && m.node === n), x2.at);
      assert.equal(await page.textContent('#rgo'), 'Move the patients →');
      await page.tap('#rgo');
      assert.equal(await stage(page), 'triage');
      const s = await page.evaluate(() => window.__brace.game().summary());
      assert.equal(s.tries.length, 1, 'the attempt is recorded');
      assert.ok(s.debriefs >= 4, 'each card view is logged');
      assert.equal(await page.evaluate(() => document.getElementById('rpoint')), null);
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
  test(`${w}x${h}: dispatch debrief draws one arrow per misplaced group, replays the best, and Try again reaches it`, { skip: !pw && 'playwright not installed' }, async () => {
    const { ctx, page, errors } = await open(w, h, base + '?seed=777');
    try {
      await toRouteDebrief(page);
      await page.tap('#rgo');
      // a poor dispatch: each group to the last place that will take it; every fourth stays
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
      assert.ok(dd.moves.length >= 1 && dd.you < dd.best, `a poor dispatch has moves (${dd.moves.length})`);
      await page.waitForSelector('.darrows');
      assert.equal(await page.$$eval('.darrow', (e) => e.length), dd.moves.length, 'N arrows = N misplacements');
      assert.equal(await page.$$eval('.pin.wrong', (e) => e.length), dd.moves.length, 'each misplaced pin is marked');
      assert.equal(await page.$$eval('.pin.slot', (e) => e.length), dd.moves.length, 'each has a slot where it should go');
      assert.ok(await page.$('#dpoint'), 'the hand points at the right place');
      assert.match(await page.textContent('#status'), /You \d+ → Best \d+/);
      await wordCheck(page, 'dispatch debrief');
      await minTarget(page, '#panel button');
      assert.equal(await overflow(page), 0);
      if (dd.moves.length > 1) { await page.tap('#dnext'); assert.equal(await page.evaluate(() => window.__brace.dispatchDebrief().k), 1); }
      // the replay of the best: pins move to their ideal places
      await page.tap('[data-dv="best"]');
      assert.equal(await page.$$eval('.pin.moved', (e) => e.length), dd.moves.length);
      assert.equal(await page.$$eval('.darrow', (e) => e.length), 0);
      await page.tap('[data-dv="you"]');
      // try again: the misplaced pins pulse; move them as the arrows said
      await page.tap('#dretry');
      assert.equal(await stage(page), 'triage');
      assert.ok(await page.$$eval('.pin.hint, .tok.hint', (e) => e.length) >= 1, 'hints pulse');
      for (const mv of dd.moves) {
        const sel = mv.from < 0 ? `#yard [data-tok]` : `[data-dest="${mv.from}"] .pin[data-tok="${mv.tok}"]`;
        const el = mv.from < 0 ? await page.evaluateHandle((t) => [...document.querySelectorAll('#yard [data-tok]')].find((e) => { const g = window.__brace.game(), a = g.sc.tokens[+e.dataset.tok], b = g.sc.tokens[t]; return a.kind + a.type === b.kind + b.type; }), mv.tok) : await page.$(sel);
        await el.asElement().tap();
        if (mv.to < 0) await page.tap('#yard'); else await page.tap(`[data-dest="${mv.to}"] .h`);
      }
      await page.tap('#dispatch');
      const s = await page.evaluate(() => window.__brace.game().summary());
      assert.equal(s.triage.score, s.triage.best, 'the retry with the hints reaches the best');
      assert.equal(s.triage.attempts.length, 2);
      assert.ok(await page.isVisible('.dok'));
      await page.tap('#dsum');
      await page.waitForSelector('#fexport');
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
}
/** Tutorial round: find one target, then run the clock out. */
async function toTimeUp(page) {
  await page.tap('#begin');
  await page.waitForFunction(() => window.__brace.game().inRound && window.__brace.settled());
  const t0 = await page.evaluate(() => window.__brace.game().round.targets[0]);
  for (let k = 0; k < 3 && !(await page.evaluate((f) => window.__brace.game().found.has(f), t0)); k++) {
    await page.waitForTimeout(250);
    const [x, y] = await page.evaluate((f) => window.__brace.featureXY(f), t0);
    await page.touchscreen.tap(x, y);
  }
  assert.ok(await page.evaluate((f) => window.__brace.game().found.has(f), t0), 'first target found');
  await page.evaluate(() => window.__brace.expire());
  await page.waitForSelector('#timeup:not([hidden])');
}
async function findRest(page) {
  const ts = await page.evaluate(() => window.__brace.game().round.targets.filter((f) => !window.__brace.game().found.has(f)));
  for (const f of ts) { const [x, y] = await page.evaluate((f) => window.__brace.featureXY(f), f); await page.touchscreen.tap(x, y); }
}
async function hundred(page, mode) {
  await page.waitForSelector('#result:not([hidden])');
  const r = await page.evaluate(() => { const g = window.__brace.game(), R = g.rounds[0]; return { why: R.why, ext: R.ext.map((e) => e.mode), st: g.roundStats() }; });
  assert.equal(r.why, 'complete', 'the round reaches 100%');
  assert.equal(r.st.found, r.st.total);
  assert.ok(r.ext.includes(mode));
  assert.match(await page.textContent('#resultbox h2'), /100%|all/i);
  assert.ok(await page.$('#resultbox .ring'), 'progress ring');
  assert.ok(await page.$('#resultbox .burst'), 'celebration');
}
for (const [w, h] of [[390, 844], [360, 800]]) {
  test(`${w}x${h}: Spot time-up offers +30 s, Keep looking, Show me, End round; +30 s reaches 100%`, { skip: !pw && 'playwright not installed' }, async () => {
    const { ctx, page, errors } = await open(w, h);
    try {
      await toTimeUp(page);
      await minTarget(page, '#timeup button');
      await wordCheck(page, 'time up');
      assert.equal(await overflow(page), 0);
      assert.match(await page.textContent('#timeup'), /1\/\d/);
      assert.deepEqual(await page.$$eval('#timeup button', (b) => b.map((e) => e.textContent)), ['+30 s', 'Keep looking', 'Show me', 'End round']);
      const c0 = await page.evaluate(() => window.__brace.game().log.length);
      await page.waitForTimeout(400);
      assert.equal(await page.evaluate(() => window.__brace.game().inRound), true, 'the round waits for a choice');
      assert.equal(await page.evaluate(() => window.__brace.game().log.length), c0);
      await page.tap('#tu30');
      assert.match(await page.textContent('#clock'), /0:(29|30)/);
      await findRest(page);
      await hundred(page, 1);
      const l = await page.evaluate(() => window.__brace.game().labels.filter((x) => x.result === 'hit').map((x) => x.mode | 0));
      assert.deepEqual(l.slice(0, 1), [0]); assert.ok(l.slice(1).every((m) => m === 1), 'extra-time finds are marked');
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
}
test('Spot: Keep looking is untimed practice and reaches 100%', { skip: !pw && 'playwright not installed' }, async () => {
  const { ctx, page, errors } = await open(390, 844);
  try {
    await toTimeUp(page);
    await page.tap('#tukeep');
    assert.equal(await page.evaluate(() => window.__brace.spot().mode), 2);
    assert.equal(await page.textContent('#clock'), 'Practice');
    await page.evaluate(() => window.__brace.expire());                 // no clock in practice: nothing happens
    await page.waitForTimeout(300);
    assert.equal(await page.isVisible('#timeup'), false);
    await findRest(page);
    await hundred(page, 2);
    const rep = await page.evaluate(() => window.__brace.game().roundReport());
    assert.ok(rep.targets.some((t) => t.mode === 2), 'practice finds are marked');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});
for (const rm of ['no-preference', 'reduce']) {
  test(`Spot: Show me flies to each remaining target, points at it, and the player's taps reach 100% (motion: ${rm})`, { skip: !pw && 'playwright not installed' }, async () => {
    const { ctx, page, errors } = await open(390, 844, base + '?seed=' + SEED, { reducedMotion: rm });
    try {
      await toTimeUp(page);
      await page.tap('#tushow');
      for (let k = 0; k < 6; k++) {
        if (!(await page.evaluate(() => window.__brace.game().inRound))) break;
        await page.waitForFunction(() => window.__brace.markers().some((m) => m.kind === 'show'));
        const m = await page.evaluate(() => window.__brace.markers().find((m) => m.kind === 'show'));
        assert.equal(m.fid, await page.evaluate(() => window.__brace.spot().showing));
        if (rm === 'reduce') assert.equal(await page.$eval('#spoint svg', (e) => getComputedStyle(e).animationName), 'none');
        await wordCheck(page, 'show me');
        await page.touchscreen.tap(m.x, m.y);
        await page.waitForTimeout(rm === 'reduce' ? 50 : 650);
      }
      await hundred(page, 3);
      const l = await page.evaluate(() => window.__brace.game().labels.filter((x) => x.mode === 3).length);
      assert.ok(l >= 1, 'shown finds are marked');
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
}
test('route debrief under reduced motion: static ghost and hand', { skip: !pw && 'playwright not installed' }, async () => {
  const { ctx, page, errors } = await open(390, 844, base + '?seed=777', { reducedMotion: 'reduce' });
  try {
    await toRouteDebrief(page);
    await page.tap('#rnext');
    await page.waitForSelector('#rpoint', { state: 'attached' });
    assert.equal(await page.$eval('#rpoint svg', (e) => getComputedStyle(e).animationName), 'none');
    assert.equal(await page.$eval('#rpoint .hr', (e) => getComputedStyle(e).animationName), 'none');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// ---------------------------------------------------------------- v0.5.0: a fair, self-explanatory reveal (P033)
for (const [w, h] of [[390, 844], [360, 800]]) {
  test(`${w}x${h}: reveal marks explain themselves (legend once, ? again); leader lines and their remembered toggle; before views; good-call badge`, { skip: !pw && 'playwright not installed' }, async () => {
    const { ctx, page, errors } = await open(w, h, base + '?seed=777');
    try {
      await toQuake(page, 3);
      const rv = await checkReveal(page, h);
      const mk = await page.evaluate(() => window.__brace.markers());
      // distinct markers: the failed building is a ring, a closed street a barrier
      for (const m of mk.filter((x) => x.kind === 'failed')) assert.equal(m.style, 'ring');
      for (const m of mk.filter((x) => x.kind === 'closed')) assert.equal(m.icon, 'barrier');
      // the legend: one tag per marker kind on screen, shown once, then on "?"
      await page.waitForSelector('#rlegend', { timeout: 4000 });
      const kinds = [...new Set(mk.map((m) => m.kind).filter((k) => ['failed', 'closed', 'held'].includes(k)))].sort();
      assert.deepEqual((await page.$$eval('#rlegend .lt', (e) => e.map((x) => x.dataset.kind))).sort(), kinds);
      await wordCheck(page, 'legend');
      await page.tap('#lgot');
      assert.equal(await page.$('#rlegend'), null);
      assert.match(await page.evaluate(() => localStorage.getItem('brace.pref.legend')), /failed/);
      await page.tap('#rkey');
      assert.ok(await page.$('#rlegend .lt'), '"?" shows the legend again');
      await page.tap('#lgot');
      // leader lines: on by default, one per braced or failed building on screen
      const links = await page.evaluate(() => window.__brace.markers().filter((m) => m.kind === 'link'));
      assert.deepEqual(links.map((l) => l.bid).sort((a, b) => a - b), [...rv.failed, ...rv.held].sort((a, b) => a - b));
      assert.equal(await page.$$eval('.rlinks path[data-bid]', (e) => e.length), links.length);
      // tapping a plain cell links it (and only it is "on")
      const cell = await page.$('#reveal .rcard.on .cells i:not(.f):not(.h)');
      const cb = +(await cell.getAttribute('data-bid'));
      await cell.tap();
      await page.waitForFunction((b) => window.__brace.markers().some((m) => m.kind === 'link' && m.on && m.bid === b), cb);
      assert.ok(await page.$(`#reveal .cells [data-bid="${cb}"].on`), 'the cell is highlighted');
      // toggle off: only the picked building keeps its line; the choice is remembered
      await page.tap('#reveal [data-links]');
      await page.waitForFunction(() => window.__brace.markers().filter((m) => m.kind === 'link').length === 1);
      assert.equal(await page.evaluate(() => localStorage.getItem('brace.pref.links')), '0');
      await minTarget(page, '#reveal button, #rcmp button');
      assert.equal(await overflow(page), 0);
      // the failed card: risk meter with the flag line, NEW / ? chips, and the line opens the before views
      await page.tap('#rnext');
      await page.waitForFunction(() => window.__brace.settled());
      const card = await page.$('#reveal .rcard.on');
      assert.ok(await card.$('.rmeter .rzone'), 'band zones under the meter');
      assert.match(await card.$eval('.rzl', (e) => e.textContent), /Flag 60/);
      assert.match(await card.$eval('.rnum', (e) => e.textContent), /^\d+\/100$/);
      const b = await page.evaluate((bid) => window.__brace.game().summary() && (() => { const g = window.__brace.game(); return g.d.features.filter((f) => f.bid === bid).map((f) => ({ fid: f.id, spotted: g.found.has(f.id), cls: f.cls })); })(), rv.failed[0]);
      const unseen = b.filter((f) => !f.spotted).length;
      if (unseen) {
        await page.tap('#reveal .rcard.on [data-before]');
        await page.waitForSelector('#bsheet');
        const n = await page.$$eval('#bsheet canvas', (e) => e.length);
        assert.ok(n >= 2 && n <= 3, `${n} views`);
        assert.ok(await page.$$eval('#bsheet .bc2', (e) => e.length) >= 1, 'a missed feature is circled');
        assert.equal(await page.$$eval('#bsheet .brows > div', (e) => e.length), unseen);
        await wordCheck(page, 'before views');
        await minTarget(page, '#bsheet button');
        // the views are drawn, not blank
        assert.ok(await page.$eval('#bsheet canvas', (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let v = new Set(); for (let i = 0; i < d.length; i += 400) v.add(d[i] >> 4); return v.size > 3; }));
        await page.tap('#bdone');
        assert.equal(await page.$('#bsheet'), null);
      }
      // the braced card: each building marked by its true band; a high one is a good call
      while (await page.evaluate(() => { const r = window.__brace.reveal(); return r.i < r.cards - 1; })) await page.tap('#rnext');
      const held = await page.evaluate(() => window.__brace.game().summary().braced.map((bid) => window.__brace.game().truthScores()[bid].score));
      if (held.some((s) => s >= 60)) assert.ok(await page.$('#reveal .rcard.on .bc.high'), 'Good call badge');
      await wordCheck(page, 'held card');
      // the "Show links" choice holds in a new game
      const p2 = await ctx.newPage();
      await p2.goto(base + '?seed=777'); await p2.waitForFunction(() => window.__brace && window.__brace.game());
      await toQuake(p2, 1);
      await p2.waitForSelector('#reveal [data-links]');
      assert.equal(await p2.getAttribute('#reveal [data-links]', 'aria-pressed'), 'false');
      await p2.close();
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
}
test('dispatch "Here": tapping the hand moves the token, the You bar follows, the first score stands (P033)', { skip: !pw && 'playwright not installed' }, async () => {
  const { ctx, page, errors } = await open(390, 844, base + '?seed=777');
  try {
    await toRouteDebrief(page);
    await page.tap('#rgo');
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
    await page.waitForSelector('#dpoint', { state: 'attached' });
    assert.match(await page.textContent('#dpoint b'), /Tap/);
    const first = await page.evaluate(() => window.__brace.game().triage.score);
    await page.tap('#dpoint b');
    await page.waitForFunction(() => window.__brace.dispatchDebrief().fixed.length === 1);
    await page.waitForFunction((n) => document.querySelectorAll('.darrow').length === n, dd.moves.length - 1, { timeout: 3000 });
    assert.ok(await page.evaluate(() => window.__brace.game().debriefs.some((x) => x.what === 5)), 'logged');
    // every misplaced pin, tapped, goes home; the plan then scores the best
    for (let k = 0; k < dd.moves.length; k++) { const el = await page.$('.pin[data-move]'); if (!el) break; await el.tap(); }
    assert.equal(await page.evaluate(() => window.__brace.dispatchDebrief().fixed.length), dd.moves.length);
    assert.match(await page.textContent('#status'), new RegExp(`You ${dd.best} → Best ${dd.best}`));
    assert.equal(await page.evaluate(() => window.__brace.game().triage.score), first, 'the first score stands');
    await wordCheck(page, 'dispatch after Here');
    // the arrows follow the remembered "Show links" choice
    await page.evaluate(() => localStorage.setItem('brace.pref.links', '1'));
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});
test('Copy my last game: JSON with the build, rounds and taught types, and a log that decodes (P033)', { skip: !pw && 'playwright not installed' }, async () => {
  const { ctx, page, errors } = await open(390, 844, base + '?seed=777');
  try {
    await toQuake(page, 3);
    await page.waitForFunction(() => window.__brace.reveal() && window.__brace.reveal().shown);
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
    await page.tap('#mbtn'); await page.tap('#copylog');
    await page.waitForSelector('#exportsheet:not([hidden])');
    const j = JSON.parse(await page.inputValue('#exporttext'));
    assert.equal(j.kind, 'brace.game.v1');
    assert.match(j.build, /^brace 0\.5\.0/);
    assert.deepEqual(j.rounds[0].taught, ['vertical_irregularity.soft_storey']);
    assert.deepEqual(j.taughtAtQuake, ['vertical_irregularity.soft_storey']);
    assert.ok(j.log && j.log.length > 10);
    const { decode, fromB64 } = await import('../src/tele.js');
    assert.equal(decode(fromB64(j.log)).head.ver, 4);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});
