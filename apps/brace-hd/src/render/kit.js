// Load a kit .glb (built by tools/assets) and turn each named part into one
// merged BufferGeometry with per-vertex colour (from its glTF materials) and an
// `aEmit` attribute for the parts of it that glow at dusk (window light,
// lamps). One geometry per part means one instanced draw per part type.
import { BufferAttribute, Color } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const GLOW = ['ffe7a8', 'ffd88a', 'ffcf6b', 'fff4d6'];

/** @param {ArrayBuffer} buf @returns {Promise<Map<string, {geo:import('three').BufferGeometry, extras:any}>>} */
export async function loadKit(buf) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gltf = await new Promise((res, rej) => loader.parse(buf, '', res, rej));
  const out = new Map();
  gltf.scene.updateMatrixWorld(true);
  for (const node of gltf.scene.children) {
    const geos = [];
    node.traverse((m) => {
      if (!m.isMesh) return;
      const src = m.geometry;
      const n = src.attributes.position.count;
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), emit = new Float32Array(n);
      const P = src.attributes.position, N = src.attributes.normal;
      const c = /** @type {any} */ (m.material).color || new Color(1, 1, 1);
      const hex = c.getHexString();
      // material colours are linear in glTF; the glow test uses the sRGB hex
      const srgb = c.clone().convertLinearToSRGB().getHexString();
      const g = GLOW.some((h) => near(h, srgb)) ? 1 : 0;
      for (let i = 0; i < n; i++) {
        pos[i * 3] = P.getX(i); pos[i * 3 + 1] = P.getY(i); pos[i * 3 + 2] = P.getZ(i);
        if (N) { nor[i * 3] = N.getX(i); nor[i * 3 + 1] = N.getY(i); nor[i * 3 + 2] = N.getZ(i); }
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; emit[i] = g;
      }
      void hex;
      const geo = new (src.constructor)();
      geo.setAttribute('position', new BufferAttribute(pos, 3));
      geo.setAttribute('normal', new BufferAttribute(nor, 3));
      geo.setAttribute('color', new BufferAttribute(col, 3));
      geo.setAttribute('aEmit', new BufferAttribute(emit, 1));
      if (src.index) geo.setIndex(Array.from(src.index.array));
      geo.applyMatrix4(m.matrixWorld);
      geos.push(geo);
    });
    if (!geos.length) continue;
    const geo = mergeGeometries(geos.map((g) => (g.index ? g : g)), false);
    geo.computeBoundingBox(); geo.computeBoundingSphere();
    out.set(node.userData.role || node.name, { geo, extras: node.userData, name: node.name });
  }
  return out;
}
function near(a, b) {
  const pa = parseInt(a, 16), pb = parseInt(b, 16);
  return Math.abs((pa >> 16) - (pb >> 16)) + Math.abs(((pa >> 8) & 255) - ((pb >> 8) & 255)) + Math.abs((pa & 255) - (pb & 255)) < 12;
}
