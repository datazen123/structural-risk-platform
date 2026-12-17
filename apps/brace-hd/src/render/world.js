// The HD renderer: three.js + pmndrs postprocessing. It reads the scene
// manifest from world/compose.js and the camera from the MVP's cam.js model;
// it writes nothing back into the game. Sim coordinates (x east, y north, z up)
// map to three.js as (x, z, -y), a proper rotation, so a yaw about the sim's z
// is the same yaw about three's y.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Color, Fog, HemisphereLight, DirectionalLight, AmbientLight,
  BufferGeometry, BufferAttribute, Float32BufferAttribute, BoxGeometry, PlaneGeometry, SphereGeometry, IcosahedronGeometry,
  Mesh, InstancedMesh, InstancedBufferAttribute, MeshStandardMaterial, MeshBasicMaterial, MeshDepthMaterial,
  ShaderMaterial, DataTexture, RGBAFormat, FloatType, NearestFilter, Matrix4, Quaternion, Vector3, Object3D,
  PCFShadowMap, BackSide, DoubleSide, HalfFloatType, DynamicDrawUsage, RGBADepthPacking, NoToneMapping, SRGBColorSpace
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  EffectComposer, RenderPass, EffectPass, BloomEffect, TiltShiftEffect, VignetteEffect, ToneMappingEffect,
  ToneMappingMode, HueSaturationEffect, BrightnessContrastEffect
} from 'postprocessing';
import { basis, FOCAL } from '../../../brace/src/cam.js';
import { ROAD_Z } from '../world/compose.js';

const D2R = Math.PI / 180;
export const FOV = 2 * Math.atan(0.5 / FOCAL) / D2R;      // matches cam.js exactly
const toT = (x, y, z) => new Vector3(x, z, -y);

/** Time-of-day looks per stage. sun: [azimuth deg, elevation deg]. */
const LOOKS = {
  city: {
    spot: { sun: [140, 44], sunCol: '#ffe9c6', sunI: 3.3, hemi: ['#b4cff7', '#9c8b72'], hemiI: 0.62, sky: ['#7fb2e5', '#f3e6d2'], fog: '#e8e1d4', night: 0, exp: 1.0 },
    score: { sun: [200, 38], sunCol: '#ffe2b8', sunI: 3.2, hemi: ['#b8cdf0', '#9c8b72'], hemiI: 0.62, sky: ['#8bb6e0', '#f6dcc0'], fog: '#eadfcf', night: 0, exp: 1.0 },
    route: { sun: [250, 16], sunCol: '#ffc58f', sunI: 2.3, hemi: ['#b9c9ea', '#a08a74'], hemiI: 0.85, sky: ['#6f8fc7', '#f8c79a'], fog: '#e7cdb4', night: 0.55, exp: 1.0 },
    triage: { sun: [262, 9], sunCol: '#ffb27a', sunI: 1.9, hemi: ['#a3b4de', '#8f7a6a'], hemiI: 0.8, sky: ['#566fae', '#f3b98d'], fog: '#d9bfab', night: 0.9, exp: 1.05 }
  },
  grove: {
    spot: { sun: [140, 50], sunCol: '#fff4d8', sunI: 2.6, hemi: ['#d8f0ff', '#b9cf8f'], hemiI: 1.1, sky: ['#86c6ec', '#fbecc8'], fog: '#eaf0d6', night: 0, exp: 1.0 },
    score: { sun: [200, 40], sunCol: '#ffeccc', sunI: 2.5, hemi: ['#d8ecff', '#b5c98a'], hemiI: 1.05, sky: ['#93c8e8', '#ffe6bf'], fog: '#efe9cf', night: 0, exp: 1.0 },
    route: { sun: [250, 16], sunCol: '#ffcf96', sunI: 2.2, hemi: ['#c2d2ef', '#a89a6c'], hemiI: 0.9, sky: ['#7c98d0', '#ffd09c'], fog: '#ecd8b6', night: 0.6, exp: 1.0 },
    triage: { sun: [262, 9], sunCol: '#ffbb85', sunI: 1.9, hemi: ['#a9b8e2', '#8e8462'], hemiI: 0.85, sky: ['#5d74b3', '#ffc192'], fog: '#e0c7a9', night: 1, exp: 1.05 }
  }
};

// ------------------------------------------------------------------ shader patch
const SHARED = {
  uTime: { value: 0 }, uShake: { value: 0 }, uNight: { value: 0 },
  uBld: { value: null }, uBldN: { value: 1 }
};
const DEFORM = /* glsl */`
uniform float uTime; uniform float uShake; uniform sampler2D uBld; uniform float uBldN;
#ifdef B_BID
attribute float iBid;
#endif
#ifdef B_TINT
attribute float aTint;
varying vec4 vHeat;
#endif
#ifdef B_EMIT
attribute float aEmit;
varying float vEmit;
#endif
vec4 deform(vec4 wp, vec3 local) {
#ifdef B_BID
  if (iBid >= 0.0) {
    vec4 s0 = texture2D(uBld, vec2((iBid + 0.5) / uBldN, 0.25));
    float h = max(wp.y, 0.0);
    wp.y = mix(wp.y, h * 0.07 + 0.1, s0.r);
    wp.x += s0.g * h * 0.08 * s0.r; wp.z += s0.b * h * 0.08 * s0.r;
    float k = clamp(h / 24.0, 0.0, 1.0) * uShake;
    wp.x += sin(uTime * 29.0 + wp.z * 0.07) * k * 0.55;
    wp.z += cos(uTime * 23.0 + wp.x * 0.05) * k * 0.35;
  }
#endif
#ifdef B_SWAY
  float hh = max(local.y - 2.2, 0.0);
  wp.x += sin(uTime * 1.1 + wp.z * 0.13) * hh * hh * 0.004 + uShake * sin(uTime * 25.0) * hh * 0.06;
  wp.z += cos(uTime * 0.9 + wp.x * 0.11) * hh * hh * 0.003;
#endif
  return wp;
}
`;
function patch(mat, flags, uniforms = SHARED) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms, { uNight: uniforms.uNight });
    sh.defines = sh.defines || {};
    for (const f of flags) sh.defines['B_' + f] = '';
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + DEFORM)
      .replace('#include <project_vertex>', `
        vec4 mvPosition = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        mvPosition = viewMatrix * deform(modelMatrix * mvPosition, transformed);
        gl_Position = projectionMatrix * mvPosition;
        #ifdef B_TINT
          vHeat = vec4(0.0);
          #ifdef B_BID
          if (iBid >= 0.0) { vHeat = texture2D(uBld, vec2((iBid + 0.5) / uBldN, 0.75)); vHeat.a *= aTint; }
          #endif
        #endif
        #ifdef B_EMIT
          vEmit = aEmit;
        #endif`)
      .replace('#include <worldpos_vertex>', `
        #if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
          vec4 worldPosition = vec4( transformed, 1.0 );
          #ifdef USE_INSTANCING
            worldPosition = instanceMatrix * worldPosition;
          #endif
          worldPosition = deform(modelMatrix * worldPosition, transformed);
        #endif`);
    if (sh.fragmentShader.includes('#include <color_fragment>')) {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uNight;
          #ifdef B_TINT
          varying vec4 vHeat;
          #endif
          #ifdef B_EMIT
          varying float vEmit;
          #endif`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          #ifdef B_TINT
            diffuseColor.rgb = mix(diffuseColor.rgb, vHeat.rgb, vHeat.a);
          #endif`);
      if (sh.fragmentShader.includes('#include <emissivemap_fragment>'))
        sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          #ifdef B_EMIT
            totalEmissiveRadiance += diffuseColor.rgb * vEmit * uNight * 2.2;
          #endif`);
    }
  };
  mat.customProgramCacheKey = () => 'brace:' + flags.join(',');
  return mat;
}
function depthFor(flags) {
  return patch(new MeshDepthMaterial({ depthPacking: RGBADepthPacking }), flags.filter((f) => f === 'BID' || f === 'SWAY'));
}

// ------------------------------------------------------------------ the world
export class World {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas, { quality = 'auto' } = {}) {
    this.cv = canvas;
    const r = this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'default', stencil: false, depth: true, preserveDrawingBuffer: false });
    r.outputColorSpace = SRGBColorSpace;
    r.toneMapping = NoToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    this.maxDpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    this.dpr = quality === 'low' ? 0.75 : this.maxDpr;
    this.quality = quality;
    r.setPixelRatio(this.dpr);
    this.scene = new Scene();
    this.camera = new PerspectiveCamera(FOV, 1, 2, 4000);
    this.scene.fog = new Fog('#e8e1d4', 420, 1500);

    this.hemi = new HemisphereLight('#cfe3ff', '#b8a88f', 1.0);
    this.sun = new DirectionalLight('#fff2dc', 2.5);
    this.sun.castShadow = true;
    const sc = this.sun.shadow;
    sc.mapSize.set(2048, 2048); sc.bias = -0.0004; sc.normalBias = 0.6; sc.radius = 3;
    Object.assign(sc.camera, { left: -230, right: 230, top: 230, bottom: -230, near: 10, far: 900 });
    this.amb = new AmbientLight('#ffffff', 0.12);
    this.scene.add(this.hemi, this.sun, this.sun.target, this.amb);

    // sky dome: a vertical gradient with a soft sun glow
    this.skyU = { top: { value: new Color('#7fb2e5') }, bot: { value: new Color('#f3e6d2') }, sunDir: { value: new Vector3(0, 1, 0) } };
    const sky = new Mesh(new SphereGeometry(1900, 24, 12), new ShaderMaterial({
      side: BackSide, depthWrite: false, fog: false, uniforms: this.skyU,
      vertexShader: 'varying vec3 vp; void main(){ vp = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 top; uniform vec3 bot; uniform vec3 sunDir; varying vec3 vp;
        void main(){ float h = clamp(vp.y * 1.6 + 0.08, 0.0, 1.0); vec3 c = mix(bot, top, pow(h, 0.7));
          float s = max(dot(vp, sunDir), 0.0); c += vec3(1.0, 0.85, 0.6) * pow(s, 24.0) * 0.35;
          gl_FragColor = vec4(c, 1.0); }`
    }));
    sky.renderOrder = -1;
    this.sky = sky; this.scene.add(sky);

    // building state texture: row 0 squash/lean, row 1 heat tint (rgba)
    this.NB = 64;
    this.bldData = new Float32Array(this.NB * 2 * 4);
    this.bldTex = new DataTexture(this.bldData, this.NB, 2, RGBAFormat, FloatType);
    this.bldTex.minFilter = this.bldTex.magFilter = NearestFilter;
    this.bldTex.needsUpdate = true;
    SHARED.uBld.value = this.bldTex; SHARED.uBldN.value = this.NB;

    this.root = new Object3D(); this.scene.add(this.root);
    this.post = new Object3D(); this.scene.add(this.post);
    this.fx = new Object3D(); this.scene.add(this.fx);
    this.look = null; this.lookT = null;
    this.time = 0; this.shake = 0; this.collapse = null;
    this.bursts = [];
    this.frameMs = 16; this.frames = 0; this.fpsAcc = 0; this.fps = 0; this.lastAdapt = 0;
    this.#initPost();
    this.#initFx();
  }

  #initPost() {
    const r = this.renderer;
    // MSAA on the scene target instead of SMAA: SMAA loads its lookup images
    // asynchronously and drew blank frames after a resize in testing
    const c = this.composer = new EffectComposer(r, { frameBufferType: HalfFloatType, multisampling: this.quality === 'low' ? 0 : 4 });
    c.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new BloomEffect({ intensity: 0.7, luminanceThreshold: 0.82, luminanceSmoothing: 0.18, mipmapBlur: true, radius: 0.7 });
    this.tilt = new TiltShiftEffect({ offset: 0.0, rotation: 0.0, focusArea: 0.55, feather: 0.32, kernelSize: 1 });
    const grade = [new HueSaturationEffect({ saturation: 0.2 }), new BrightnessContrastEffect({ contrast: 0.12, brightness: -0.01 })];
    const tone = new ToneMappingEffect({ mode: ToneMappingMode.AGX });
    const vig = new VignetteEffect({ offset: 0.32, darkness: 0.42 });
    c.addPass(new EffectPass(this.camera, this.bloom, ...grade, tone, vig));
    this.tiltPass = new EffectPass(this.camera, this.tilt);
    c.addPass(this.tiltPass);
  }

  #initFx() {
    // tap bursts and collapse dust: one instanced mesh each
    const g = new IcosahedronGeometry(0.5, 0);
    this.sparks = new InstancedMesh(g, new MeshBasicMaterial({ color: '#ffffff', toneMapped: false, transparent: true, opacity: 0.95 }), 160);
    this.sparks.instanceMatrix.setUsage(DynamicDrawUsage); this.sparks.count = 0; this.sparks.frustumCulled = false;
    this.sparks.instanceColor = new InstancedBufferAttribute(new Float32Array(160 * 3), 3);
    this.dust = new InstancedMesh(new IcosahedronGeometry(1, 1), new MeshStandardMaterial({ color: '#d8cfc2', roughness: 1, transparent: true, opacity: 0.55, depthWrite: false }), 260);
    this.dust.instanceMatrix.setUsage(DynamicDrawUsage); this.dust.count = 0; this.dust.frustumCulled = false;
    this.fx.add(this.sparks, this.dust);
    this.sparkList = []; this.dustList = [];
  }

  // -------------------------------------------------------------- build from the manifest
  /** @param {any} m scene manifest @param {Map<string,any>} kit @param {'city'|'grove'} skin */
  build(m, kit, skin) {
    this.dispose(this.root); this.dispose(this.post);
    this.skin = skin; this.kit = kit; this.man = m;
    this.bldData.fill(0); this.bldTex.needsUpdate = true;
    this.collapse = null; this.shake = 0;
    const boxes = [], flats = [];
    for (const it of m.items) {
      if (it.layer === 'post') continue;
      if (it.kind === 'box') boxes.push(it);
      else if (it.kind === 'flat') flats.push(it);
    }
    // merged solid boxes (bodies, slabs, plinths): one draw, building-aware
    this.root.add(this.#mergedBoxes(boxes));
    // ground decals: roads, lawns, markings - one draw, receives shadows only
    this.root.add(this.#mergedFlats(flats));
    // instanced kit parts, one InstancedMesh per role
    this.inst = new Map();
    const byRole = new Map();
    for (const it of m.items) if (it.kind === 'part' && it.layer !== 'post') {
      if (!byRole.has(it.role)) byRole.set(it.role, []);
      byRole.get(it.role).push(it);
    }
    for (const [role, list] of byRole) {
      const mesh = this.#instanced(role, list);
      if (mesh) { this.root.add(mesh); this.inst.set(role, { mesh, list }); }
    }
    this.ambient = m.items.filter((it) => it.layer === 'ambient');
    this.#drivers(m);
    this.renderer.shadowMap.needsUpdate = true;
  }

  #mat(flags, extra = {}) {
    const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.0, ...extra });
    return patch(mat, flags);
  }

  #mergedBoxes(items) {
    const geos = [];
    for (const it of items) {
      const g = new BoxGeometry(it.sx, it.sz, it.sy);
      g.translate(it.x, it.z + it.sz / 2, -it.y);
      const n = g.attributes.position.count, c = new Color(it.col);
      // a cheap baked AO: darken the bottom 1.5 m of every wall towards the ground
      const col = new Float32Array(n * 3), bid = new Float32Array(n), tint = new Float32Array(n);
      const pos = g.attributes.position;
      const tintable = ['body', 'base', 'core', 'added', 'annex', 'roof', 'pilaster', 'bulkhead'].includes(it.role);
      for (let i = 0; i < n; i++) {
        const y = pos.getY(i);
        const ao = it.role === 'plinth' ? 1 : 0.78 + 0.22 * Math.min(1, Math.max(0, (y - Math.max(0, it.z)) / 2.5));
        col[i * 3] = c.r * ao; col[i * 3 + 1] = c.g * ao; col[i * 3 + 2] = c.b * ao;
        bid[i] = it.bid; tint[i] = tintable ? 1 : 0;
      }
      g.setAttribute('color', new BufferAttribute(col, 3));
      g.setAttribute('iBid', new BufferAttribute(bid, 1));
      g.setAttribute('aTint', new BufferAttribute(tint, 1));
      g.deleteAttribute('uv');
      geos.push(g);
    }
    const mesh = new Mesh(mergeGeometries(geos, false), this.#mat(['BID', 'TINT'], { roughness: 0.88 }));
    mesh.customDepthMaterial = depthFor(['BID']);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.name = 'boxes';
    return mesh;
  }

  #mergedFlats(items) {
    const geos = [];
    for (const it of items) {
      const g = new PlaneGeometry(it.sx, it.sy);
      g.rotateX(-Math.PI / 2);
      g.translate(it.x, it.z, -it.y);
      const n = g.attributes.position.count, c = new Color(it.col);
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
      g.setAttribute('color', new BufferAttribute(col, 3));
      g.deleteAttribute('uv');
      geos.push(g);
    }
    const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const mesh = new Mesh(mergeGeometries(geos, false), mat);
    mesh.receiveShadow = true; mesh.name = 'flats';
    return mesh;
  }

  #instanced(role, list, post = false) {
    const k = this.kit.get(role);
    if (!k) return null;
    const flags = ['BID', 'EMIT'];
    if (role === 'tree_a' || role === 'tree_b') flags.push('SWAY');
    const capTint = role === 'roofcap' || role === 'mushcap';   // Grove roofs carry the heat map too
    if (capTint) flags.push('TINT');
    const geo = k.geo.clone();
    const n = list.length, bids = new Float32Array(n);
    if (capTint) geo.setAttribute('aTint', new InstancedBufferAttribute(new Float32Array(n).fill(1), 1));
    const mesh = new InstancedMesh(geo, this.#mat(flags), n);
    const m4 = new Matrix4();
    list.forEach((it, i) => {
      mesh.setMatrixAt(i, this.matrixFor(it, m4));
      bids[i] = it.rubble ? -1 : it.bid;
    });
    geo.setAttribute('iBid', new InstancedBufferAttribute(bids, 1));
    mesh.customDepthMaterial = depthFor(flags);
    mesh.castShadow = !['bird', 'person', 'marking'].includes(role);
    mesh.receiveShadow = true;
    mesh.name = (post ? 'post:' : '') + role;
    mesh.frustumCulled = false;
    if (list.some((it) => it.layer === 'ambient')) mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    return mesh;
  }

  /** Instance matrix for a manifest item (sim -> three). */
  matrixFor(it, m4 = new Matrix4(), dx = 0, dy = 0, dz = 0, yaw = it.yaw, s = 1) {
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw);
    return m4.compose(toT(it.x + dx, it.y + dy, it.z + dz), q, new Vector3(it.sx * s, it.sz * s, it.sy * s));
  }

  /** Cars driving round the district before the event (ambient life). */
  #drivers(m) {
    this.drive = null;
    const car = this.kit.get('car_a');
    if (!car) return;
    const d = this.district;
    if (!d) return;
    const loops = [];
    for (let k = 0; k < 5; k++) {
      const i0 = k % d.cols, j0 = (k * 2) % d.rows;
      const c = [[i0, j0], [i0 + 1, j0], [i0 + 1, j0 + 1], [i0, j0 + 1]].map(([i, j]) => d.nodes[j * (d.cols + 1) + i]);
      loops.push({ pts: c, off: k * 0.23, speed: 7 + (k % 3) });
    }
    const mesh = new InstancedMesh(car.geo, this.#mat(['EMIT']), loops.length);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage); mesh.castShadow = true; mesh.frustumCulled = false; mesh.name = 'drive';
    this.root.add(mesh);
    this.drive = { mesh, loops };
  }

  // -------------------------------------------------------------- after the hazard
  /** Add the debris items of a post-hazard manifest, hidden until the quake plays. */
  setPost(m) {
    this.dispose(this.post);
    const byRole = new Map();
    for (const it of m.items) if (it.layer === 'post' && it.kind === 'part') {
      if (!byRole.has(it.role)) byRole.set(it.role, []);
      byRole.get(it.role).push(it);
    }
    this.postInst = [];
    for (const [role, list] of byRole) {
      const mesh = this.#instanced(role, list, true);
      if (!mesh) continue;
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      this.post.add(mesh); this.postInst.push({ mesh, list });
    }
    const water = m.items.filter((it) => it.layer === 'post' && it.kind === 'flat');
    if (water.length) {
      const geos = water.map((it) => { const g = new PlaneGeometry(it.sx, it.sy); g.rotateX(-Math.PI / 2); g.translate(it.x, it.z, -it.y); return g; });
      const wm = new Mesh(mergeGeometries(geos), new MeshStandardMaterial({ color: new Color(water[0].col), transparent: true, opacity: 0.78, roughness: 0.15, metalness: 0.1 }));
      wm.name = 'post:water'; this.post.add(wm); this.water = wm;
    } else this.water = null;
    this.#postProgress(0);
  }
  #postProgress(k) {
    const m4 = new Matrix4();
    for (const { mesh, list } of this.postInst || []) {
      list.forEach((it, i) => {
        const kk = Math.max(0, Math.min(1, k * 1.6 - (i % 7) * 0.08));
        mesh.setMatrixAt(i, this.matrixFor(it, m4, 0, 0, 0, it.yaw, Math.max(0.001, kk)));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.water) { this.water.scale.y = 1; this.water.position.y = -0.35 * (1 - k); this.water.visible = k > 0; }
  }

  /** Play the hazard. collapsed: building ids; seeded lean from the id so a replay looks the same. */
  playHazard(collapsed, hazard, { instant = false } = {}) {
    this.collapse = { ids: [...collapsed], t: instant ? 99 : 0, hazard };
    for (const bid of collapsed) {
      const a = (bid * 2.399) % (Math.PI * 2);
      this.#bld(bid, 0, Math.cos(a), Math.sin(a));
    }
    if (!instant && hazard === 'quake') this.shake = 1;
    if (instant) this.#finishCollapse();
  }
  #finishCollapse() {
    for (const bid of this.collapse.ids) this.bldData[bid * 4] = 1;
    this.bldTex.needsUpdate = true; this.#postProgress(1); this.shake = 0;
    this.renderer.shadowMap.needsUpdate = true;
  }
  #bld(bid, squash, lx, lz) {
    if (bid < 0 || bid >= this.NB) return;
    const o = bid * 4;
    this.bldData[o] = squash; this.bldData[o + 1] = lx; this.bldData[o + 2] = lz;
    this.bldTex.needsUpdate = true;
  }

  /** Heat tint per building: map bid -> [hex, amount]. */
  setTint(map) {
    for (let b = 0; b < this.NB; b++) {
      const o = (this.NB + b) * 4, v = map && map.get(b);
      if (v) { const c = new Color(v[0]); this.bldData[o] = c.r; this.bldData[o + 1] = c.g; this.bldData[o + 2] = c.b; this.bldData[o + 3] = v[1]; }
      else this.bldData[o + 3] = 0;
    }
    this.bldTex.needsUpdate = true;
  }

  // -------------------------------------------------------------- effects
  burst(x, y, z, hex, n = 18) {
    const c = new Color(hex);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, up = 0.6 + ((k * 7) % 5) / 5;
      this.sparkList.push({ p: toT(x, y, z), v: new Vector3(Math.cos(a) * 9, up * 9, Math.sin(a) * 9), t: 0, life: 0.7, c, s: 0.55 });
    }
  }
  puff(x, y, z, n = 30) {
    for (let k = 0; k < n; k++) {
      const a = k * 2.399, r = 3 + (k % 5) * 2;
      this.dustList.push({ p: toT(x + Math.cos(a) * r, y + Math.sin(a) * r, z + (k % 4) * 2), v: new Vector3(Math.cos(a) * 2, 1.6 + (k % 3), Math.sin(a) * 2), t: 0, life: 2.6 + (k % 4) * 0.3, s: 3 + (k % 4) });
    }
  }


  // -------------------------------------------------------------- routes, crowds, convoys
  /** Glowing ribbons along routes. ghost: the ideal route of a debrief (P032), wider, on top, pulsing
   *  (steady when quiet). @param {{pts:number[][], col:string, dash?:boolean, ghost?:boolean, w?:number}[]} list (sim x,y) */
  setRibbons(list) {
    if (this.ribbons) { this.fx.remove(this.ribbons); this.ribbons.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); }
    this.ribbons = new Object3D();
    this.ghostMats = [];
    for (const r of list) {
      if (r.pts.length < 2) continue;
      const pos = [], idx = [];
      const w = r.w || 4.2;
      for (let i = 0; i < r.pts.length - 1; i++) {
        const [ax, ay] = r.pts[i], [bx, by] = r.pts[i + 1];
        const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, nx = -dy / L * w / 2, ny = dx / L * w / 2;
        const ex = dx / L * w / 2, ey = dy / L * w / 2;      // overlap the joints
        const z = ROAD_Z + 0.22 + (r.ghost ? 0.12 : 0) + i * 0.002;
        const b = pos.length / 3;
        for (const [x, y] of [[ax - ex + nx, ay - ey + ny], [ax - ex - nx, ay - ey - ny], [bx + ex - nx, by + ey - ny], [bx + ex + nx, by + ey + ny]]) pos.push(x, z, -y);
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
      g.setIndex(idx); g.computeVertexNormals();
      const m = new MeshBasicMaterial({ color: new Color(r.col).multiplyScalar(r.ghost ? 1.8 : r.dash ? 1.0 : 1.5), toneMapped: false, transparent: true, opacity: r.ghost ? 0.85 : r.dash ? 0.45 : 0.95, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
      if (r.ghost) this.ghostMats.push(m);
      const mesh = new Mesh(g, m); mesh.renderOrder = r.ghost ? 3 : 2;
      this.ribbons.add(mesh);
    }
    this.fx.add(this.ribbons);
  }

  /** Evacuees: three figures per packet, coloured by neighbourhood. @param {{x:number,y:number,col:string,dir:number}[]} list */
  setCrowd(list) {
    const k = this.kit && this.kit.get('person');
    if (!k) return;
    if (!this.crowd || this.crowd.count < list.length * 3) {
      if (this.crowd) { this.fx.remove(this.crowd); this.crowd.material.dispose(); }
      const n = Math.max(240, list.length * 3);
      this.crowd = new InstancedMesh(k.geo, new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), n);
      this.crowd.instanceColor = new InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
      this.crowd.instanceMatrix.setUsage(DynamicDrawUsage); this.crowd.frustumCulled = false; this.crowd.castShadow = true;
      this.crowd.name = 'crowd'; this._crowdMax = n;
      this.fx.add(this.crowd);
    }
    const m4 = new Matrix4(), c = new Color();
    let i = 0;
    for (const p of list) for (let j = 0; j < 3 && i < this._crowdMax; j++, i++) {
      const ox = [0, 0.9, -0.8][j], oy = [0, 0.7, 0.5][j];
      const bob = Math.abs(Math.sin(this.time * 8 + i)) * 0.06;
      this.crowd.setMatrixAt(i, this.matrixFor({ x: p.x + ox, y: p.y + oy, z: bob, sx: 1, sy: 1, sz: 1 }, m4, 0, 0, 0, p.dir));
      this.crowd.setColorAt(i, c.set(p.col).lerp(new Color('#ffffff'), 0.25));
    }
    this.crowd.count = i;
    this.crowd.instanceMatrix.needsUpdate = true; this.crowd.instanceColor.needsUpdate = true;
  }

  /** Vehicles along node paths. @param {{pts:number[][], role:string, t0:number}[]} list ; speed m/s */
  setConvoy(list, speed = 26) {
    if (!this.kit) return;
    if (this.convoy) for (const m of this.convoy.meshes) { this.fx.remove(m); m.material.dispose(); }
    const groups = new Map();
    for (const v of list) { const r = this.kit.get(v.role) ? v.role : 'truck'; if (!groups.has(r)) groups.set(r, []); groups.get(r).push(v); }
    const meshes = [];
    for (const [role, vs] of groups) {
      const k = this.kit.get(role); if (!k) continue;
      const m = new InstancedMesh(k.geo, this.#mat(['EMIT']), vs.length);
      m.instanceMatrix.setUsage(DynamicDrawUsage); m.frustumCulled = false; m.castShadow = true; m.name = 'convoy:' + role;
      m.userData.vs = vs;
      this.fx.add(m); meshes.push(m);
    }
    this.convoy = { meshes, t: 0, speed };
  }
  #convoyStep(dt) {
    if (!this.convoy) return;
    const C = this.convoy; C.t += dt;
    const m4 = new Matrix4();
    for (const m of C.meshes) m.userData.vs.forEach((v, i) => {
      const d = Math.max(0, (C.t - v.t0) * C.speed);
      let acc = 0, x = v.pts[0][0], y = v.pts[0][1], yaw = 0;
      for (let k = 0; k < v.pts.length - 1; k++) {
        const [ax, ay] = v.pts[k], [bx, by] = v.pts[k + 1], L = Math.hypot(bx - ax, by - ay);
        yaw = Math.atan2(by - ay, bx - ax);
        if (d <= acc + L) { const f = (d - acc) / L; x = ax + (bx - ax) * f; y = ay + (by - ay) * f; break; }
        acc += L; x = bx; y = by;
      }
      // keep to the right-hand lane... or the left: Japan drives on the left
      const lane = 2.0, nx = Math.sin(yaw), ny = -Math.cos(yaw);
      m.setMatrixAt(i, this.matrixFor({ x: x - nx * lane, y: y - ny * lane, z: ROAD_Z, sx: 1, sy: 1, sz: 1 }, m4, 0, 0, 0, yaw));
    });
    for (const m of C.meshes) m.instanceMatrix.needsUpdate = true;
  }

  // -------------------------------------------------------------- per-stage look
  setLook(stage, instant = false) {
    const L = LOOKS[this.skin || 'city'][stage === 'done' ? 'triage' : stage] || LOOKS.city.spot;
    this.lookT = L;
    if (instant || !this.look) this.look = this.#copyLook(L);
  }
  #copyLook(L) { return { sun: L.sun.slice(), sunCol: new Color(L.sunCol), sunI: L.sunI, hemi: L.hemi.map((c) => new Color(c)), hemiI: L.hemiI, sky: L.sky.map((c) => new Color(c)), fog: new Color(L.fog), night: L.night }; }
  #applyLook(dt) {
    const T = this.lookT; if (!T) return;
    const L = this.look, k = 1 - Math.pow(0.15, dt);
    L.sun[0] += (T.sun[0] - L.sun[0]) * k; L.sun[1] += (T.sun[1] - L.sun[1]) * k;
    L.sunCol.lerp(new Color(T.sunCol), k); L.sunI += (T.sunI - L.sunI) * k; L.hemiI += (T.hemiI - L.hemiI) * k;
    L.hemi[0].lerp(new Color(T.hemi[0]), k); L.hemi[1].lerp(new Color(T.hemi[1]), k);
    L.sky[0].lerp(new Color(T.sky[0]), k); L.sky[1].lerp(new Color(T.sky[1]), k); L.fog.lerp(new Color(T.fog), k);
    L.night += (T.night - L.night) * k;
    const az = L.sun[0] * D2R, el = L.sun[1] * D2R;
    const dir = new Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    const c = toT(150, 150, 0);
    this.sun.position.copy(c).addScaledVector(dir, 420); this.sun.target.position.copy(c);
    this.sun.color.copy(L.sunCol); this.sun.intensity = L.sunI;
    this.hemi.color.copy(L.hemi[0]); this.hemi.groundColor.copy(L.hemi[1]); this.hemi.intensity = L.hemiI;
    this.skyU.top.value.copy(L.sky[0]); this.skyU.bot.value.copy(L.sky[1]); this.skyU.sunDir.value.copy(dir);
    this.scene.fog.color.copy(L.fog);
    SHARED.uNight.value = L.night;
    if (k > 0.001 && Math.abs(T.sun[0] - L.sun[0]) > 0.5) this.renderer.shadowMap.needsUpdate = true;
  }

  // -------------------------------------------------------------- camera
  /** Match cam.js exactly: same eye, same focal length, same viewport area. */
  setCam(cam, area, W, H, shake = 0) {
    const B = basis(cam);
    const cam3 = this.camera;
    const jx = shake ? Math.sin(this.time * 47) * shake * 1.2 : 0, jy = shake ? Math.cos(this.time * 39) * shake * 0.8 : 0;
    cam3.position.copy(toT(B.ex + jx, B.ey, B.ez + jy));
    cam3.up.set(0, 1, 0);
    cam3.lookAt(toT(cam.tx + jx, cam.ty, jy));
    cam3.aspect = area.w / area.h;
    cam3.fov = FOV;
    cam3.near = Math.max(1, cam.dist * 0.02);
    cam3.far = Math.max(1800, cam.dist * 6);
    // the canvas is larger than the game's viewport area (HUD on top, sheet at
    // the bottom): render the full canvas as an offset window on that view
    cam3.setViewOffset(area.w, area.h, 0, -area.y, W, H);
    cam3.updateProjectionMatrix();
    // tilt-shift band follows the focus point (the centre of the area); a
    // close, low camera gets the diorama blur, a map-like overview stays sharp
    const cy = (area.y + area.h / 2) / H;
    this.tilt.offset = (0.5 - cy) * 1.0;
    const far = Math.min(1, Math.max(0, (cam.dist - 140) / 360)) * Math.min(1, cam.pitch / 1.1);
    this.tilt.focusArea = 0.6 + 0.35 * far;
    this.tilt.feather = 0.38 + 0.2 * far;
    // fog scales with the view, so the overview is not washed out
    this.scene.fog.near = cam.dist * 1.6; this.scene.fog.far = cam.dist * 5 + 900;
  }

  resize(W, H) {
    this.W = W; this.H = H;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(W, H, false);
    this.composer.setSize(W, H, false);
  }

  // -------------------------------------------------------------- per frame
  frame(dt, extra) {
    this.time += dt;
    SHARED.uTime.value = this.time;
    this.#applyLook(dt);
    // the shake decays; collapse plays from 1.0 s into it
    if (this.collapse && this.collapse.t < 99) {
      const c = this.collapse; c.t += dt;
      const k = Math.min(1, Math.max(0, (c.t - (c.hazard === 'quake' ? 1.0 : 0.3)) / 1.6));
      const e = k * k * (3 - 2 * k);
      for (const bid of c.ids) { this.bldData[bid * 4] = e; }
      this.bldTex.needsUpdate = true;
      this.#postProgress(e);
      if (k > 0 && !c.puffed && c.hazard === 'quake') {
        c.puffed = true;
        for (const bid of c.ids) { const b = this.district.buildings[bid]; this.puff((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, 2, 12); }
      }
      if (k >= 1 && c.t > 3.2) { c.t = 99; this.#finishCollapse(); }
      this.renderer.shadowMap.needsUpdate = true;
    }
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt / 3.0);
    SHARED.uShake.value = this.shake;
    this.#ambient(dt);
    this.#fx(dt);
    this.#convoyStep(dt);
    if (this.ghostMats) for (const m of this.ghostMats) m.opacity = this.quiet ? 0.85 : 0.6 + 0.35 * (0.5 + 0.5 * Math.sin(this.time * 4.5));
    if (extra) extra(this);
  }

  #ambient(dt) {
    const t = this.time, m4 = new Matrix4();
    const pause = this.quiet;
    // people walk back and forth along their sidewalk; birds circle; sheep graze
    for (const role of ['person', 'bird', 'animal']) {
      const rec = this.inst && this.inst.get(role);
      if (!rec || pause) continue;
      rec.list.forEach((it, i) => {
        let dx = 0, dy = 0, dz = 0, yaw = it.yaw;
        if (it.anim === 'walk') {
          const s = Math.sin(t * 0.25 + i * 1.7) * 6;
          dx = Math.sin(it.yaw) * -s; dy = Math.cos(it.yaw) * s;
          dz = Math.abs(Math.sin(t * 7 + i)) * 0.05;
          yaw = it.yaw + (Math.cos(t * 0.25 + i * 1.7) < 0 ? Math.PI : 0);
        } else if (it.anim === 'fly') {
          const a = t * 0.35 + i * 0.7, r = 22 + (i % 3) * 9;
          dx = Math.cos(a) * r; dy = Math.sin(a) * r; dz = Math.sin(t * 2 + i) * 1.2;
          yaw = a + Math.PI;
          const flap = 1 + Math.sin(t * 9 + i) * 0.25;
          it._flap = flap;
        } else if (it.anim === 'graze') {
          dx = Math.sin(t * 0.07 + i) * 1.5; dy = Math.cos(t * 0.05 + i * 2) * 1.5;
        }
        rec.mesh.setMatrixAt(i, this.matrixFor(it, m4, dx, dy, dz, yaw));
      });
      rec.mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.drive) {
      const { mesh, loops } = this.drive;
      loops.forEach((L, i) => {
        if (this.collapse) { mesh.setMatrixAt(i, m4.makeScale(0, 0, 0)); return; }
        const per = 4 * 100 / L.speed, u = ((t / per + L.off) % 1) * 4, seg = Math.floor(u), f = u - seg;
        const a = L.pts[seg], b = L.pts[(seg + 1) % 4];
        const lane = 2.2, dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
        const nx = dy / len, ny = -dx / len;
        const x = a.x + dx * f - nx * lane, y = a.y + dy * f - ny * lane;   // keep left (Japan)
        const it = { x, y, z: ROAD_Z, sx: 1, sy: 1, sz: 1 };
        mesh.setMatrixAt(i, this.matrixFor(it, m4, 0, 0, 0, Math.atan2(dy, dx)));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  #fx(dt) {
    const m4 = new Matrix4(), q = new Quaternion();
    this.sparkList = this.sparkList.filter((p) => (p.t += dt) < p.life);
    this.sparks.count = Math.min(160, this.sparkList.length);
    this.sparkList.slice(0, 160).forEach((p, i) => {
      p.v.y -= 22 * dt; p.p.addScaledVector(p.v, dt);
      const s = p.s * (1 - p.t / p.life);
      this.sparks.setMatrixAt(i, m4.compose(p.p, q, new Vector3(s, s, s)));
      this.sparks.setColorAt(i, p.c);
    });
    this.sparks.instanceMatrix.needsUpdate = true; if (this.sparks.instanceColor) this.sparks.instanceColor.needsUpdate = true;
    this.dustList = this.dustList.filter((p) => (p.t += dt) < p.life);
    this.dust.count = Math.min(260, this.dustList.length);
    this.dustList.slice(0, 260).forEach((p, i) => {
      p.p.addScaledVector(p.v, dt); p.v.multiplyScalar(1 - dt * 0.6);
      const k = p.t / p.life, s = p.s * (0.6 + k * 1.4) * (k > 0.8 ? (1 - k) * 5 : 1);
      this.dust.setMatrixAt(i, m4.compose(p.p, q, new Vector3(s, s * 0.8, s)));
    });
    this.dust.instanceMatrix.needsUpdate = true;
  }

  /**
   * "What it looked like before" (P033): render the district standing (no
   * collapse, no rubble, no heat tint) from `cam` into a 2D canvas, cropped to
   * its aspect from the centre of the full view. The live state is restored
   * at once; the next frame draws as before. Returns the crop as fractions of
   * the full view, so callers can place marks with cam.js project().
   * @param {{tx:number,ty:number,yaw:number,pitch:number,dist:number}} cam @param {HTMLCanvasElement} out
   */
  snapshot(cam, out, W, H) {
    const save = this.bldData.slice(), pv = this.post.visible, fv = this.fx.visible, rv = this.ribbons ? this.ribbons.visible : null;
    for (let b = 0; b < this.NB; b++) { this.bldData[b * 4] = 0; this.bldData[b * 4 + 1] = 0; this.bldData[b * 4 + 2] = 0; this.bldData[(this.NB + b) * 4 + 3] = 0; }
    this.bldTex.needsUpdate = true; this.post.visible = false; this.fx.visible = false;
    this.setCam(cam, { x: 0, y: 0, w: W, h: H }, W, H, 0);
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
    const cw = this.cv.width, ch = this.cv.height, oa = out.width / Math.max(1, out.height), ca = cw / ch;
    let sw = cw, sh = ch;
    if (ca > oa) sw = ch * oa; else sh = cw / oa;
    const sx = (cw - sw) / 2, sy = (ch - sh) / 2;
    out.getContext('2d').drawImage(this.cv, sx, sy, sw, sh, 0, 0, out.width, out.height);
    this.bldData.set(save); this.bldTex.needsUpdate = true;
    this.post.visible = pv; this.fx.visible = fv; if (rv != null) this.ribbons.visible = rv;
    this.renderer.shadowMap.needsUpdate = true;
    return { x: sx / cw, y: sy / ch, w: sw / cw, h: sh / ch };
  }

  render() {
    const t0 = performance.now();
    if (this.quality !== 'low') this.composer.render();
    else this.renderer.render(this.scene, this.camera);
    this.#adapt(performance.now() - t0);
  }
  /** Adaptive resolution: hold ~60 fps by trading pixel ratio. */
  #adapt(ms) {
    this.frameMs = this.frameMs * 0.92 + ms * 0.08;
    const now = performance.now();
    if (this.quality !== 'auto' || now - this.lastAdapt < 1500) return;
    this.lastAdapt = now;
    let d = this.dpr;
    if (this.frameMs > 18 && d > 0.75) d = Math.max(0.75, d - 0.25);
    else if (this.frameMs < 9 && d < this.maxDpr) d = Math.min(this.maxDpr, d + 0.25);
    if (d !== this.dpr) {
      this.dpr = d;
      this.resize(this.W, this.H);
    }
  }

  /** What is actually in the three.js scene, as a manifest worldlint can read:
   *  every instance's world AABB, recomputed from its instance matrix. */
  sceneManifest() {
    const out = [], m4 = new Matrix4(), v = new Vector3();
    let draws = 0, tris = 0;
    this.scene.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      const g = o.geometry, tri = (g.index ? g.index.count : g.attributes.position.count) / 3;
      const count = o.isInstancedMesh ? o.count : 1;
      if (count === 0) return;
      draws++; tris += tri * count;
      if (!o.isInstancedMesh) return;
      if (!g.boundingBox) g.computeBoundingBox();
      const bb = g.boundingBox;
      for (let i = 0; i < count; i++) {
        o.getMatrixAt(i, m4);
        let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
        for (const px of [bb.min.x, bb.max.x]) for (const py of [bb.min.y, bb.max.y]) for (const pz of [bb.min.z, bb.max.z]) {
          v.set(px, py, pz).applyMatrix4(m4);
          // three (x, y, z) -> sim (x, -z, y)
          x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, -v.z); y1 = Math.max(y1, -v.z); z0 = Math.min(z0, v.y); z1 = Math.max(z1, v.y);
        }
        out.push({ mesh: o.name, i, aabb: [x0, y0, z0, x1, y1, z1].map((n) => Math.round(n * 1000) / 1000) });
      }
    });
    return { draws, tris: Math.round(tris), instances: out };
  }

  dispose(root) {
    for (const c of [...root.children]) {
      root.remove(c);
      c.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); const m = o.material; (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose()); } });
    }
  }
}

export { toT };
export const _test = { LOOKS };
void Float32BufferAttribute; void BufferGeometry;
