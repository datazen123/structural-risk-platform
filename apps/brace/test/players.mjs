// Synthetic players for the adaptive Spot rounds. They drive the real Game
// through quantised events, exactly as the client does, so the skill model
// sees what a real session would log. Used by logic.test.mjs and for tuning.
import { Game } from '../src/game.js';
import { EV } from '../src/tele.js';
import { quantCam, dequantCam, basis, project } from '../src/cam.js';
import { nextRoundConfig, updateSkill, roundBytes, frameCam, roundSeed, listOf, newSkill, tutorialSeed } from '../src/adapt.js';

/** Player profiles. gap: deciseconds to find each target unaided. */
export const PLAYERS = {
  expert:  { gap: 22, wrong: 0, miss: 0, waitHints: false },
  average: { gap: 75, wrong: 0.5, miss: 0, waitHints: false },
  novice:  { gap: 170, wrong: 2, miss: 0.5, waitHints: true }
};

const ASPECT = 0.56;
/** Tap position (quantised) of a feature under a round's camera. */
function tapOf(q, f) {
  const { cam, aspect } = dequantCam(q), B = basis(cam);
  const [u, v] = project(B, aspect, f.x, f.y, f.z);
  return [Math.max(0, Math.min(255, Math.round(u * 255))), Math.max(0, Math.min(255, Math.round(v * 255)))];
}

/**
 * Play one round. Returns the new skill. `t` is the running session clock (ds),
 * passed in and out through state.t.
 */
export function playRound(g, skill, P, state) {
  const cfg = nextRoundConfig(skill, roundSeed(g.seed, g.rounds.length));
  const R = g.apply([EV.ROUND, state.t, ...roundBytes(cfg, skill)]);
  if (!R) return null;
  const q = quantCam(frameCam(R.focus, ASPECT), ASPECT);
  // the client flashes one target of each new type at round start
  for (const c of listOf(cfg.news)) {
    const fid = R.targets.find((x) => g.d.features[x].cls === c);
    if (fid != null) g.apply([EV.HINT, state.t, fid, 0]);
  }
  const flashed = new Set(R.hints.map((h) => h.fid));
  let k = 0, autoHints = 0;
  const order = [...R.targets].sort((a, b) => (flashed.has(b) ? 1 : 0) - (flashed.has(a) ? 1 : 0));
  for (const fid of order) {
    k++;
    if (state.t - R.t0 > cfg.timer * 10) break;
    const f = g.d.features[fid];
    // a player who cannot see it taps empty ground, then the client hints
    const wrongs = Math.floor(P.wrong + ((k * 7) % 10) / 10 * (P.wrong % 1 ? 1 : 0));
    for (let w = 0; w < wrongs; w++) { state.t += 15; g.apply([EV.LABEL, state.t, f.cls, 3, 3, ...q]); }
    let hinted = flashed.has(fid);
    if (!hinted && P.waitHints && autoHints < cfg.hints) {
      state.t += Math.min(cfg.idle * 10, P.gap);
      if (g.apply([EV.HINT, state.t, fid, wrongs >= cfg.wrong ? 2 : 1])) { autoHints++; hinted = true; }
    }
    if (!hinted && P.miss && (k % Math.round(1 / P.miss)) === 0) continue;   // gives up on this one
    state.t += hinted ? 20 : P.gap;
    const [su, sv] = tapOf(q, f);
    g.apply([EV.LABEL, state.t, f.cls, su, sv, ...q]);
  }
  if (g.inRound) { state.t = Math.max(state.t, R.t0 + cfg.timer * 10); g.apply([EV.END_ROUND, state.t, 1]); }
  state.t += 30;
  return updateSkill(skill, g.roundReport());
}

/** Play n rounds across fresh districts as needed; returns the trace. */
export function session(kind, seed, n, skill = newSkill()) {
  const P = PLAYERS[kind], trace = [];
  let g = new Game(tutorialSeed(seed)), state = { t: 0 }, s = skill;
  for (let i = 0; i < n; i++) {
    const cfg = nextRoundConfig(s, roundSeed(g.seed, g.rounds.length));
    let s2 = playRound(g, s, P, state);
    if (!s2) { g = new Game((g.seed + 7919) >>> 0); state = { t: 0 }; s2 = playRound(g, s, P, state); }
    if (!s2) break;
    trace.push({ cfg, report: g.roundReport(), before: s, after: s2, game: g });
    s = s2;
  }
  return { trace, skill: s };
}

// `node apps/brace/test/players.mjs` prints a tuning report (scripts/test.sh runs it).
if (import.meta.url === `file://${process.argv[1]}`) {
  const { generate } = await import('../src/district.js');
  const { planRound: plan, firstTimerSeconds } = await import('../src/adapt.js');
  const secs = [];
  for (let i = 0; i < 200; i++) {
    const s = tutorialSeed((i * 2654435761) >>> 0), d = generate(s), cfg = nextRoundConfig(newSkill(), 0);
    secs.push(firstTimerSeconds(cfg, plan(d, cfg, new Set(), roundSeed(s, 0)), d));
  }
  secs.sort((a, b) => a - b);
  console.log(`   tutorial, modelled first-timer over 200 districts: median ${secs[100]} s, max ${secs[199]} s (budget <= 20 s)`);
  if (secs[199] > 20) { console.log('   FAIL: tutorial over 20 s'); process.exit(1); }
  for (const kind of ['expert', 'average', 'novice']) {
    const { trace } = session(kind, 12345, 6);
    console.log(`   ${kind.padEnd(7)} levels by round: ${trace.map((x) => x.cfg.level).join(' ')}  · types taught: ${trace.map((x) => listOf(x.after.intro).length).join(' ')}  · auto-hints allowed: ${trace.map((x) => x.cfg.hints).join(' ')}`);
  }
}
