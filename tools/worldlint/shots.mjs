#!/usr/bin/env node
// Screenshot pass of the world-coherence loop (R-P029-7): render fixed camera
// poses per stage in both skins at 390x844, deviceScaleFactor 1, for review
// against the 8-item rubric (docs/qa/world-coherence.md), and diff each shot
// against the last-known-good baseline (Sea of Thieves style).
//   node tools/worldlint/shots.mjs [outDir] [--update-baseline]
// Needs dist-brace-hd/ (cd apps/brace-hd && npm run build) and playwright.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const DIST = join(ROOT, 'dist-brace-hd/');
const BASE = join(ROOT, 'apps/brace-hd/test/baseline/');
const out = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : join(ROOT, '.shots');
const update = process.argv.includes('--update-baseline');
const require = createRequire(join(ROOT, 'apps/brace-hd/package.json'));
let pw;
try { pw = require('playwright'); } catch { pw = require(join(execSync('npm root -g').toString().trim(), 'playwright')); }
const sharp = require('sharp');
const T = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const SEED = 12345;

/** name, autoplay target, camera pose (null = the game's own camera), extra wait */
const SHOTS = [
  ['1-spot', 'spot', null],
  ['1-spot-close', 'spot', { tx: 150, ty: 150, dist: 130, pitch: 0.62, yaw: 0.9 }],
  ['2-score', 'score', null],
  ['3-route', 'route', null],
  ['3-evac', 'evac', null],
  ['3-rubble-close', 'route', 'rubble'],
  ['4-triage', 'triage', null],
  ['4-done', 'done', null]
];

const srv = createServer(async (q, r) => {
  let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
  try { r.writeHead(200, { 'content-type': T[extname(p)] || 'application/octet-stream' }).end(await readFile(normalize(join(DIST, p)))); } catch { r.writeHead(404).end(); }
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
await mkdir(out, { recursive: true }); await mkdir(BASE, { recursive: true });
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const report = [];
for (const skin of ['city', 'grove']) {
  for (const [name, until, pose] of SHOTS) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`http://127.0.0.1:${srv.address().port}/?seed=${SEED}&skin=${skin}&q=high`);
    await page.waitForFunction(() => window.__braceHD && window.__braceHD.ready(), null, { timeout: 90000 });
    await page.click('#begin');
    if (until !== 'spot') await page.evaluate((u) => window.__braceHD.autoplay(u), until);
    if (pose === 'rubble') {
      await page.evaluate(() => {
        const g = window.__brace.game(), b = g.d.buildings[[...g.outcome.collapsed][0] ?? 0];
        window.__braceHD.pose({ tx: (b.x0 + b.x1) / 2, ty: (b.y0 + b.y1) / 2, dist: 120, pitch: 0.7, yaw: 0.6 });
      });
    } else if (pose) await page.evaluate((p) => window.__braceHD.pose(p), pose);
    await page.waitForTimeout(1200);
    await page.evaluate(() => window.__braceHD.settle());
    const file = join(out, `${skin}-${name}.png`);
    await page.screenshot({ path: file });
    // low-res copy for the baseline diff
    const small = await sharp(file).resize(130, 281).removeAlpha().raw().toBuffer();
    const bfile = join(BASE, `${skin}-${name}.png`);
    let diff = null;
    if (existsSync(bfile)) {
      const b = await sharp(bfile).resize(130, 281).removeAlpha().raw().toBuffer();
      let s = 0; for (let i = 0; i < b.length; i++) s += Math.abs(b[i] - small[i]);
      diff = +(s / b.length / 255 * 100).toFixed(2);           // mean abs difference, % of full scale
    }
    if (update || !existsSync(bfile)) await sharp(file).resize(130, 281).png({ compressionLevel: 9, palette: true, colours: 64 }).toFile(bfile);
    report.push({ shot: `${skin}-${name}`, diffPct: diff, errors });
    console.log(`${skin}-${name}: ${diff == null ? 'new baseline' : 'diff ' + diff + '%'}${errors.length ? ' ERRORS ' + errors.join(' | ') : ''}`);
    await ctx.close();
  }
}
await writeFile(join(out, 'shots.json'), JSON.stringify(report, null, 1));
await browser.close(); srv.close();
const bad = report.filter((r) => r.errors.length || (r.diffPct != null && r.diffPct > 6 && !update));
if (bad.length) { console.log(`${bad.length} shots changed by more than 6% or had errors: review them, then --update-baseline`); process.exitCode = 1; }
