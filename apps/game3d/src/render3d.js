// 3D renderer: perspective projection of a voxel point cloud, Canvas 2D only.
//
// Technique from S17/D1 reference 3 (kirupa) extended by the void-projection
// probe: world -> view by yaw rotation, screen = focal/depth, then a bucketed
// painter's algorithm so it is one fillStyle change per depth band instead of
// per point. No WebGL, which C1 requires and which the owner's device testing
// confirmed - the CSS-transform alternatives do not run on an iPhone at all.
//
// The hard problem here is not speed, it is legibility: a projected point cloud
// reads as noise unless the player can tell floor from ceiling from wall and
// judge distance. Hence three surface classes, each with its own depth ramp.
import { buildCloud, WALL, FLOOR, CEIL, ZSCALE } from './cloud.js';

const VIS = 14;          // draw distance, cells - this is the drone's light
// Near plane sits outside the drone's own hull. Closer than this you are inside
// the geometry, and a splat scaled focal/f would fill the whole screen with one
// voxel - correct projection, useless picture.
const NEAR = 1.05;
const MAXSPLAT = 0.042;  // fraction of screen height any one splat may cover
const BINS = 7;          // depth bands per surface class

// Three ramps, near -> far. Distinct in hue as well as brightness so the
// classes stay separable for a colour-blind player and on a washed-out screen.
const RAMP = {
  [WALL]:  ['#8f9cb0','#6d798c','#515b6b','#3b434f','#2a313a','#1d222a','#14181e'],
  [FLOOR]: ['#d6e2f2','#aebcd0','#8794a6','#66717f','#4b545f','#363d46','#262c33'],
  [CEIL]:  ['#46505f','#363e4a','#2a303a','#20252d','#181c22','#121519','#0d0f13']
};
const SKY = '#080b10';

// Pulses are decoration on top of shape and label, so with reduced motion they
// hold still at mid-amplitude rather than vanish.
const REDUCED_MOTION = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
const wave = (t) => REDUCED_MOTION.matches ? 0 : Math.sin(t);


export class View3D {
  /** @param {HTMLCanvasElement} cv */
  constructor(cv) {
    this.cv = cv;
    this.ctx = /** @type {CanvasRenderingContext2D} */ (cv.getContext('2d', { alpha: false }));
    this.bins = Array.from({ length: BINS * 3 }, () => []);
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    const r = this.cv.getBoundingClientRect();
    this.w = Math.max(1, Math.round(r.width));
    this.h = Math.max(1, Math.round(r.height));
    this.cv.width = Math.round(this.w * this.dpr);
    this.cv.height = Math.round(this.h * this.dpr);
  }

  /** @param {import('../../game/src/level.js').Level} L */
  setLevel(L) { this.cloud = buildCloud(L); this.L = L; }

  /** @param {import('../../game/src/sim.js').Sim} s */
  draw(L, s) {
    const ctx = this.ctx, C = this.cloud;
    const W = this.w, H = this.h;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = SKY;
    ctx.fillRect(0, 0, W, H);

    const cx = s.p.x, cy = s.p.y, cz = s.p.z * ZSCALE + 0.45;
    const cs = Math.cos(s.yaw), sn = Math.sin(s.yaw);
    const focal = 0.58 * H;   // wide - you are flying inside a collapsed room
    const hw = W * 0.5, hh = H * 0.5;

    for (const b of this.bins) b.length = 0;

    // only visit grid cells the light can reach
    const g0x = Math.max(0, ((cx - VIS) / C.CELL) | 0);
    const g1x = Math.min(C.gw - 1, ((cx + VIS) / C.CELL) | 0);
    const g0y = Math.max(0, ((cy - VIS) / C.CELL) | 0);
    const g1y = Math.min(C.gh - 1, ((cy + VIS) / C.CELL) | 0);
    let drawn = 0;

    for (let gy = g0y; gy <= g1y; gy++)
      for (let gx = g0x; gx <= g1x; gx++) {
        const arr = C.grid[gy * C.gw + gx];
        for (let i = 0; i < arr.length; i += 4) {
          const dx = arr[i] - cx, dy = arr[i + 1] - cy;
          const f = dx * cs + dy * sn;                 // depth along view axis
          if (f < NEAR || f > VIS) continue;
          const rt = -dx * sn + dy * cs;               // right of centre
          const inv = focal / f;
          const sx = hw + rt * inv;
          if (sx < -40 || sx > W + 40) continue;
          const sy = hh - (arr[i + 2] - cz) * inv;
          if (sy < -40 || sy > H + 40) continue;
          let sz = inv * 1.15;                         // a voxel is ~1 wide
          const cap = H * MAXSPLAT;
          if (sz > cap) sz = cap;
          let bi = ((f - NEAR) * BINS / (VIS - NEAR)) | 0;
          if (bi < 0) bi = 0; else if (bi >= BINS) bi = BINS - 1;
          const b = this.bins[arr[i + 3] * BINS + bi];
          b.push(sx - sz * 0.5, sy - sz * 0.5, sz);
          drawn++;
        }
      }

    // far bands first, within each class. Ceilings paint before walls before
    // floors so a lit floor edge always survives the overdraw.
    for (let bi = BINS - 1; bi >= 0; bi--)
      for (const cls of [CEIL, WALL, FLOOR]) {
        const b = this.bins[cls * BINS + bi];
        if (!b.length) continue;
        ctx.fillStyle = RAMP[cls][bi];
        for (let q = 0; q < b.length; q += 3) ctx.fillRect(b[q], b[q + 1], b[q + 2], b[q + 2]);
      }

    this.drawn = drawn;
    this.#markers(ctx, L, s, cx, cy, cz, cs, sn, focal, hw, hh, W, H);
  }

  /** Survivors and the exit, drawn as billboards after the world. */
  #markers(ctx, L, s, cx, cy, cz, cs, sn, focal, hw, hh, W, H) {
    const put = (wx, wy, wz) => {
      const dx = wx - cx, dy = wy - cy;
      const f = dx * cs + dy * sn;
      if (f < NEAR || f > VIS * 1.6) return null;
      const inv = focal / f;
      return { x: hw + (-dx * sn + dy * cs) * inv, y: hh - (wz - cz) * inv, f, inv };
    };

    const ex = put(L.entry.x, L.entry.y, L.entry.z * ZSCALE + 0.3);
    if (ex) {
      const r = Math.max(7, Math.min(70, ex.inv * 0.4));
      ctx.strokeStyle = '#6fb3cf'; ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
      ctx.strokeRect(ex.x - r, ex.y - r, r * 2, r * 2);
      ctx.setLineDash([]);
    }

    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 11px ui-monospace,monospace';
    for (const v of L.survivors) {
      const dzFloor = Math.floor(v.z) - Math.floor(s.p.z);
      const p = put(v.x, v.y, v.z * ZSCALE + 0.5);
      const dh = Math.hypot(v.x - s.p.x, v.y - s.p.y);
      if (!p) {
        // behind or out of range: if it is close, still say which way
        if (!v.found && dh < 16) this.#offscreenHint(ctx, L, s, v, W, H, cs, sn);
        continue;
      }
      const r = Math.max(5, Math.min(26, p.inv * 0.42));
      if (v.found) {
        ctx.fillStyle = '#5fb397';
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
        ctx.fillStyle = '#080b10'; ctx.fillText('✓', p.x, p.y + 0.5);
      } else if (dzFloor === 0) {
        ctx.fillStyle = '#5fb397';
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
        ctx.strokeStyle = '#5fb397'; ctx.lineWidth = 1.6;
        const pulse = r + 6 + (wave(s.t * 5.2) + 1) * 8;
        ctx.beginPath(); ctx.arc(p.x, p.y, pulse, 0, 7); ctx.stroke();
      } else {
        // another floor: hollow and labelled, never mistakable for reachable
        ctx.strokeStyle = '#5fb397'; ctx.lineWidth = 2; ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.stroke();
        ctx.setLineDash([]);
        const tag = (dzFloor > 0 ? '▲ ' : '▼ ') + Math.abs(dzFloor) +
                    (Math.abs(dzFloor) > 1 ? ' floors' : ' floor');
        const w = ctx.measureText(tag).width + 10;
        ctx.fillStyle = 'rgba(8,11,16,.88)';
        ctx.fillRect(p.x - w / 2, p.y + r + 4, w, 15);
        ctx.fillStyle = '#5fb397';
        ctx.fillText(tag, p.x, p.y + r + 12);
      }
    }

    // ways through the floor, when the target is not on this storey
    const t = L.survivors.find(v => !v.found);
    if (t && Math.floor(t.z) !== Math.floor(s.p.z)) {
      const want = Math.floor(t.z) > Math.floor(s.p.z) ? 1 : -1;
      const z = Math.floor(s.p.z), nz = z + want;
      const a = 0.4 + (wave(s.t * 3.4) + 1) * 0.22;
      ctx.fillStyle = `rgba(111,179,207,${a.toFixed(2)})`;
      const R = 7;
      for (let y = Math.floor(cy) - R; y <= Math.floor(cy) + R; y++)
        for (let x = Math.floor(cx) - R; x <= Math.floor(cx) + R; x++) {
          if (L.get(x, y, z) || L.get(x, y, nz)) continue;
          const p = put(x + 0.5, y + 0.5, (want > 0 ? z + 1 : z) * ZSCALE);
          if (!p) continue;
          const r = Math.max(2, Math.min(9, p.inv * 0.09));
          ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
        }
    }
  }

  /** Arrow at the screen edge for a survivor the camera is not facing. */
  #offscreenHint(ctx, L, s, v, W, H, cs, sn) {
    const dx = v.x - s.p.x, dy = v.y - s.p.y;
    const rt = -dx * sn + dy * cs, f = dx * cs + dy * sn;
    const left = rt < 0 || (f < 0 && rt < 0);
    const x = left ? 26 : W - 26, y = H * 0.5;
    ctx.fillStyle = 'rgba(95,179,151,.85)';
    ctx.beginPath();
    ctx.moveTo(left ? x - 10 : x + 10, y);
    ctx.lineTo(left ? x + 6 : x - 6, y - 9);
    ctx.lineTo(left ? x + 6 : x - 6, y + 9);
    ctx.closePath(); ctx.fill();
  }
}
