// Turns a voxel Level into the point cloud the 3D renderer draws.
// Built once per level, deterministically, and never mutated.
//
// Only *exposed* faces emit points - a voxel buried inside rubble is invisible
// and would cost frame time for nothing. Each point carries a surface class,
// because the hardest problem in this renderer is not speed, it is letting the
// player tell floor from ceiling from wall at a glance.
import { mulberry32 } from '../../game/src/rng.js';

export const WALL = 0, FLOOR = 1, CEIL = 2;
export const ZSCALE = 2.15;   // world units per storey - floors read as tall

/** @param {import('../../game/src/level.js').Level} L */
export function buildCloud(L) {
  const r = mulberry32(L.seed ^ 0x5f3a);
  const pts = [];                       // x, y, z(world), class
  const push = (x, y, z, c) => pts.push(x, y, z, c);

  // Iterate the AIR voxels, not the solid ones, and emit points on every face
  // they share with something solid. Out-of-bounds counts as solid, which is
  // what puts a floor under storey 0 - generating faces from solid voxels
  // instead leaves the ground plane missing and the drone flying over nothing.
  for (let z = 0; z < L.D; z++)
    for (let y = 0; y < L.H; y++)
      for (let x = 0; x < L.W; x++) {
        if (L.get(x, y, z)) continue;              // only stand inside air
        const zb = z * ZSCALE, zt = (z + 1) * ZSCALE;

        if (L.get(x, y, z - 1))                    // floor under this air cell
          for (let i = 0; i < 5; i++) push(x + r(), y + r(), zb, FLOOR);

        if (L.get(x, y, z + 1))                    // ceiling over it
          for (let i = 0; i < 3; i++) push(x + r(), y + r(), zt, CEIL);

        for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          if (!L.get(x + dx, y + dy, z)) continue;
          const fx = x + 0.5 + dx * 0.5, fy = y + 0.5 + dy * 0.5;
          for (let i = 0; i < 5; i++) {
            const t = r() - 0.5;
            push(fx + (dy ? t : 0), fy + (dx ? t : 0), zb + r() * ZSCALE, WALL);
          }
        }
      }

  // Bucket by voxel column so the draw loop can skip whole regions instead of
  // testing every point every frame.
  const CELL = 4;
  const gw = Math.ceil(L.W / CELL), gh = Math.ceil(L.H / CELL);
  const grid = Array.from({ length: gw * gh }, () => []);
  for (let i = 0; i < pts.length; i += 4) {
    const gx = Math.min(gw - 1, (pts[i] / CELL) | 0);
    const gy = Math.min(gh - 1, (pts[i + 1] / CELL) | 0);
    grid[gy * gw + gx].push(pts[i], pts[i + 1], pts[i + 2], pts[i + 3]);
  }
  return { grid, gw, gh, CELL, count: pts.length / 4 };
}
