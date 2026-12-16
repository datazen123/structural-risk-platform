// Write apps/brace-hd/ASSETS.md (provenance and licence of every kit part) from
// assets/kit.json, so the record cannot drift from the built assets.
//   node tools/assets/write_assets_md.mjs
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const APP = fileURLToPath(new URL('../../apps/brace-hd/', import.meta.url));
const k = JSON.parse(readFileSync(APP + 'assets/kit.json', 'utf8'));
const B = '`';
let s = `# Brace HD assets: provenance and licences

Every 3D asset in this app is **generated in this repository** by
${B}tools/assets/build_kit.py${B} (Blender ${k.blender}, headless ${B}bpy${B}), from primitives
in code. Nothing was downloaded: no CC0 kits (Kenney, Quaternius, Poly Haven), no
AI-generated meshes, no textures, no Google Photorealistic 3D Tiles. Licence for
every part: **CC0-1.0** (public-domain dedication by the project; the generator
code is MIT like the rest of the repository).

Rebuild: ${B}cd apps/brace-hd && npm run assets${B} (bpy -> raw .glb -> gltf-transform
dedup, prune, weld, quantize, meshopt), then ${B}node tools/assets/write_assets_md.mjs${B}.
worldlint rule ${B}licence${B} fails the build if a part used in a scene has no licence
or source in ${B}assets/kit.json${B}, or its kit file has no entry here.

| File | Parts | Triangles | Size (meshopt) |
|---|---|---|---|
`;
for (const v of Object.values(k.skins)) {
  const p = Object.values(v.parts);
  s += `| ${B}assets/${v.file}${B} | ${p.length} | ${p.reduce((a, b) => a + b.tris, 0)} | ${(statSync(APP + 'assets/' + v.file).size / 1024).toFixed(1)} KB |\n`;
}
s += `
Risk-feature parts carry their FEMA P-154 / GEM tag as glTF node extras
(${B}fema_cls${B}, ${B}fema_key${B}, ${B}gem${B}, ${B}p154${B}), so the scene's ground truth is checked
against the model itself (worldlint rule ${B}label_truth${B}).

| Skin | Part | Role | Real-world class | Risk tag | Licence | Source |
|---|---|---|---|---|---|---|
`;
for (const [skin, v] of Object.entries(k.skins))
  for (const p of Object.values(v.parts).sort((a, b) => (a.name < b.name ? -1 : 1)))
    s += `| ${skin} | ${B}${p.name}${B} | ${p.role} | ${p.realWorldClass} | ${p.gem || ''} | ${p.licence} | ${p.source.split(' ')[0]} |\n`;
writeFileSync(APP + 'ASSETS.md', s);
console.log('wrote apps/brace-hd/ASSETS.md');
