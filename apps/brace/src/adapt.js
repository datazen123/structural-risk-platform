// Onboarding and adaptive difficulty for the Spot stage. Pure, integer-only,
// deterministic: no DOM, no clock, no Math.random, no float in the skill math.
//
//   nextRoundConfig(skill, seed)  -> what the next round asks for (abstract)
//   planRound(d, cfg, found, seed) -> which features are the targets, and where to look
//   updateSkill(skill, report)    -> the skill estimate after a round
//
// Both 2D (apps/brace) and HD (apps/brace-hd) clients can call these. Each
// round's config and the skill snapshot it came from are written into the
// event log (EV.ROUND), so a session replays exactly and every adaptation
// decision can be re-derived offline. Design: apps/brace/docs/design-onboarding-dda.md
import { generate, hash } from './district.js';
import { basis, project, NEAR, clampView } from './cam.js';

/** Order risk types are taught in: clearest first (see the design doc).
 *  2 soft storey, 3 parapet/sign, 0 roof mass, 1 added storey, 4 pounding. */
export const INTRO_ORDER = [2, 3, 0, 1, 4];

/** Tuning table, one row per level 1..5. targets/radius/distract at 255 = "everything". */
export const LEVELS = [
  { targets: 3, radius: 40, distract: 1, timer: 45, idle: 6, wrong: 2, hints: 3, mix: 1 },
  { targets: 4, radius: 60, distract: 2, timer: 50, idle: 8, wrong: 2, hints: 2, mix: 2 },
  { targets: 5, radius: 85, distract: 4, timer: 55, idle: 10, wrong: 3, hints: 2, mix: 3 },
  { targets: 6, radius: 120, distract: 8, timer: 60, idle: 15, wrong: 3, hints: 1, mix: 4 },
  { targets: 255, radius: 255, distract: 255, timer: 90, idle: 20, wrong: 4, hints: 1, mix: 5 }
];
/** Mean rating (over taught types) needed to be at level L (index L-1). */
export const LEVEL_AT = [0, 58, 76, 94, 112];
/** Round difficulty on the rating scale. */
export const roundDifficulty = (level) => 20 + 20 * level;
const GATE_ONE = 50;       // every taught type at least this -> teach one more
const GATE_TWO = 76;       // ...at least this and the last round was fast -> teach two
const DROP_BAND = 16;      // hysteresis before a level goes down

const lim = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const maskOf = (list) => list.reduce((m, c) => m | (1 << c), 0);
export const listOf = (mask) => INTRO_ORDER.filter((c) => mask & (1 << c));

/**
 * Skill state. r: rating per risk type (class id order), 0..255, Elo-style.
 * n: observations per type. intro: bitmask of taught types. pace: how the last
 * round went (0 struggled, 1 fine, 2 fast). assist: 0..3, extra help after struggle.
 * due: bitmask of untaught types queued to be taught next (P033: a building
 * failed from a type the player had not been taught yet).
 * @typedef {{v:number,level:number,intro:number,rounds:number,assist:number,pace:number,due:number,r:number[],n:number[]}} Skill
 */
/** @returns {Skill} */
export function newSkill() {
  return { v: 1, level: 1, intro: 0, rounds: 0, assist: 0, pace: 0, due: 0, r: [0, 0, 0, 0, 0], n: [0, 0, 0, 0, 0] };
}
/** Queue untaught types to be introduced next (P033; revealModel().teach).
 *  Already taught types are ignored. Pure. @param {Skill} s @param {number} mask */
export function queueTeach(s, mask) {
  const due = ((s.due | 0) | mask) & ~s.intro & 31;
  return due === (s.due | 0) ? s : { ...s, due };
}

/**
 * @typedef {{n:number,level:number,cats:number,news:number,targets:number,radius:number,
 *   distract:number,timer:number,idle:number,wrong:number,hints:number}} RoundCfg
 *   cats/news: bitmasks of active / newly taught types. timer, idle in seconds.
 *   wrong: auto-hint after this many wrong taps. hints: auto-hints allowed.
 */
/** @param {Skill} s @param {number} seed @returns {RoundCfg} */
export function nextRoundConfig(s, seed) {
  const L = lim(s.level | 0, 1, 5), T = LEVELS[L - 1];
  const taught = INTRO_ORDER.filter((c) => s.intro & (1 << c));
  // queued types (a failure the player could not have known about) jump the line
  const due = (s.due | 0) & ~s.intro;
  const pending = [...INTRO_ORDER.filter((c) => !(s.intro & (1 << c)) && due & (1 << c)), ...INTRO_ORDER.filter((c) => !(s.intro & (1 << c)) && !(due & (1 << c)))];
  let nNew = 1;
  if (taught.length) {
    const lo = Math.min(...taught.map((c) => s.r[c]));
    nNew = lo >= GATE_TWO && s.pace === 2 ? 2 : lo >= GATE_ONE && s.pace >= 1 ? 1 : 0;
    if (due && !nNew) nNew = 1;       // a queued type is taught even before the gate opens
  }
  const news = pending.slice(0, nNew);
  // spaced practice: mix in the weakest taught types (seeded tie-break)
  const learned = taught.slice().sort((a, b) => s.r[a] - s.r[b] || (hash(seed, a) % 97) - (hash(seed, b) % 97) || a - b);
  const mixed = learned.slice(0, T.mix);
  const tutorial = !taught.length;
  const assist = lim(s.assist | 0, 0, 3);
  return {
    n: lim(s.rounds | 0, 0, 255), level: L,
    cats: maskOf([...news, ...mixed]), news: maskOf(news),
    targets: tutorial ? 3 : T.targets === 255 ? 255 : Math.max(2, T.targets - assist),
    radius: T.radius, distract: T.distract,
    timer: T.timer + 10 * assist,
    idle: Math.max(4, T.idle - 2 * assist),
    wrong: T.wrong, hints: T.hints + assist
  };
}

/**
 * Pick the round's targets in a district: unfound features of the active
 * types, clustered so one camera frame holds them, each new type present
 * (two of it where possible: one is flashed as the hint, one is found
 * unaided), fewest off-target features in the frame. Soft storeys are only
 * visible from their open side, so a round's soft storeys share one front.
 * Returns null when the district cannot host the round.
 * @param {import('./district.js').District} d @param {RoundCfg} cfg @param {Set<number>} found @param {number} seed
 * @returns {null | {targets:number[], focus:{tx:number,ty:number,yaw:number,R:number}, distractors:number}}
 */
export function planRound(d, cfg, found, seed) {
  const cats = listOf(cfg.cats), news = listOf(cfg.news);
  const pool = d.features.filter((f) => !f.change && !found.has(f.id) && cats.includes(f.cls));
  if (!pool.length || news.some((c) => !pool.some((f) => f.cls === c))) return null;
  const front = (f) => d.buildings[f.bid].front;
  const yawFor = (pick) => {
    const ff = pick.filter((f) => f.cls === 2 || f.cls === 3).map(front);
    const n = ff.filter((x) => x === 'n').length;
    return n * 2 > ff.length ? Math.round((Math.PI + 0.45) * 1000) / 1000 : 0.45;
  };
  if (cfg.targets >= 255) {
    const X = d.cols * d.P, Y = d.rows * d.P;
    return { targets: pool.map((f) => f.id), focus: { tx: X / 2, ty: Y / 2, yaw: 0.55, R: Math.round(Math.hypot(X, Y) / 2) }, distractors: 0 };
  }
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  let best = null;
  const anchors = pool.filter((f) => (news.length ? news.includes(f.cls) : true));
  for (const a of anchors) for (const fr of ['s', 'n']) {
    if (a.cls === 2 && front(a) !== fr) continue;
    const ok = pool.filter((f) => f.cls !== 2 || front(f) === fr);
    const byD = ok.slice().sort((p, q) => dist(p, a) - dist(q, a) || p.id - q.id);
    const pick = [a];
    for (const c of news) for (const f of byD.filter((x) => x.cls === c).slice(0, 2)) if (!pick.includes(f)) pick.push(f);
    if (news.some((c) => !pick.some((f) => f.cls === c))) continue;
    for (const f of byD) { if (pick.length >= cfg.targets) break; if (!pick.includes(f)) pick.push(f); }
    while (pick.length > cfg.targets) pick.pop();
    // try every prefix: two close targets can beat three spread across the district
    for (let k = Math.min(2, pick.length); k <= pick.length; k++) {
      const sub = pick.slice(0, k);
      if (news.some((c) => !sub.some((f) => f.cls === c))) continue;
      const cx = sub.reduce((s, f) => s + f.x, 0) / k, cy = sub.reduce((s, f) => s + f.y, 0) / k;
      const span = Math.max(...sub.map((f) => Math.hypot(f.x - cx, f.y - cy)));
      const distractors = d.features.filter((f) => !f.change && !sub.includes(f) && !found.has(f.id) && Math.hypot(f.x - cx, f.y - cy) <= span + 12).length;
      // in the tutorial a tight frame beats one more target (a missing one costs
      // ~30 m of span); after it, the round should be as big as the config asks
      const cost = Math.round(span * 3) + (cfg.cats === cfg.news ? 150 : 240) * Math.max(0, cfg.targets - k) +
        1000 * Math.max(0, Math.min(2, cfg.targets) - k) +
        25 * Math.max(0, distractors - cfg.distract) + 4 * Math.max(0, Math.round(span) - cfg.radius) + (hash(seed, a.id * 2 + (fr === 'n' ? 1 : 0)) % 16);
      if (!best || cost < best.cost) best = { cost, pick: sub, cx, cy, span, distractors };
    }
  }
  // a review round with a single target teaches nothing: let the caller move on
  if (!best || (best.pick.length < Math.min(2, cfg.targets) && !news.length)) return null;
  const { pick, cx, cy, span } = best;
  return { targets: pick.map((f) => f.id), focus: { tx: Math.round(cx * 10) / 10, ty: Math.round(cy * 10) / 10, yaw: yawFor(pick), R: Math.max(28, Math.round(span + 14)) },
    distractors: best.distractors };
}

/** A camera that frames a round's focus circle in a view of the given aspect. */
export function frameCam(focus, aspect, pitch = 0.95, margin = 0.06) {
  const { tx, ty, yaw, R } = focus;
  const pts = [];
  for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; pts.push([tx + R * Math.cos(a), ty + R * Math.sin(a), 0], [tx + R * Math.cos(a), ty + R * Math.sin(a), 18]); }
  let lo = 40, hi = 1600;
  for (let k = 0; k < 36; k++) {
    const mid = (lo + hi) / 2, B = basis({ tx, ty, yaw, pitch, dist: mid });
    const ok = pts.every(([x, y, z]) => { const [u, v, Z] = project(B, aspect, x, y, z);
      return Z > NEAR && u > margin && u < 1 - margin && v > margin && v < 1 - margin; });
    if (ok) hi = mid; else lo = mid;
  }
  return { tx, ty, yaw, pitch, dist: hi };
}

/** "Show me" (P032): a camera that looks straight at one feature from its
 *  building's street front (a soft storey reads only from the open side), close
 *  enough to tap it. Both clients fly here; a unit test checks every feature of
 *  200 districts is tappable from it, so every round can reach 100%. */
export function showCam(d, fid, aspect) {
  const f = d.features[fid], b = d.buildings[f.bid];
  const yaw = b.front === 'n' ? Math.round((Math.PI + 0.3) * 1000) / 1000 : 0.3;
  return clampView(frameCam({ tx: f.x, ty: f.y, yaw, R: 26 }, aspect, f.cls === 2 ? 0.74 : 0.9));
}

/** "What it looked like before" (P033): two or three cameras on one
 *  building, standing, from its street front, a corner and above. Pure, so
 *  both clients draw the same views. */
export function beforeCams(d, bid, aspect) {
  const b = d.buildings[bid], tx = (b.x0 + b.x1) / 2, ty = (b.y0 + b.y1) / 2;
  const R = Math.max(14, Math.hypot(b.x1 - b.x0, b.y1 - b.y0) / 2 + 6);
  const y0 = b.front === 'n' ? Math.PI : 0;
  return [[y0, 0.55], [y0 + 0.85, 0.75], [y0 - 0.6, 1.15]].map(([yaw, pitch]) => {
    const c = frameCam({ tx, ty, yaw: Math.round(yaw * 1000) / 1000, R }, aspect, pitch, 0.04);
    return { ...c, dist: Math.max(30, c.dist) };
  });
}

/** Per-round seed, so planning tie-breaks differ round to round but replay exactly. */
export const roundSeed = (seed, i) => hash(seed >>> 0, 1000 + i);

/** First seed at or after `seed` whose district can host the tutorial round
 *  in a close frame (two or more soft storeys on one side of a street, within
 *  TUTORIAL_R metres of their centre) inside the 20 s first-timer budget.
 *  About half of generated districts do. */
export const TUTORIAL_R = 60;
export function tutorialSeed(seed) {
  const cfg = nextRoundConfig(newSkill(), 0);
  for (let k = 0; k < 64; k++) {
    const s = (seed + k) >>> 0, p = planRound(generate(s), cfg, new Set(), roundSeed(s, 0));
    if (p && p.targets.length >= 2 && p.focus.R <= TUTORIAL_R && firstTimerSeconds(cfg, p, generate(s)) <= 20) return s;
  }
  return seed >>> 0;
}

/**
 * What a round tells us, derived from the event log by Game.roundReport().
 * Times are deciseconds since the round began; at -1 = not found.
 * @typedef {{cfg:RoundCfg, dur:number, why:string, autoHints:number,
 *   targets:{fid:number,cls:number,at:number,hinted:boolean}[],
 *   extra:{cls:number,at:number}[], wrong:{cls:number,at:number}[]}} RoundReport
 */
/**
 * How much a find made after the round's timer tells the skill model (P032),
 * by EXTEND mode: score is the Elo outcome (0..100), shift halves the step size
 * per unit (1 = half weight, 2 = quarter). An in-time unaided find scores
 * findScore(gap) at full weight; a hinted in-time find 60 at half weight; a
 * target never found 0 at full weight.
 *   1 extra 30 s:   45 at half weight    (found, but needed more time)
 *   2 keep looking: 40 at quarter weight (untimed practice: barely evidence)
 *   3 show me:       0 at full weight    (the game found it: the miss it was)
 * So a round finished with help never rates higher than finishing it alone,
 * and "show me" never rates higher than letting the timer run out.
 */
export const EVIDENCE = [null, { score: 45, shift: 1 }, { score: 40, shift: 2 }, { score: 0, shift: 0 }];
/** Outcome 0..100 for an unaided find after `gap` deciseconds of search. */
export const findScore = (gap) => lim(100 - Math.trunc(((gap - 40) * 50) / 160), 50, 100);

/** Elo-style update per observation, then level with hysteresis.
 *  @param {Skill} s @param {RoundReport} rep @returns {Skill} */
export function updateSkill(s, rep) {
  const o = { ...s, r: s.r.slice(), n: s.n.slice() };
  const cfg = rep.cfg, taughtBefore = INTRO_ORDER.filter((c) => o.intro & (1 << c));
  const meanBefore = taughtBefore.length ? Math.trunc(taughtBefore.reduce((a, c) => a + o.r[c], 0) / taughtBefore.length) : 0;
  for (const c of listOf(cfg.news)) if (!(o.intro & (1 << c))) {
    o.intro |= 1 << c;
    o.due = (o.due | 0) & ~(1 << c);
    o.r[c] = Math.max(50, meanBefore - 16);      // some transfer from the other types
  }
  const D = roundDifficulty(cfg.level);
  // shift: 0 full weight, 1 half, 2 quarter
  const see = (c, score, shift) => {
    const E = lim(50 + ((o.r[c] - D) >> 1), 5, 95);
    let K = o.n[c] < 4 ? 40 : 24;
    K >>= shift;
    o.r[c] = lim(o.r[c] + Math.trunc((K * (score - E)) / 100), 0, 255);
    o.n[c] = Math.min(255, o.n[c] + 1);
  };
  // finds in time order; each find's search time is the gap since the previous one.
  // Finds after the round's timer (P032) are weaker evidence (EVIDENCE, documented
  // in docs/design-onboarding-dda.md): extra time and practice count a little, at
  // reduced weight; a find the game showed counts as the miss it was.
  const finds = [...rep.targets.filter((x) => x.at >= 0), ...rep.extra.map((x) => ({ ...x, hinted: false, fid: -1 }))]
    .sort((a, b) => a.at - b.at || a.cls - b.cls);
  let prev = 0, gaps = 0, unaided = 0, hinted = 0;
  for (const f of finds) {
    const gap = f.at - prev; prev = f.at;
    const m = f.mode | 0;
    if (m) { const E = EVIDENCE[m]; see(f.cls, E.score, E.shift); continue; }
    if (f.hinted) { hinted++; see(f.cls, 60, 1); continue; }   // shown first: weak, half-weight evidence
    unaided++; gaps += gap;
    see(f.cls, findScore(gap), 0);
  }
  for (const t of rep.targets) if (t.at < 0) see(t.cls, 0, 0);          // misses
  for (const w of rep.wrong) see(w.cls, 0, 1);                           // wrong taps
  const nT = rep.targets.length, foundT = rep.targets.filter((x) => x.at >= 0 && !(x.mode | 0)).length;
  const fast = foundT === nT && rep.autoHints === 0 && rep.wrong.length === 0 && unaided > 0 && gaps <= 50 * unaided;
  const fine = unaided * 6 + hinted * 3 >= nT * 4 && rep.wrong.length <= nT;
  o.pace = fast ? 2 : fine ? 1 : 0;
  o.assist = o.pace === 0 ? Math.min(3, o.assist + 1) : o.pace === 2 || rep.autoHints === 0 ? Math.max(0, o.assist - 1) : o.assist;
  const taught = INTRO_ORDER.filter((c) => o.intro & (1 << c));
  const S = Math.trunc(taught.reduce((a, c) => a + o.r[c], 0) / Math.max(1, taught.length));
  let target = 1;
  for (let L = 2; L <= 5; L++) if (S >= LEVEL_AT[L - 1]) target = L;
  target = Math.min(target, taught.length + 1, taught.length === 5 ? 5 : 4);
  if (target > o.level && o.pace >= 1) o.level++;
  else if (target < o.level && S < LEVEL_AT[o.level - 1] - DROP_BAND) o.level--;
  o.rounds = Math.min(255, o.rounds + 1);
  return o;
}

// ---------------------------------------------------------------- bytes (event log)
export const CFG_KEYS = ['n', 'level', 'cats', 'news', 'targets', 'radius', 'distract', 'timer', 'idle', 'wrong', 'hints'];
/** ROUND payload: 11 config bytes + 15 skill bytes. The pace byte carries the
 *  queued types too (P033, log v4): pace in bits 0-1, due in bits 2-6. Older
 *  logs have pace <= 2 there, so due reads 0. */
export function roundBytes(cfg, s) {
  return [...CFG_KEYS.map((k) => cfg[k] & 255), s.level, s.intro, s.rounds, s.assist, (s.pace & 3) | (((s.due | 0) & 31) << 2), ...s.r, ...s.n].map((v) => lim(v | 0, 0, 255));
}
/** @returns {{cfg:RoundCfg, skill:Skill}} */
export function fromRoundBytes(p) {
  const cfg = /** @type {RoundCfg} */ ({});
  CFG_KEYS.forEach((k, i) => { cfg[k] = p[i]; });
  const q = p.slice(CFG_KEYS.length);
  return { cfg, skill: { v: 1, level: q[0], intro: q[1], rounds: q[2], assist: q[3], pace: q[4] & 3, due: (q[4] >> 2) & 31, r: [...q.slice(5, 10)], n: [...q.slice(10, 15)] } };
}

// ---------------------------------------------------------------- persistence
/** Parse a stored skill; anything malformed gives a fresh one. */
export function loadSkill(str) {
  try {
    const o = JSON.parse(str || '');
    const byte = (v) => Number.isInteger(v) && v >= 0 && v <= 255;
    if (o && o.v === 1 && Array.isArray(o.r) && o.r.length === 5 && o.r.every(byte) && Array.isArray(o.n) && o.n.length === 5 && o.n.every(byte) &&
      o.level >= 1 && o.level <= 5 && [o.intro, o.rounds, o.assist, o.pace].every(byte))
      return { v: 1, level: o.level, intro: o.intro & 31, rounds: o.rounds, assist: Math.min(3, o.assist), pace: Math.min(2, o.pace),
        due: Number.isInteger(o.due) ? o.due & 31 & ~o.intro : 0, r: o.r.slice(), n: o.n.slice() };
  } catch { /* fall through */ }
  return newSkill();
}
export const saveSkill = (s) => JSON.stringify(s);

/**
 * Tuning model of a first-time player, used to size the tutorial (an
 * assumption to replace with playtest data, not a measurement): 3 s to read
 * the coach line in a tutorial, 1.2 s per flash, 2 s to tap a flashed target, otherwise 3.5 s + 1 s per 25 m of frame
 * radius + 1 s per off-target feature in frame (up to 6). Returns seconds.
 */
export function firstTimerSeconds(cfg, plan, d) {
  const news = listOf(cfg.news), flashed = new Set();
  for (const c of news) { const fid = plan.targets.find((x) => d.features[x].cls === c); if (fid != null) flashed.add(fid); }
  let t = 1.2 * flashed.size + (cfg.cats === cfg.news && !cfg.n ? 3 : 0);
  for (const fid of plan.targets) t += flashed.has(fid) ? 2 : 3.5 + plan.focus.R / 25 + Math.min(6, plan.distractors);
  return Math.round(t * 10) / 10;
}
