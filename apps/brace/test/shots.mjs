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
async function page(skill, w = 390, h = 844, u = url) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  if (skill) await ctx.addInitScript((s) => localStorage.setItem('brace.skill', s), JSON.stringify(skill));
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(String(e)));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto(u); await p.waitForFunction(() => window.__brace && window.__brace.game());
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

// ---- v0.3.0: the quake reveal and the show-don't-tell panels
await findAll(p4);
if (await p4.$('#toblock')) await p4.tap('#toblock');
else { await p4.tap('#resnext'); if (await p4.evaluate(() => window.__brace.game().stage === 'spot')) { await p4.tap('#mbtn'); await p4.tap('#skipblock'); } }
await p4.tap('#resnext');
await p4.waitForTimeout(600);
await shot(p4, '5-score-change-bar.png');
await p4.tap('#ack'); await p4.waitForTimeout(900);
// select and brace the three highest-scoring buildings, as a careful player would
const pick = await p4.evaluate(() => { const g = window.__brace.game(), sc = g.scores();
  return g.d.buildings.filter((b) => b.use !== 'hospital').sort((a, b) => sc[b.id].score - sc[a.id].score).slice(0, 3).map((b) => b.id); });
for (const bid of pick) {
  await p4.evaluate((b) => window.__brace.focus(b), bid); await p4.waitForTimeout(150);
  const [x, y] = await p4.evaluate((b) => window.__brace.buildingXY(b), bid);
  await p4.touchscreen.tap(x, y); await p4.waitForTimeout(100);
  if (await p4.$('#brace')) await p4.tap('#brace');
}
await p4.waitForTimeout(500);
await shot(p4, '6-score-selected-bar.png');
await p4.tap('#how'); await p4.waitForTimeout(300);
await shot(p4, '7-score-explanation.png');
await p4.tap('#resnext');
await p4.tap('#quake');
await p4.waitForFunction(() => window.__brace.reveal() && window.__brace.reveal().shown && window.__brace.settled());
await p4.waitForTimeout(400);
await shot(p4, '8-reveal-start.png');
const rv = await p4.evaluate(() => window.__brace.reveal());
await p4.tap('#rnext').catch(() => {});
await p4.waitForFunction(() => window.__brace.settled()); await p4.waitForTimeout(500);
await shot(p4, '9-reveal-card-failed.png');
await p4.evaluate((n) => { for (let i = 0; i < n; i++) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })); }, rv.cards);
await p4.waitForFunction(() => window.__brace.settled()); await p4.waitForTimeout(500);
await shot(p4, '10-reveal-card-held.png');
await p4.tap('[data-m="before"]'); await p4.waitForTimeout(300);
await shot(p4, '11-reveal-compare-before.png');
await p4.tap('[data-m="after"]');
await p4.tap('#rgo'); await p4.waitForTimeout(600);
await shot(p4, '12-route-example.png');
// routes by the shortest open path, then triage
const plans = await p4.evaluate(() => {
  const g = window.__brace.game(), d = g.d, bl = g.outcome.blocked;
  const adj = d.nodes.map(() => []); for (const e of d.edges) if (!bl.has(e.id)) { adj[e.a].push(e.b); adj[e.b].push(e.a); }
  return d.hoods.map((h) => { const prev = { [h.node]: -1 }, q = [h.node]; while (q.length) { const u = q.shift();
    if (d.spaces.some((s) => s.entry.includes(u))) { const p = []; for (let x = u; x !== -1; x = prev[x]) p.unshift(x); return p; }
    for (const v of adj[u]) if (!(v in prev)) { prev[v] = u; q.push(v); } } return null; });
});
for (const [hd, pth] of plans.entries()) {
  await p4.tap(`[data-hood="${hd}"]`);
  for (const nid of pth.slice(1)) { const [x, y] = await p4.evaluate((n) => window.__brace.nodeXY(n), nid); await p4.touchscreen.tap(x, y); }
}
await p4.tap('#run'); await p4.tap('#skip'); await p4.waitForSelector('#rdeck'); await p4.waitForTimeout(500);
await shot(p4, '13-route-debrief-overview.png');
await p4.tap('#rgo'); await p4.waitForTimeout(400);
await shot(p4, '14-triage-needs.png');

// ---- 360x800, a district where several buildings fail (seed 4)
const p5 = await page({ v: 1, level: 4, intro: 31, rounds: 9, assist: 0, pace: 1, r: [104, 108, 112, 100, 98], n: [9, 9, 9, 9, 9] }, 360, 800, url.replace(/seed=\d+/, 'seed=4'));
await p5.tap('#begin'); await p5.tap('#mbtn'); await p5.tap('#skipblock'); await p5.tap('#resnext'); await p5.tap('#ack');
const pick5 = await p5.evaluate(() => { const g = window.__brace.game(), sc = g.scores();
  return g.d.buildings.filter((b) => b.use !== 'hospital').sort((a, b) => sc[b.id].score - sc[a.id].score).slice(0, 3).map((b) => b.id); });
for (const bid of pick5) {
  await p5.evaluate((b) => window.__brace.focus(b), bid);
  const [x, y] = await p5.evaluate((b) => window.__brace.buildingXY(b), bid);
  await p5.touchscreen.tap(x, y); if (await p5.$('#brace')) await p5.tap('#brace');
}
await p5.tap('#quake');
await p5.waitForFunction(() => window.__brace.reveal() && window.__brace.reveal().shown && window.__brace.settled()); await p5.waitForTimeout(400);
await shot(p5, '15-360-reveal-start.png');
await p5.tap('#rnext'); await p5.waitForFunction(() => window.__brace.settled()); await p5.waitForTimeout(500);
await shot(p5, '16-360-reveal-failed-1.png');
await p5.tap('#rnext'); await p5.waitForFunction(() => window.__brace.settled()); await p5.waitForTimeout(500);
await shot(p5, '17-360-reveal-failed-2.png');

// ---- v0.4.0 (P032): the route and dispatch debriefs, Spot to 100%
for (const [w, h] of [[390, 844], [360, 800]]) {
  const tag = `v040-${w}`;
  const q = await page(null, w, h, url.replace(/seed=\d+/, 'seed=777'));
  await q.tap('#begin'); await q.tap('#mbtn'); await q.tap('#skipblock'); await q.tap('#resnext'); await q.tap('#ack'); await q.tap('#quake');
  await q.waitForFunction(() => window.__brace.reveal() && window.__brace.reveal().shown);
  await q.tap('#rgo');
  // a poor route for neighbourhood 1, the cheapest for 2, none for 3
  const pl = await q.evaluate(async () => { const { candidateRoutes } = await import('./src/evac.js'); const g = window.__brace.game();
    return g.d.hoods.map((hh) => candidateRoutes(g.d, g.outcome.blocked, hh.id)).map((c, i) => (i === 0 ? c[c.length - 1] : i === 1 ? c[0] : null)); });
  for (const [hd, r] of pl.entries()) {
    if (!r) continue;
    await q.tap(`[data-hood="${hd}"]`);
    for (const nid of r.nodes.slice(1)) { const [x, y] = await q.evaluate((n) => window.__brace.nodeXY(n), nid); await q.touchscreen.tap(x, y); }
  }
  await q.tap('#run'); await q.tap('#skip'); await q.waitForSelector('#rdeck'); await q.waitForTimeout(600);
  await shot(q, `${tag}-1-route-debrief-overview.png`);
  await q.tap('#rnext'); await q.waitForFunction(() => window.__brace.settled()); await q.waitForTimeout(500);
  await shot(q, `${tag}-2-route-debrief-pointer.png`);
  await q.tap('[data-try="0"]');
  const best = await q.evaluate(() => window.__brace.routeDebrief().hoods[0].best);
  for (const nid of best.slice(1)) { const [x, y] = await q.evaluate((n) => window.__brace.nodeXY(n), nid); await q.touchscreen.tap(x, y); }
  await q.waitForTimeout(700);
  await shot(q, `${tag}-3-route-ideal-success.png`);
  await q.tap('#rnext'); await q.tap('#rnext'); await q.waitForFunction(() => window.__brace.settled()); await q.waitForTimeout(500);
  await shot(q, `${tag}-4-route-start-here.png`);
  await q.tap('#rgo');
  const n = await q.evaluate(() => window.__brace.game().sc.tokens.length);
  for (let i = 0; i < n; i++) {
    if (i % 4 === 3) continue;
    const k = await q.evaluate((i) => { const g = window.__brace.game(); for (let k = g.sc.dests.length - 1; k >= 0; k--) if (g.check(i, k).ok) return k; return -1; }, i);
    if (k < 0) continue;
    const chip = await q.evaluateHandle((i) => { const t = window.__brace.game().sc.tokens[i]; return [...document.querySelectorAll('#yard [data-tok]')].find((e) => { const u = window.__brace.game().sc.tokens[+e.dataset.tok]; return u.kind + u.type === t.kind + t.type; }); }, i);
    if (!chip.asElement()) continue;
    await chip.asElement().tap(); await q.tap(`[data-dest="${k}"] .h`);
  }
  await q.tap('#dispatch'); await q.waitForTimeout(800);
  await shot(q, `${tag}-5-dispatch-debrief-arrows.png`);
  await q.tap('[data-dv="best"]'); await q.waitForTimeout(1000);
  await shot(q, `${tag}-6-dispatch-best-replay.png`);
  // Spot: time up, show me, 100%
  const sp = await page(null, w, h);
  await sp.tap('#begin');
  await sp.waitForFunction(() => window.__brace.game().inRound && window.__brace.settled()); await sp.waitForTimeout(1500);
  const t0 = await sp.evaluate(() => window.__brace.game().round.targets[0]);
  const [fx, fy] = await sp.evaluate((f) => window.__brace.featureXY(f), t0);
  await sp.touchscreen.tap(fx, fy);
  await sp.evaluate(() => window.__brace.expire());
  await sp.waitForSelector('#timeup:not([hidden])'); await sp.waitForTimeout(300);
  await shot(sp, `${tag}-7-spot-timeup-options.png`);
  await sp.tap('#tushow');
  await sp.waitForFunction(() => window.__brace.settled() && window.__brace.markers().some((m) => m.kind === 'show')); await sp.waitForTimeout(400);
  await shot(sp, `${tag}-8-spot-show-me-pointer.png`);
  const m = await sp.evaluate(() => window.__brace.markers().find((m) => m.kind === 'show'));
  await sp.touchscreen.tap(m.x, m.y);
  await sp.waitForSelector('#result:not([hidden])'); await sp.waitForTimeout(700);
  await shot(sp, `${tag}-9-spot-100-celebration.png`);
}
await browser.close(); server.close();
console.log(errors.length ? 'console errors: ' + errors.join(' | ') : 'no console errors', '->', OUT);
