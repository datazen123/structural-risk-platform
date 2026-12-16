// Compress the raw kit .glb files written by build_kit.py:
// dedup -> prune -> weld -> quantize -> meshopt (EXT_meshopt_compression).
// Node names and extras (the FEMA/GEM tags) survive every step.
//   node tools/assets/compress.mjs        (run from anywhere)
import { createRequire } from 'node:module';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const APP = join(ROOT, 'apps/brace-hd');
const req = createRequire(join(APP, 'package.json'));
const { NodeIO } = await import(req.resolve('@gltf-transform/core'));
const { ALL_EXTENSIONS } = await import(req.resolve('@gltf-transform/extensions'));
const { dedup, prune, weld, quantize, meshopt } = await import(req.resolve('@gltf-transform/functions'));
const { MeshoptEncoder, MeshoptDecoder } = await import(req.resolve('meshoptimizer'));

await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const RAW = join(APP, 'assets/raw');
for (const f of readdirSync(RAW).filter((f) => f.endsWith('.glb')).sort()) {
  const doc = await io.read(join(RAW, f));
  await doc.transform(dedup(), prune({ keepLeaves: true, keepExtras: true }), weld(),
    quantize({ quantizePosition: 14, quantizeNormal: 10 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const out = join(APP, 'assets', f);
  await io.write(out, doc);
  console.log(`${f}: ${statSync(join(RAW, f)).size} -> ${statSync(out).size} bytes`);
}
