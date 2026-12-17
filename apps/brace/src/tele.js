// Compact on-device event log (the Rubble Run Tap idea, applied to labels).
//
// Every player action that changes game state is one small integer event. The
// client quantises first (camera, tap point, time) and the game resolves the
// quantised event, so the log replays to the identical result. Binary layout:
//   header  'B' 'R' ver flags seed:u32le skin:u8          (9 bytes)
//   event   kind:u8 t:u16le payload:u8*                   (payload by kind)
// t is deciseconds since the session began. A full session is a few hundred
// bytes. It never leaves the device unless the player exports it.
import { generate, CLS } from './district.js';
import { dequantCam, basis, project } from './cam.js';
import { CLASSES, NAME } from './config.js';

export const VER = 4;            // 1: adds ROUND, HINT, END_ROUND (v0.2.0); 2: adds REVEAL (v0.3.0); 3: adds ROUTE_TRY, DEBRIEF, REDO, EXTEND (v0.4.0);
                                 // 4: DEBRIEF what 5, queued types in the ROUND skill's pace byte (v0.5.0). Older logs still decode
export const EV = { LABEL: 1, END_SPOT: 2, ACK: 3, BRACE: 4, QUAKE: 5, ROUTE: 6, CLEAR: 7, EVAC: 8, ASSIGN: 9, DISPATCH: 10,
  ROUND: 11, HINT: 12, END_ROUND: 13, REVEAL: 14, ROUTE_TRY: 15, DEBRIEF: 16, REDO: 17, EXTEND: 18 };
/** Fixed payload length by kind; ROUTE is variable (hood, space, n, nodes...). */
//  11 ROUND = round config (11 bytes) + skill snapshot (15 bytes), see adapt.js
//  12 HINT = fid, why (0 flash for a new type, 1 idle, 2 wrong taps); 13 END_ROUND = why (1 timeout, 2 player)
//  14 REVEAL = bid (254: the overview card, 255: the braced-and-held card): the player viewed that quake-reveal card (no state change)
//  15 ROUTE_TRY = hood, space, n, node*n (variable, like ROUTE): a practice redraw after the route debrief; never changes the score
//  16 DEBRIEF = what (0 route overview, 1 route card, 2 dispatch overview, 3 dispatch card, 4 "show best" replay,
//      5 "Here": the player moved misplaced token `index` to its best place in the debrief; practice, the score stands), index
//  17 REDO = re-open the dispatch to try again with hints (the first dispatch's score stands)
//  18 EXTEND = mode (1 +30 s, 2 keep looking: untimed practice, 3 show me): the Spot round goes on past its timer
const LEN = { 1: 9, 2: 0, 3: 0, 4: 1, 5: 0, 7: 1, 8: 0, 9: 2, 10: 0, 11: 26, 12: 2, 13: 1, 14: 1, 16: 2, 17: 0, 18: 1 };

/** @param {{seed:number,hazard:string,skin:number}} h @param {number[][]} events */
export function encode(h, events) {
  const out = [66, 82, VER, h.hazard === 'flood' ? 1 : 0,
    h.seed & 255, (h.seed >>> 8) & 255, (h.seed >>> 16) & 255, (h.seed >>> 24) & 255, h.skin & 255];
  for (const ev of events) {
    const [k, t, ...p] = ev;
    const tt = Math.max(0, Math.min(65535, t | 0));
    out.push(k, tt & 255, tt >> 8, ...p.map((v) => v & 255));
  }
  return Uint8Array.from(out);
}
/** @param {Uint8Array} b */
export function decode(b) {
  if (b[0] !== 66 || b[1] !== 82) throw new Error('not a ' + NAME + ' log');
  const head = { ver: b[2], hazard: b[3] & 1 ? 'flood' : 'quake',
    seed: (b[4] | (b[5] << 8) | (b[6] << 16) | (b[7] << 24)) >>> 0, skin: b[8] };
  const events = [];
  let i = 9;
  while (i < b.length) {
    const k = b[i], t = b[i + 1] | (b[i + 2] << 8);
    i += 3;
    let n = LEN[k];
    if (k === EV.ROUTE || k === EV.ROUTE_TRY) n = 3 + b[i + 2];
    if (n == null) throw new Error('bad event ' + k);
    events.push([k, t, ...b.subarray(i, i + n)]);
    i += n;
  }
  return { head, events };
}
/**
 * "Copy my last game" (P033: "confirm this in the logs"): everything needed to
 * check what a play taught and what the reveal showed, as JSON. Decode it
 * offline with scripts/brace-log-inspect.mjs. No personal data: a seed, the
 * event log, the skill estimate.
 * @param {{summary:any, log:string, at?:string, build?:string}|null} last @param {any} skill @param {string} build
 */
export function gameDump(last, skill, build) {
  const names = (m) => CLASSES.filter((c) => (m | 0) & (1 << c.id)).map((c) => c.key);
  const s = last && last.summary;
  return {
    kind: 'brace.game.v1', build, savedBuild: (last && last.build) || null, savedAt: (last && last.at) || null,
    rounds: s && s.rounds ? s.rounds.map((r, i) => ({ round: i + 1, level: r.level, asked: names(r.cats), new: names(r.news), taught: names(r.taught ?? r.cats), targets: r.targets.length, found: r.found ?? null, why: r.why })) : [],
    taughtAtQuake: s && s.taught != null ? names(s.taught) : null, teachNext: s && s.teachNext ? names(s.teachNext) : [],
    skill: skill ? { ...skill, taught: names(skill.intro), queued: names(skill.due) } : null,
    summary: s || null, log: (last && last.log) || null,
    decode: 'node scripts/brace-log-inspect.mjs <this file>'
  };
}
export const toB64 = (u8) => { let s = ''; for (const c of u8) s += String.fromCharCode(c); return btoa(s); };
export const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/**
 * COCO-style label set for the district. Each distinct quantised camera is an
 * "image" (a synthetic render, described by its pose; no pixels are stored),
 * each LABEL event an annotation in that image's 1000-px-high frame.
 * SYNTHETIC DEMO LABELS from a game. Not real imagery and not training data.
 * @param {import('./game.js').Game} g
 */
export function cocoExport(g) {
  const d = g.d, images = [], imgKey = new Map(), annotations = [];
  for (const l of g.labels) {
    const key = l.cam.join(',');
    if (!imgKey.has(key)) {
      const { cam, aspect } = dequantCam(l.cam);
      const H = 1000, W = Math.round(1000 * aspect);
      imgKey.set(key, images.length + 1);
      images.push({ id: images.length + 1, width: W, height: H, file_name: null,
        synthetic_render: { district_seed: d.seed, camera_q: l.cam,
          camera: { yaw: +cam.yaw.toFixed(4), pitch: +cam.pitch.toFixed(4), dist: +cam.dist.toFixed(2), target: [+cam.tx.toFixed(2), +cam.ty.toFixed(2)] } } });
    }
    const id = imgKey.get(key);
    const { cam, aspect } = dequantCam(l.cam);
    const W = Math.round(1000 * aspect), H = 1000;
    const ann = { id: annotations.length + 1, image_id: id, category_id: l.cls + 1,
      point: [Math.round((l.su / 255) * W), Math.round((l.sv / 255) * H)],
      t_s: l.t / 10, building_id: l.bid, result: l.result, synthetic: true,
      hinted: !!l.hinted };   // the game showed this feature first: weight it lower as training signal
    // found after the round's timer (P032): extra time, untimed practice, or a "show me" reveal
    if (l.mode) { ann.assist = ['', 'extra_time', 'practice', 'shown'][l.mode]; ann.practice = l.mode >= 2; }
    if (l.fid >= 0) {
      const f = d.features[l.fid], B = basis(cam);
      const xs = [], ys = [];
      for (const dx of [-2, 2]) for (const dy of [-2, 2]) for (const dz of [-1.6, 1.6]) {
        const [u, v, z] = project(B, aspect, f.x + dx, f.y + dy, f.z + dz);
        if (z > 0) { xs.push(u * W); ys.push(v * H); }
      }
      if (xs.length) {
        const x0 = Math.min(...xs), y0 = Math.min(...ys);
        ann.bbox = [Math.round(x0), Math.round(y0), Math.round(Math.max(...xs) - x0), Math.round(Math.max(...ys) - y0)];
      }
      ann.feature_id = l.fid; ann.true_category_id = f.cls + 1;
      ann.world = [f.x, f.y, f.z];
    }
    annotations.push(ann);
  }
  return {
    info: { description: `Synthetic demo labels from ${NAME}, a game. The district, its buildings and every feature are procedurally generated; no real place or imagery is involved. Stored only on this device.`,
      version: 'brace.labels.v0', synthetic: true, district_format: d.format, district_seed: d.seed,
      note: 'Designed so labels like these could one day help train models that screen buildings, with consent. They do not do so today.' },
    categories: CLASSES.map((c) => ({ id: c.id + 1, name: c.key, supercategory: 'seismic_screening_feature', gem: c.gem, fema_p154_item: c.p154 })),
    images, annotations,
    ground_truth: d.features.filter((f) => !f.change).map((f) => ({ feature_id: f.id, building_id: f.bid, category_id: f.cls + 1, world: [f.x, f.y, f.z] }))
  };
}
