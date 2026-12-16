// Browser tests for the 3D client, in real headless Chromium at phone sizes.
//   node --test apps/game3d/test/browser.test.mjs
// Needs the `playwright` package and a Chromium it can launch. It is resolved
// from the project, then from the global npm root; if neither has it the suite
// is skipped with a message rather than failing for an environment reason.
// What this cannot tell you: anything about real iOS Safari or Android WebView.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let pw = null;
try { pw = require('playwright'); } catch {
  try { pw = require(join(execSync('npm root -g').toString().trim(), 'playwright')); } catch {}
}

// Serve apps/ so ../game/src/ resolves exactly as it does in the deployed dist/.
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.txt': 'text/plain' };
let server, base, browser;

before(async () => {
  if (!pw) return;
  server = createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = normalize(join(ROOT, p));
    if (!f.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    try {
      const body = await readFile(f);
      res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/game3d/`;
  browser = await pw.chromium.launch();
});
after(async () => { await browser?.close(); server?.close(); });

async function open(width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2,
    isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base, { waitUntil: 'load' });
  return { ctx, page, errors };
}

const overflow = (page) => page.evaluate(() =>
  document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const [w, h] of [[390, 844], [360, 800]]) {
  test(`${w}x${h}: loads clean, starts, sticks fly the drone, pause holds the sim`, { skip: !pw && 'playwright not installed' }, async () => {
    const { ctx, page, errors } = await open(w, h);
    try {
      // static accessibility and copy checks
      const vp = await page.getAttribute('meta[name=viewport]', 'content');
      assert.doesNotMatch(vp, /user-scalable|maximum-scale/);
      assert.equal(await page.getAttribute('#cv', 'role'), 'img');
      assert.ok((await page.getAttribute('#cv', 'aria-label')).length > 10);
      assert.equal(await page.title(), 'Rubble Run 3D');
      assert.doesNotMatch(await page.content(), /Front Rose/);
      assert.equal(await overflow(page), 0, 'horizontal overflow on intro');

      await page.tap('#begin');
      assert.equal(await page.isHidden('#intro'), true);
      await page.waitForFunction(() => window.__sim().tick > 10);
      assert.equal(await overflow(page), 0, 'horizontal overflow in play');
      await page.waitForFunction(() => /Run started/.test(document.getElementById('live').textContent));

      // synthetic touch: right stick, pushed up = forward
      const cdp = await ctx.newCDPSession(page);
      const p0 = await page.evaluate(() => ({ ...window.__sim().p }));
      const x = Math.round(w * 0.7), y = Math.round(h * 0.75);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
      for (let i = 1; i <= 6; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 10, id: 1 }] });
        await page.waitForTimeout(30);
      }
      await page.waitForTimeout(500);
      const held = await page.evaluate(() => window.__input.read());
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      const p1 = await page.evaluate(() => ({ ...window.__sim().p }));
      assert.ok(held.thrust > 0.5, `right stick up should be forward thrust, got ${held.thrust}`);
      assert.ok(Math.hypot(p1.x - p0.x, p1.y - p0.y) > 0.3, 'drone did not move under touch');

      // pause: keyboard P stops ticks and battery; resume restarts them
      await page.keyboard.press('p');
      assert.equal(await page.evaluate(() => window.__paused()), true);
      assert.equal(await page.isVisible('#paused'), true);
      const a = await page.evaluate(() => [window.__sim().tick, window.__sim().battery]);
      await page.waitForTimeout(400);
      const b = await page.evaluate(() => [window.__sim().tick, window.__sim().battery]);
      assert.deepEqual(b, a, 'sim advanced while paused');
      await page.tap('#resume');
      assert.equal(await page.evaluate(() => window.__paused()), false);
      await page.waitForFunction((t) => window.__sim().tick > t + 5, a[0]);
      // the on-screen pause button works too
      await page.tap('#pbtn');
      assert.equal(await page.evaluate(() => window.__paused()), true);

      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
}

test('service worker registers, caches the shared sim, and the game loads offline', { skip: !pw && 'playwright not installed' }, async () => {
  const { ctx, page, errors } = await open(390, 844);
  try {
    const url = await page.evaluate(async () => {
      const r = await Promise.race([navigator.serviceWorker.ready,
        new Promise((_, no) => setTimeout(() => no(new Error('sw not ready in 10s')), 10000))]);
      return r.active.scriptURL;
    });
    assert.match(url, /\/game3d\/sw\.js$/);
    const keys = await page.evaluate(async () => {
      const names = await caches.keys();
      const c = await caches.open(names.find((n) => n.startsWith('rubble-run-3d-')));
      return (await c.keys()).map((r) => new URL(r.url).pathname);
    });
    for (const f of ['/game/src/sim.js', '/game/src/tele.js', '/game3d/src/main3d.js', '/game3d/icons/icon-512.png'])
      assert.ok(keys.includes(f), `${f} not cached`);
    await ctx.setOffline(true);
    await page.reload({ waitUntil: 'load' });
    await page.tap('#begin');
    await page.waitForFunction(() => window.__sim().tick > 10);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('manifest icons and social image exist at their declared sizes', { skip: !pw && 'playwright not installed' }, async () => {
  const { ctx, page } = await open(390, 844);
  try {
    const m = await (await page.request.get(base + 'manifest.webmanifest')).json();
    assert.ok(m.icons.length >= 2);
    for (const ic of m.icons) {
      const res = await page.request.get(new URL(ic.src, base).href);
      assert.equal(res.status(), 200, ic.src);
      const buf = await res.body();
      const [wd, ht] = [buf.readUInt32BE(16), buf.readUInt32BE(20)];   // PNG IHDR
      assert.equal(`${wd}x${ht}`, ic.sizes, ic.src);
    }
    const og = await (await page.request.get(base + 'og.png')).body();
    assert.equal(`${og.readUInt32BE(16)}x${og.readUInt32BE(20)}`, '1200x630');
  } finally { await ctx.close(); }
});
