// Canvas 2D renderer: flat-shaded boxes in perspective, no WebGL (ADR-008's
// technique class, applied to extruded footprints instead of a point cloud).
// Exact back-face culling for axis-aligned boxes, painter's sort per primitive.
// Reads the district and the game state; writes nothing back. All colours and
// shapes come from the skin.
import { basis, project, NEAR } from './cam.js';
import { addedBox, tankBox } from './district.js';
import { CLS_COLOR } from './skins.js';

const SHADE = { top: 1, s: 0.86, e: 0.74, w: 0.8, n: 0.66 };
const rgbCache = new Map();
function shade(hex, k) {
  const key = hex + k;
  let v = rgbCache.get(key);
  if (!v) {
    const n = parseInt(hex.slice(1), 16);
    const f = (c) => Math.max(0, Math.min(255, Math.round(c * k)));
    v = `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
    rgbCache.set(key, v);
  }
  return v;
}
export function heatColor(skin, s) {
  const [a, b, c] = skin.world.heat;
  return s >= 60 ? c : s >= 35 ? b : a;
}

/** Distance that fits the district in view for a given pitch/yaw. */
export function fitCam(d, aspect, pitch, yaw, margin = 0.04, pad = 20) {
  const X = d.cols * d.P, Y = d.rows * d.P;
  const e = { x0: -pad, y0: -pad, x1: X + pad, y1: Y + pad }, tx = X / 2, ty = Y / 2;
  const pts = [[e.x0, e.y0, 0], [e.x1, e.y0, 0], [e.x0, e.y1, 0], [e.x1, e.y1, 0], [e.x0, e.y1, 22], [e.x1, e.y1, 22]];
  let lo = 40, hi = 4000;
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2, B = basis({ tx, ty, yaw, pitch, dist: mid });
    const ok = pts.every(([x, y, z]) => { const [u, v, Z] = project(B, aspect, x, y, z);
      return Z > NEAR && u > margin && u < 1 - margin && v > margin && v < 1 - margin; });
    if (ok) hi = mid; else lo = mid;
  }
  return { tx, ty, yaw, pitch, dist: hi };
}

/**
 * A closed street (P033): a small striped road barrier, so it never reads as
 * the failed-building ✕. Shared by both clients' 2D layers. s: scale (1 = 22 px wide).
 * @param {CanvasRenderingContext2D} ctx
 */
export function drawBarrier(ctx, x, y, s = 1, col = '#b42318') {
  const w = 22 * s, h = 9 * s;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fillRect(x - w / 2 + 1, y - h / 2 + 2, w, h);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x - w * 0.32, y + h / 2); ctx.lineTo(x - w * 0.32, y + h / 2 + 5 * s); ctx.moveTo(x + w * 0.32, y + h / 2); ctx.lineTo(x + w * 0.32, y + h / 2 + 5 * s); ctx.stroke();
  ctx.beginPath(); ctx.rect(x - w / 2, y - h / 2, w, h); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.fillStyle = col;
  for (let k = -3; k < 6; k++) { const x0 = x - w / 2 + k * 6 * s; ctx.beginPath(); ctx.moveTo(x0, y + h / 2); ctx.lineTo(x0 + 3 * s, y + h / 2); ctx.lineTo(x0 + 3 * s + h, y - h / 2); ctx.lineTo(x0 + h, y - h / 2); ctx.closePath(); ctx.fill(); }
  ctx.restore();
  ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.strokeRect(x - w / 2, y - h / 2, w, h);
  ctx.restore();
}
/**
 * A failed building (P033): a large red ring around a ✕ pin. The focused one
 * pulses slowly (2.4 s), red and white trading places, so it reads apart from
 * the feature icons' faster pulse. Steady when t is null (reduced motion).
 * @param {CanvasRenderingContext2D} ctx @param {number|null} t seconds, or null for no motion
 */
export function drawFailMark(ctx, x, y, focus, t, col = '#b42318', font = 'system-ui') {
  const k = focus && t != null ? 0.5 - 0.5 * Math.cos((t * Math.PI * 2) / 2.4) : 0;
  ctx.save();
  if (focus) {
    const r = 19 + 12 * (t != null ? (t / 2.4) % 1 : 0.4);
    ctx.globalAlpha = t != null ? 1 - ((t / 2.4) % 1) : 0.8;
    ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.beginPath(); ctx.arc(x, y + 2, 17, 0, 7); ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 16, 0, 7); ctx.stroke();
  ctx.lineWidth = 3; ctx.strokeStyle = col; ctx.beginPath(); ctx.arc(x, y, 16, 0, 7); ctx.stroke();
  const fill = k > 0.5 ? '#fff' : col, ink = k > 0.5 ? col : '#fff';
  ctx.fillStyle = fill; ctx.strokeStyle = k > 0.5 ? col : '#fff'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(x, y, 11, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = ink; ctx.font = `900 13px ${font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('✕', x, y + 0.5);
  ctx.restore();
}
/** A slow attention pulse around a pin (P033: braced and failed buildings on
 *  the overview). Steady ring when t is null. */
export function drawPulse(ctx, x, y, col, t, r0 = 14) {
  ctx.save();
  const k = t != null ? (t / 1.8) % 1 : 0.35;
  ctx.globalAlpha = t != null ? 0.85 * (1 - k) : 0.6;
  ctx.strokeStyle = col; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y, r0 + 14 * k, 0, 7); ctx.stroke();
  ctx.restore();
}

export class View {
  /** @param {HTMLCanvasElement} cv */
  constructor(cv) {
    this.cv = cv;
    this.ctx = /** @type {CanvasRenderingContext2D} */ (cv.getContext('2d', { alpha: false }));
    this.faces = [];
    this.resize();
  }
  resize() {
    this.dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    const r = this.cv.getBoundingClientRect();
    this.W = Math.max(1, Math.round(r.width)); this.H = Math.max(1, Math.round(r.height));
    this.cv.width = Math.round(this.W * this.dpr); this.cv.height = Math.round(this.H * this.dpr);
  }
  /** Drawing area after insets (top HUD / bottom panel). */
  area(inset) {
    const top = inset?.top || 0, bot = inset?.bottom || 0;
    const h = Math.max(50, this.H - top - bot);
    return { x: 0, y: top, w: this.W, h, aspect: this.W / h };
  }
  /** Normalised area coords for a client point. */
  norm(px, py, inset) { const A = this.area(inset); return [(px - A.x) / A.w, (py - A.y) / A.h]; }

  /** Topmost building under a point (from the last frame), or -1. */
  pick(px, py) {
    for (let i = this.faces.length - 1; i >= 0; i--) {
      const f = this.faces[i];
      if (f.bid >= 0 && inPoly(px, py, f.p)) return f.bid;
    }
    return -1;
  }

  /** @param {any} S scene */
  draw(S) {
    const { d, skin } = S, ctx = this.ctx, Wd = skin.world;
    this._d = d;
    const A = this.area(S.inset);
    this.A = A;
    const B = basis(S.cam);
    this.B = B;
    const P = (x, y, z) => {
      const [u, v, Z] = project(B, A.aspect, x, y, z);
      return [A.x + u * A.w, A.y + v * A.h, Z];
    };
    this.P = P;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = Wd.sky;
    ctx.fillRect(0, 0, this.W, this.H);
    this.faces = [];

    // ---- ground: streets are the ground colour, blocks sit on it
    const e = d.extent;
    this.#flat([[e.x0 - 400, e.y0 - 400], [e.x1 + 400, e.y0 - 400], [e.x1 + 400, e.y1 + 400], [e.x0 - 400, e.y1 + 400]], 0, Wd.ground);
    for (const ed of d.edges) this.#edgeRect(ed, 0.02, ed.w >= 16 ? Wd.streetWide : Wd.street, 1);
    const heatB = S.heat ? S.heat.blocks : null;
    for (const k of d.blocks) {
      const sp = k.kind === 'park' || k.kind === 'school';
      this.#flat([[k.x0 - 2, k.y0 - 2], [k.x1 + 2, k.y0 - 2], [k.x1 + 2, k.y1 + 2], [k.x0 - 2, k.y1 + 2]], 0.04, Wd.kerb);
      let col = sp ? (k.kind === 'park' ? Wd.park : Wd.school) : Wd.block;
      if (heatB && !sp && heatB[k.id].n) col = heatColor(skin, heatB[k.id].mean);
      this.#flat([[k.x0, k.y0], [k.x1, k.y0], [k.x1, k.y1], [k.x0, k.y1]], 0.06, col);
      if (sp) this.#trees(k, Wd, k.kind === 'park' ? 9 : 4);
    }
    // heat rings: a halo on the ground around a building, in its risk colour
    // (the quake reveal shows pre-event risk this way, even under rubble)
    if (S.ring) for (const b of d.buildings) {
      const col = S.ring[b.id];
      if (col) this.#flat([[b.x0 - 2.6, b.y0 - 2.6], [b.x1 + 2.6, b.y0 - 2.6], [b.x1 + 2.6, b.y1 + 2.6], [b.x0 - 2.6, b.y1 + 2.6]], 0.07, col);
    }
    // closures and water
    if (S.outcome && !S.hideOutcome) {
      for (const id of S.outcome.flooded) this.#edgeRect(d.edges[id], 0.08, Wd.water, 1.15, 0.85);
      for (const id of S.outcome.blocked) if (!S.outcome.flooded.has(id)) this.#edgeRect(d.edges[id], 0.09, Wd.rubble, 0.9);
    }

    // ---- buildings as primitives, painter-sorted
    const prims = buildPrims(S);
    for (const p of prims) {
      const b = p.box;
      const [, , Z] = P((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, (b[4] + b[5]) / 2);
      p.z = Z;
    }
    prims.sort((a, b) => b.z - a.z);
    ctx.lineJoin = 'round';
    for (const p of prims) p.cap ? this.#cap(p) : this.#box(p);

    // ---- overlays
    if (S.outcome && !S.hideOutcome) for (const id of S.outcome.blocked) this.#blockMark(d.edges[id], Wd);
    if (S.overlay) S.overlay(this, ctx, S);
  }

  #flat(pts, z, col) {
    const ctx = this.ctx, q = [];
    for (const [x, y] of pts) { const s = this.P(x, y, z); if (s[2] <= NEAR) return; q.push(s); }
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.moveTo(q[0][0], q[0][1]);
    for (let i = 1; i < q.length; i++) ctx.lineTo(q[i][0], q[i][1]);
    ctx.closePath(); ctx.fill();
  }
  #edgeRect(ed, z, col, wk = 1, alpha = 1) {
    const a = this.d0(ed.a), b = this.d0(ed.b), hw = (ed.w * wk) / 2;
    const ctx = this.ctx;
    ctx.globalAlpha = alpha;
    if (a.y === b.y) this.#flat([[a.x - hw, a.y - hw], [b.x + hw, a.y - hw], [b.x + hw, a.y + hw], [a.x - hw, a.y + hw]], z, col);
    else this.#flat([[a.x - hw, a.y - hw], [a.x + hw, a.y - hw], [a.x + hw, b.y + hw], [a.x - hw, b.y + hw]], z, col);
    ctx.globalAlpha = 1;
  }
  d0(id) { return this._d.nodes[id]; }
  #blockMark(ed, Wd) {
    const a = this.d0(ed.a), b = this.d0(ed.b);
    const [x, y, Z] = this.P((a.x + b.x) / 2, (a.y + b.y) / 2, 0.5);
    if (Z <= NEAR) return;
    drawBarrier(this.ctx, x, y, Math.max(0.75, Math.min(1.1, 900 / Z * 0.075)), Wd.blocked);
  }
  #trees(k, Wd, n) {
    const ctx = this.ctx;
    for (let i = 0; i < n; i++) {
      const fx = ((i * 37) % 10) / 10, fy = ((i * 53 + 3) % 10) / 10;
      const x = k.x0 + 8 + fx * (k.x1 - k.x0 - 16), y = k.y0 + 8 + fy * (k.y1 - k.y0 - 16);
      const [sx, sy, Z] = this.P(x, y, 4);
      if (Z <= NEAR) continue;
      const r = (4.5 * 1.15 * this.A.h) / Z;
      ctx.fillStyle = Wd.tree; ctx.beginPath(); ctx.arc(sx, sy, r, 0, 7); ctx.fill();
    }
  }
  #poly(q, col, bid, edge) {
    const ctx = this.ctx;
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.moveTo(q[0][0], q[0][1]);
    for (let i = 1; i < q.length; i++) ctx.lineTo(q[i][0], q[i][1]);
    ctx.closePath(); ctx.fill();
    if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = 0.75; ctx.stroke(); }
    this.faces.push({ p: q, bid });
  }
  #box(p) {
    const [x0, y0, x1, y1, z0, z1] = p.box, B = this.B, P = this.P;
    const c = (x, y, z) => P(x, y, z);
    const faces = [];
    if (B.ey < y0) faces.push(['s', [c(x0, y0, z0), c(x1, y0, z0), c(x1, y0, z1), c(x0, y0, z1)]]);
    if (B.ey > y1) faces.push(['n', [c(x1, y1, z0), c(x0, y1, z0), c(x0, y1, z1), c(x1, y1, z1)]]);
    if (B.ex < x0) faces.push(['w', [c(x0, y1, z0), c(x0, y0, z0), c(x0, y0, z1), c(x0, y1, z1)]]);
    if (B.ex > x1) faces.push(['e', [c(x1, y0, z0), c(x1, y1, z0), c(x1, y1, z1), c(x1, y0, z1)]]);
    if (B.ez > z1) faces.push(['top', [c(x0, y0, z1), c(x1, y0, z1), c(x1, y1, z1), c(x0, y1, z1)]]);
    for (const [k, q] of faces) {
      if (q.some((s) => s[2] <= NEAR)) continue;
      this.#poly(q, shade(k === 'top' && p.roofCol ? p.roofCol : p.col, SHADE[k]), p.bid, p.edge);
      if (k !== 'top' && p.win) this.#windows(p, k, q);
    }
  }
  /** Window bands on facades, a few strokes per storey: scale and legibility. */
  #windows(p, k, q) {
    const ctx = this.ctx, n = p.win;
    const [a, b, c2, d2] = q;    // bottom-left, bottom-right, top-right, top-left
    const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (span < 10) return;
    ctx.strokeStyle = p.winCol; ctx.lineWidth = Math.max(0.8, Math.min(2.2, span / 40));
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const t = (i + 0.55) / n;
      const lx = a[0] + (d2[0] - a[0]) * t, ly = a[1] + (d2[1] - a[1]) * t;
      const rx = b[0] + (c2[0] - b[0]) * t, ry = b[1] + (c2[1] - b[1]) * t;
      ctx.moveTo(lx + (rx - lx) * 0.12, ly + (ry - ly) * 0.12);
      ctx.lineTo(lx + (rx - lx) * 0.88, ly + (ry - ly) * 0.88);
    }
    ctx.stroke();
  }
  #cap(p) {
    const [x0, y0, x1, y1, z0, z1] = p.box, P = this.P, B = this.B;
    const ax = (x0 + x1) / 2, ay = (y0 + y1) / 2;
    const apex = P(ax, ay, z1);
    const tri = [
      ['s', [x0, y0], [x1, y0], [0, -1]], ['e', [x1, y0], [x1, y1], [1, 0]],
      ['n', [x1, y1], [x0, y1], [0, 1]], ['w', [x0, y1], [x0, y0], [-1, 0]]
    ];
    const h = z1 - z0;
    for (const [k, a, b, nrm] of tri) {
      // facing test: eye relative to the face plane through the base edge and apex
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      const hor = Math.abs(nrm[0] ? ax - mx : ay - my);
      const nx = nrm[0] * h, ny = nrm[1] * h, nz = hor;
      if ((B.ex - mx) * nx + (B.ey - my) * ny + (B.ez - z0) * nz <= 0) continue;
      const q = [P(a[0], a[1], z0), P(b[0], b[1], z0), apex];
      if (q.some((s) => s[2] <= NEAR)) continue;
      this.#poly(q, shade(p.col, SHADE[k] * 1.02), p.bid, p.edge);
    }
    if (p.dots) {
      const ctx = this.ctx; ctx.fillStyle = '#fff6ea';
      for (const [fx, fy] of [[0.3, 0.35], [0.62, 0.3], [0.45, 0.62]]) {
        const [sx, sy, Z] = P(x0 + (x1 - x0) * fx, y0 + (y1 - y0) * fy, z0 + h * 0.42);
        if (Z > NEAR) { ctx.beginPath(); ctx.arc(sx, sy, Math.max(1.2, (1.3 * 1.15 * this.A.h) / Z), 0, 7); ctx.fill(); }
      }
    }
  }
}

function inPoly(x, y, q) {
  let c = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++)
    if ((q[i][1] > y) !== (q[j][1] > y) && x < ((q[j][0] - q[i][0]) * (y - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) c = !c;
  return c;
}

/** Geometry for every building, from district + state + skin. */
export function buildPrims(S) {
  const { d, skin } = S, Wd = skin.world, out = [];
  const collapsed = S.outcome && S.showCollapse ? S.outcome.collapsed : null;
  const edge = Wd.edge;
  for (const b of d.buildings) {
    const bid = b.id;
    if (collapsed && collapsed.has(bid)) {
      out.push({ box: [b.x0 + 1, b.y0 + 1, b.x1 - 1, b.y1 - 1, 0, 2.2], col: Wd.rubble, bid, edge });
      const w = b.x1 - b.x0;
      out.push({ box: [b.x0 + w * 0.2, b.y0 + 3, b.x0 + w * 0.55, b.y1 - 4, 2.2, 4.5], col: Wd.rubble, bid, edge });
      continue;
    }
    let wall = skin.wall(b);
    if (S.tint && S.tint[bid]) wall = S.tint[bid];
    const floors = b.storeys;
    const winCol = skin.id === 'grove' ? 'rgba(70,40,20,.35)' : 'rgba(40,50,62,.28)';
    if (b.soft) {
      const fy0 = b.front === 's' ? b.y0 + 2.2 : b.y0, fy1 = b.front === 's' ? b.y1 : b.y1 - 2.2;
      out.push({ box: [b.x0 + 0.6, fy0, b.x1 - 0.6, fy1, 0, b.gf], col: Wd.void, bid, edge });
      const fy = b.front === 's' ? b.y0 : b.y1 - 0.9;
      const n = Math.max(2, Math.round((b.x1 - b.x0) / 9));
      for (let i = 0; i <= n; i++) {
        const x = b.x0 + ((b.x1 - b.x0 - 0.9) * i) / n;
        out.push({ box: [x, fy, x + 0.9, fy + 0.9, 0, b.gf], col: Wd.col, bid });
      }
      out.push({ box: [b.x0, b.y0, b.x1, b.y1, b.gf, b.hBase], col: wall, bid, edge, win: floors - 1, winCol });
    } else {
      out.push({ box: [b.x0, b.y0, b.x1, b.y1, 0, b.hBase], col: wall, bid, edge, win: floors, winCol });
    }
    if (b.use === 'hospital') {
      const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, z = b.hBase;
      out.push({ box: [cx - 7, cy - 2, cx + 7, cy + 2, z, z + 0.3], col: Wd.cross, bid });
      out.push({ box: [cx - 2, cy - 7, cx + 2, cy + 7, z, z + 0.3], col: Wd.cross, bid });
    }
    if (b.added) out.push({ box: addedBox(b).box, col: Wd.added, bid, edge, win: 1, winCol });
    if (b.tank) out.push({ box: tankBox(b, 0), col: Wd.tank, bid, edge });
    if (S.changeOn && S.change && S.change.bid === bid) out.push({ box: tankBox(b, 1), col: Wd.tank, bid, edge });
    if (b.parapet) {
      const y0 = b.front === 's' ? b.y0 - 0.3 : b.y1 - 0.5, y1 = y0 + 0.8;
      out.push({ box: [b.x0 + 0.5, y0, b.x1 - 0.5, y1, b.h, b.h + 2.2], col: Wd.sign, bid, edge });
    }
    const roof = skin.roof(b);
    if (roof) {
      const top = b.added ? addedBox(b).box : [b.x0, b.y0, b.x1, b.y1, 0, b.hBase];
      const ex = 1.2, w = top[2] - top[0], dd = top[3] - top[1];
      const h = roof.dots ? Math.min(4, 0.28 * Math.min(w, dd)) : Math.min(7, 0.45 * Math.min(w, dd));
      const rc = (S.tint && S.tint['r' + bid]) || roof.color;
      if (!b.tank && !b.parapet) out.push({ cap: true, box: [top[0] - ex, top[1] - ex, top[2] + ex, top[3] + ex, top[5], top[5] + h], col: rc, bid, edge, dots: roof.dots });
    }
  }
  return out;
}
