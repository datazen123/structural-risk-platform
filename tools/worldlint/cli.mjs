#!/usr/bin/env node
// World-coherence lint over generated districts (R-P029-7, ADR-011).
//   node tools/worldlint/cli.mjs                 # 24 seeds x 2 skins x {before, quake, flood, after the change}
//   node tools/worldlint/cli.mjs --seeds 12345   # one seed
//   node tools/worldlint/cli.mjs --scene f.json  # also check a scene exported by the app (window.__braceHD.scene())
//   node tools/worldlint/cli.mjs --json out.json # write the full report
// Exit code 1 on any error. Safe auto-fixes (snap to ground) are applied first and counted.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { generate } from '../../apps/brace/src/district.js';
import { changeEvent, hazardOutcome } from '../../apps/brace/src/risk.js';
import { compose } from '../../apps/brace-hd/src/world/compose.js';
import { lint, autofix, RULES } from './rules.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const kit = JSON.parse(readFileSync(ROOT + 'apps/brace-hd/assets/kit.json', 'utf8'));
const assetsMd = readFileSync(ROOT + 'apps/brace-hd/ASSETS.md', 'utf8');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const seeds = arg('--seeds') ? arg('--seeds').split(',').map(Number) : [12345, ...Array.from({ length: 23 }, (_, k) => (k * 2654435761 + 7) >>> 0)];

const report = { rules: RULES, runs: [], errors: 0, warnings: 0, fixes: 0 };
const byRule = {};
for (const seed of seeds) for (const skin of ['city', 'grove']) {
  const d = generate(seed);
  const ch = changeEvent(d);
  const cases = [['before', null, null], ['changed', null, ch]];
  for (const hz of ['quake', 'flood']) {
    // brace nothing (worst case) and the three highest-scoring buildings
    cases.push([hz, hazardOutcome(d, new Set(), hz), null]);
  }
  for (const [name, outcome, change] of cases) {
    const dd = change ? { ...d, features: [...d.features, change] } : d;
    const m = compose(dd, { skin, kit, outcome, change });
    const fixes = autofix(m);
    const r = lint(m, { kit, district: dd, outcome, assetsMd });
    report.fixes += fixes.length; report.errors += r.errors.length; report.warnings += r.warnings.length;
    for (const f of [...r.errors, ...r.warnings]) byRule[f.rule] = (byRule[f.rule] || 0) + 1;
    report.runs.push({ seed, skin, case: name, items: m.items.length, ...r.stats, fixes: fixes.length, errors: r.errors, warnings: r.warnings });
  }
}
const sceneFile = arg('--scene');
if (sceneFile) {
  const s = JSON.parse(readFileSync(sceneFile, 'utf8'));
  const d = generate(s.seed);
  const m = s.manifest || compose(d, { skin: s.skin, kit });
  const r = lint(m, { kit, district: d, scene: s.scene, assetsMd });
  report.errors += r.errors.length;
  for (const f of r.errors) byRule[f.rule] = (byRule[f.rule] || 0) + 1;
  report.runs.push({ seed: s.seed, skin: s.skin, case: 'rendered-scene', draws: s.scene.draws, tris: s.scene.tris, errors: r.errors, warnings: r.warnings });
}
const runs = report.runs.length;
const maxDraw = Math.max(...report.runs.map((r) => r.drawCalls || r.draws || 0)), maxTris = Math.max(...report.runs.map((r) => r.tris || 0));
console.log(`worldlint: ${runs} scenes (${seeds.length} seeds x 2 skins x 4 cases${sceneFile ? ' + rendered scene' : ''}), ${RULES.length} rules`);
console.log(`  errors ${report.errors}, warnings ${report.warnings}, auto-fixes ${report.fixes}; worst case ${maxDraw} draw calls, ${maxTris} triangles`);
for (const [k, v] of Object.entries(byRule).sort()) console.log(`  ${k}: ${v}`);
const firstBad = report.runs.find((r) => r.errors.length);
if (firstBad) {
  console.log(`  first failing scene: seed ${firstBad.seed} ${firstBad.skin} ${firstBad.case}`);
  for (const e of firstBad.errors.slice(0, 12)) console.log(`    [${e.rule}] ${e.msg}`);
}
if (arg('--json')) writeFileSync(arg('--json'), JSON.stringify(report, null, 1));
process.exit(report.errors ? 1 : 0);
