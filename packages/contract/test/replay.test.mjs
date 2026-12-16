// S02: the recorded input stream must replay the run bit-exactly (ADR-002).
//   node --test packages/contract/test/replay.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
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

// Documents the defect in the shipped clients: main.js steps the sim on raw
// input but records a quantised copy, so replay diverges. Flip to a passing
// test once S03 quantises before stepping.
test.todo('shipped clients (live mode) replay bit-exactly');
