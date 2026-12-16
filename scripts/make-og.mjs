// Render the social-preview image (1200x630) from the real game, not a mock-up.
// Loads apps/game3d in headless Chromium, flies a fixed seed forward for a few
// seconds with real key input, hides the HUD, and lays the title and tagline
// over the actual canvas frame.
//   python3 -m http.server 8811 --directory apps &   # then:
//   node scripts/make-og.mjs http://127.0.0.1:8811/game3d/
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { join } from 'node:path';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(join(execSync('npm root -g').toString().trim(), 'playwright')); }

const url = process.argv[2] || 'http://127.0.0.1:8811/game3d/';
const browser = await pw.chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.goto(url, { waitUntil: 'load' });
await page.click('#begin');
await page.keyboard.down('w'); await page.waitForTimeout(1400); await page.keyboard.up('w');
await page.keyboard.down('e'); await page.waitForTimeout(500); await page.keyboard.up('e');
await page.keyboard.press('p');            // freeze the frame
await page.evaluate(() => {
  for (const id of ['hud', 'paused', 'intro', 'over']) document.getElementById(id).style.display = 'none';
  const d = document.createElement('div');
  d.style.cssText = 'position:absolute;left:0;right:0;bottom:0;padding:34px 56px 40px;' +
    'background:linear-gradient(to top,rgba(11,14,19,.96) 55%,rgba(11,14,19,0));' +
    'font:600 64px/1.1 ui-monospace,SFMono-Regular,Menlo,monospace;color:#e8ecf1';
  d.innerHTML = 'Rubble Run 3D<div style="font-size:26px;font-weight:400;color:#a3adba;margin-top:12px">' +
    'Fly a drone through a simulated collapsed building. Find the survivors.</div>' +
    '<div style="font-size:18px;font-weight:400;color:#6f7986;margin-top:10px">' +
    'Research game prototype · real in-game frame · works offline after first load</div>';
  document.getElementById('app').appendChild(d);
});
await page.screenshot({ path: 'apps/game3d/og.png' });
// then: python3 -c "from PIL import Image as I; I.open('apps/game3d/og.png').convert('P', palette=I.ADAPTIVE, colors=128).save('apps/game3d/og.png', optimize=True)"
await browser.close();
console.log('wrote apps/game3d/og.png');
