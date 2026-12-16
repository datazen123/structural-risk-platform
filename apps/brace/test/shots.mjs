// Playtest screenshots for review at phone size (390x844, deviceScaleFactor 1).
//   node apps/brace/test/shots.mjs <outdir>
// Not part of test.sh: it produces images for a human (or agent) to look at.
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(join(execSync('npm root -g').toString().trim(), 'playwright')); }
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const OUT = process.argv[2] || 'brace-shots';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
await mkdir(OUT, { recursive: true });
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = normalize(join(ROOT, p));
  try { res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' }).end(await readFile(f)); } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/brace/?seed=12345`;
const browser = await pw.chromium.launch();
const errors = [];
async function page(skill) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  if (skill) await ctx.addInitScript((s) => localStorage.setItem('brace.skill', s), JSON.stringify(skill));
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(String(e)));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto(url); await p.waitForFunction(() => window.__brace && window.__brace.game());
  return p;
}
const shot = (p, name) => p.screenshot({ path: join(OUT, name) });
async function findAll(p) {
  const ts = await p.evaluate(() => window.__brace.game().round.targets);
  for (const f of ts) {
    const cls = await p.evaluate((f) => window.__brace.game().d.features[f].cls, f);
    if (await p.getAttribute('#tool' + cls, 'aria-pressed') !== 'true') await p.tap('#tool' + cls);
    const [x, y] = await p.evaluate((f) => window.__brace.featureXY(f), f);
    await p.touchscreen.tap(x, y); await p.waitForTimeout(250);
  }
  await p.waitForSelector('#result:not([hidden])'); await p.waitForTimeout(700);
}
const p1 = await page(null);
await p1.tap('#begin');
await p1.waitForSelector('#flash i', { state: 'visible' }); await p1.waitForTimeout(250);
await shot(p1, '1-tutorial-start-hint.png');
await findAll(p1);
await shot(p1, '2-tutorial-success.png');
await p1.tap('#resnext');
await p1.waitForSelector('#flash i', { state: 'visible' }); await p1.waitForTimeout(250);
await shot(p1, '3-round2-new-type.png');
const p4 = await page({ v: 1, level: 4, intro: 31, rounds: 9, assist: 0, pace: 1, r: [104, 108, 112, 100, 98], n: [9, 9, 9, 9, 9] });
await p4.tap('#begin');
await p4.waitForFunction(() => window.__brace.game().inRound && window.__brace.settled());
await p4.waitForTimeout(400);
await shot(p4, '4-level4-round.png');
await browser.close(); server.close();
console.log(errors.length ? 'console errors: ' + errors.join(' | ') : 'no console errors', '->', OUT);
