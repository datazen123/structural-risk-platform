// S02: the recorded input stream must replay the run bit-exactly (ADR-002).
//   node --test packages/contract/test/replay.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { probe } from '../replay-probe.mjs';

const seeds = Array.from({ length: 20 }, (_, i) => (i + 1) * 7919);

test('quantise-first recording replays bit-exactly for 3-minute runs', () => {
  for (const s of seeds) {
    const r = probe(s, 60 * 180, 'qfirst');
    assert.equal(r.firstDivergentTick, -1, `seed ${s} diverged at tick ${r.firstDivergentTick}`);
  }
});

test('recorded stream stays inside the 8 KB wire budget (C1)', () => {
  for (const s of seeds) assert.ok(probe(s, 60 * 180, 'qfirst').wireBytes < 8192);
});

// The shipped clients' per-tick path (tele.js recordStep). Until 2026-12-16
// main.js and main3d.js stepped the sim on raw input but recorded a quantised
// copy, and 20/20 runs diverged from tick 0. This is now a real test.
test('shipped clients (recordStep path) replay bit-exactly', () => {
  for (const s of seeds) {
    const r = probe(s, 60 * 180, 'shipped');
    assert.equal(r.firstDivergentTick, -1, `seed ${s} diverged at tick ${r.firstDivergentTick}`);
    assert.deepEqual(r.outcome, [r.outcome[0], r.outcome[0]]);
  }
});

test('shipped path is the same as quantise-first, tick for tick', () => {
  for (const s of seeds.slice(0, 5))
    assert.equal(probe(s, 60 * 180, 'shipped').digest, probe(s, 60 * 180, 'qfirst').digest);
});

// Guards the clients themselves: they must go through recordStep and never
// step the sim or push to the Tap on their own.
test('both shipped clients step the sim only through recordStep', () => {
  for (const f of ['apps/game/src/main.js', 'apps/game3d/src/main3d.js']) {
    const src = readFileSync(new URL('../../../' + f, import.meta.url), 'utf8')
      .replace(/\/\/.*$/gm, '');
    assert.match(src, /recordStep\(sim, tap, input\.read\(\)\)/, `${f} does not call recordStep`);
    assert.doesNotMatch(src, /sim\.step\(|tap\.push\(/, `${f} steps or records outside recordStep`);
  }
});

// Documents why the fix was needed: the old discipline still diverges.
test('raw-step / quantised-record discipline diverges (regression evidence)', () => {
  assert.ok(probe(7919, 60 * 30, 'live').firstDivergentTick >= 0);
});
