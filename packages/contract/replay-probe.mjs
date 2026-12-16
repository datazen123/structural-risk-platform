// S02 replay-fidelity probe. Measures the claim ADR-002 rests on: that
// (level seed, recorded input stream) reproduces a run exactly.
//
// It plays a synthetic run on the unmodified reference sim, records it through
// the unmodified Tap, replays the Tap's stream into a fresh sim, and compares
// state bit-for-bit every tick. Two recording disciplines are measured:
//
//   live    - what apps/game/src/main.js did before 2026-12-16: the sim steps
//             on the raw analogue input, the Tap records a 5-bit quantised copy.
//   qfirst  - the input is quantised first and the sim steps on exactly what
//             is recorded (this file's own quantiser).
//   shipped - the clients' actual per-tick path, tele.js recordStep(), which
//             both apps/game and apps/game3d call since 2026-12-16.
//
//   node packages/contract/replay-probe.mjs
import { Level } from '../../apps/game/src/level.js';
import { Sim } from '../../apps/game/src/sim.js';
import { Tap, recordStep } from '../../apps/game/src/tele.js';
import { mulberry32 } from '../../apps/game/src/rng.js';

const Q = 15;
const q = (v) => Math.max(-Q, Math.min(Q, Math.round(v * Q)));
const deq = (u) => ({ thrust: q(u.thrust) / Q, strafe: q(u.strafe) / Q,
                      lift: q(u.lift) / Q, yaw: q(u.yaw) / Q });

/** Human-ish analogue input: held intents with drifting, non-grid values. */
export function* synthInput(seed, ticks) {
  const r = mulberry32(seed ^ 0x5eed);
  let u = { thrust: 0, strafe: 0, lift: 0, yaw: 0 }, hold = 0;
  for (let i = 0; i < ticks; i++) {
    if (hold-- <= 0) {
      hold = 10 + Math.floor(r() * 50);
      u = { thrust: r() * 2 - 1, strafe: (r() * 2 - 1) * 0.6,
            lift: r() < 0.03 ? (r() < 0.5 ? 1 : -1) : 0, yaw: (r() * 2 - 1) * 0.8 };
    }
    // small per-tick drift, as a real thumb produces
    yield { ...u, thrust: u.thrust + (r() - 0.5) * 0.02, yaw: u.yaw + (r() - 0.5) * 0.02 };
  }
}

const f64 = new Float64Array(1), u8 = new Uint8Array(f64.buffer);
/** FNV-1a over the IEEE-754 bits of the sim's continuous state. */
export function stateDigest(sim, h = 0x811c9dc5) {
  for (const v of [sim.p.x, sim.p.y, sim.p.z, sim.v.x, sim.v.y, sim.yaw,
                   sim.yawV, sim.battery, sim.dist, sim.impact, sim.hits, sim.found]) {
    f64[0] = v;
    for (const b of u8) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  }
  return h;
}

/** Replay a Tap's run-length stream into a fresh sim; per-tick digests. */
export function replay(seed, runs) {
  const sim = new Sim(new Level(seed)), out = [];
  for (const [n, t, s, l, y] of runs) {
    const u = { thrust: t / Q, strafe: s / Q, lift: l / Q, yaw: y / Q };
    for (let i = 0; i < n && !sim.over; i++) { sim.step(u); out.push(stateDigest(sim)); }
  }
  return { sim, out };
}

export function probe(seed, ticks, mode) {
  const sim = new Sim(new Level(seed)), tap = new Tap(seed), live = [];
  for (const raw of synthInput(seed, ticks)) {
    if (sim.over) break;
    if (mode === 'shipped') recordStep(sim, tap, raw);
    else { const u = mode === 'qfirst' ? deq(raw) : raw; tap.push(u); sim.step(u); }
    live.push(stateDigest(sim));
  }
  const rp = replay(seed, tap.runs);
  let first = -1;
  for (let i = 0; i < live.length; i++) if (live[i] !== rp.out[i]) { first = i; break; }
  return {
    mode, seed, ticks: live.length, wireBytes: tap.bytes(),
    firstDivergentTick: first,
    endPosError: Math.hypot(sim.p.x - rp.sim.p.x, sim.p.y - rp.sim.p.y, sim.p.z - rp.sim.p.z),
    outcome: [sim.over, rp.sim.over], found: [sim.found, rp.sim.found],
    hits: [sim.hits, rp.sim.hits], digest: live.at(-1) >>> 0,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const seeds = Array.from({ length: 20 }, (_, i) => (i + 1) * 7919);
  for (const mode of ['live', 'qfirst', 'shipped']) {
    const rs = seeds.map((s) => probe(s, 60 * 180, mode));
    const div = rs.filter((r) => r.firstDivergentTick >= 0);
    const errs = rs.map((r) => r.endPosError).sort((a, b) => a - b);
    const mism = rs.filter((r) => r.outcome[0] !== r.outcome[1] || r.found[0] !== r.found[1] || r.hits[0] !== r.hits[1]);
    console.log(`${mode}: ${div.length}/${rs.length} runs diverge; ` +
      `median first divergent tick ${div.length ? div.map(r => r.firstDivergentTick).sort((a, b) => a - b)[div.length >> 1] : '-'}; ` +
      `end-position error median ${errs[errs.length >> 1].toFixed(3)} max ${errs.at(-1).toFixed(3)} cells; ` +
      `outcome/found/hits mismatch in ${mism.length}/${rs.length}; ` +
      `wire bytes max ${Math.max(...rs.map(r => r.wireBytes))}`);
  }
  console.log('golden digest (qfirst, seed 7919, node ' + process.version + '):',
    probe(7919, 60 * 180, 'qfirst').digest.toString(16));
}
