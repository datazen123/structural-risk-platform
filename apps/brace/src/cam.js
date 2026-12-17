// Orbit camera, perspective projection and quantisation: all pure functions.
//
// The renderer draws with these, and the game resolves taps with them. A tap
// is quantised FIRST (camera to 6 bytes, tap point to 2) and then resolved from
// the quantised values, so what the telemetry records is exactly what the game
// scored - the same rule as Rubble Run's recordStep (ADR-002 R5). Screen
// coordinates are normalised: u across the width, v down the height, 0..1.

/** @typedef {{tx:number,ty:number,yaw:number,pitch:number,dist:number}} Cam */
export const FOCAL = 1.15;          // focal length as a fraction of screen height
export const NEAR = 2;
const PI2 = Math.PI * 2;
const P0 = 0.35, P1 = 1.45;          // pitch range, radians
const D0 = 40, D1 = 900;             // distance range, metres (log scale)
const X0 = -20, XS = 340;            // target range, metres (district + margin)

/** Basis for a camera: eye, right, up, forward. */
export function basis(c) {
  const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw), sp = Math.sin(c.pitch), cp = Math.cos(c.pitch);
  return {
    ex: c.tx - sy * cp * c.dist, ey: c.ty - cy * cp * c.dist, ez: sp * c.dist,
    rx: cy, ry: -sy,
    ux: sy * sp, uy: cy * sp, uz: cp,
    fx: sy * cp, fy: cy * cp, fz: -sp
  };
}
/** Project a world point. Returns [u, v, depth]; depth <= NEAR means behind. */
export function project(B, aspect, x, y, z) {
  const vx = x - B.ex, vy = y - B.ey, vz = z - B.ez;
  const X = vx * B.rx + vy * B.ry;
  const Y = vx * B.ux + vy * B.uy + vz * B.uz;
  const Z = vx * B.fx + vy * B.fy + vz * B.fz;
  if (Z <= NEAR) return [0, 0, Z];
  return [0.5 + (X * FOCAL) / (Z * aspect), 0.5 - (Y * FOCAL) / Z, Z];
}

const clampB = (v) => Math.max(0, Math.min(255, Math.round(v)));
/** Camera + aspect -> 6 bytes. */
export function quantCam(c, aspect) {
  const yaw = ((c.yaw % PI2) + PI2) % PI2;
  return [
    clampB((yaw / PI2) * 256) & 255,
    clampB(((c.pitch - P0) / (P1 - P0)) * 255),
    clampB((Math.log(c.dist / D0) / Math.log(D1 / D0)) * 255),
    clampB(((c.tx - X0) / XS) * 255),
    clampB(((c.ty - X0) / XS) * 255),
    clampB(aspect * 100) || 1
  ];
}
/** 6 bytes -> camera and aspect. */
export function dequantCam(q) {
  return {
    cam: { yaw: (q[0] / 256) * PI2, pitch: P0 + (q[1] / 255) * (P1 - P0),
      dist: D0 * Math.exp((q[2] / 255) * Math.log(D1 / D0)),
      tx: X0 + (q[3] / 255) * XS, ty: X0 + (q[4] / 255) * XS },
    aspect: Math.max(1, q[5]) / 100
  };
}
export const quantTap = (u, v) => [clampB(u * 255), clampB(v * 255)];
export const LIMITS = { P0, P1, D0, D1, X0, XS };

export const TAP_R = 0.06;          // feature hit radius, fraction of screen height
export const BLD_R = 0.11;

/**
 * Resolve a quantised tap. Prefers, within reach: an unfound feature of the
 * chosen class, then an already-found one of that class, then any feature
 * (a wrong-class label), then the nearest building. Returns fid -1 if none.
 * @param {import('./district.js').District} d @param {number[]} q6 @param {number} su @param {number} sv
 * @param {number} cls @param {Set<number>} found
 */
export function resolveTap(d, q6, su, sv, cls, found) {
  const { cam, aspect } = dequantCam(q6);
  const B = basis(cam);
  const u = su / 255, v = sv / 255;
  let best = null;
  for (const f of d.features) {
    if (f.change) continue;
    const [fu, fv, z] = project(B, aspect, f.x, f.y, f.z);
    if (z <= NEAR) continue;
    const dist = Math.hypot((fu - u) * aspect, fv - v);
    if (dist > TAP_R) continue;
    const rank = f.cls === cls ? (found.has(f.id) ? 1 : 0) : 2;
    if (!best || rank < best.rank || (rank === best.rank && dist < best.dist)) best = { rank, dist, f };
  }
  if (best) return { fid: best.f.id, bid: best.f.bid };
  let bb = -1, bd = BLD_R;
  for (const b of d.buildings) {
    const [bu, bv, z] = project(B, aspect, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.h * 0.6);
    if (z <= NEAR) continue;
    const dist = Math.hypot((bu - u) * aspect, bv - v);
    if (dist < bd) { bd = dist; bb = b.id; }
  }
  return { fid: -1, bid: bb };
}

/** Keep a camera inside what the controls allow (and the log can encode). */
export function clampView(c) {
  c.pitch = Math.max(P0 + 0.25, Math.min(P1 - 0.05, c.pitch));
  c.dist = Math.max(D0 + 10, Math.min(D1 - 50, c.dist));
  c.tx = Math.max(X0 + 5, Math.min(X0 + XS - 5, c.tx));
  c.ty = Math.max(X0 + 5, Math.min(X0 + XS - 5, c.ty));
  return c;
}
