#!/usr/bin/env node
// Decode a Brace game log (P033: "confirm this in the logs of this game play").
//
//   node scripts/brace-log-inspect.mjs <file>        a "Copy my last game" JSON, or a raw base64 log
//   pbpaste | node scripts/brace-log-inspect.mjs     the same from stdin
//
// Replays the log on the shared sim (apps/brace/src/game.js), so what it prints
// is what the game computed: per Spot round the level, the types asked, new and
// taught so far, the targets found and missed by type; at the quake, which
// types had been taught, every failed building's features (spotted / missed /
// new, i.e. never taught) with its true risk and band, the braced buildings by
// band, and what the outcome queued for teaching next.
import { readFileSync } from 'node:fs';
import { replay } from '../apps/brace/src/game.js';
import { revealModel } from '../apps/brace/src/reveal.js';
import { decode, fromB64 } from '../apps/brace/src/tele.js';
import { CLASSES } from '../apps/brace/src/config.js';
import { FLAG_AT } from '../apps/brace/src/risk.js';

const NAMES = ['roof mass', 'added storey', 'soft storey', 'parapet/sign', 'pounding'];
const names = (m) => NAMES.filter((_, c) => m & (1 << c)).join(', ') || '-';
const raw = (process.argv[2] ? readFileSync(process.argv[2], 'utf8') : readFileSync(0, 'utf8')).trim();
if (!raw) { console.error('usage: node scripts/brace-log-inspect.mjs <file>   (or pipe the JSON / base64 log on stdin)'); process.exit(2); }
let dump = null, b64 = raw;
if (raw.startsWith('{')) {
  dump = JSON.parse(raw);
  b64 = dump.log || (dump.summary && dump.summary.log);
  if (!b64) { console.error('no "log" in that JSON: play to the quake first, then Copy my last game'); process.exit(1); }
}
const bytes = fromB64(b64.replace(/\s+/g, ''));
const { head } = decode(bytes);
const g = replay(bytes);
const out = [];
out.push(`Brace log v${head.ver} · seed ${g.seed} (#${g.seed.toString(16)}) · ${g.hazard} · ${g.log.length} events · stage reached: ${g.stage}`);
if (dump) out.push(`build when copied: ${dump.build || '?'} · build when saved: ${dump.savedBuild || '?'} · saved ${dump.savedAt || '?'}`);
if (!g.rounds.length) out.push('Spot: one open hunt (no adaptive rounds): all five types asked at once.');
let taught = g.rounds.length ? g.rounds[0].skill.intro : 31;
if (g.rounds.length) out.push(`Taught before this game: ${names(taught)}${g.rounds[0].skill.due ? ` · queued: ${names(g.rounds[0].skill.due)}` : ''}`);
for (const R of g.rounds) {
  taught |= R.cfg.cats | R.cfg.news;
  const rep = g.roundReport(R.i);
  const by = (pred) => { const m = new Map(); for (const t of rep.targets.filter(pred)) m.set(t.cls, (m.get(t.cls) || 0) + 1); return [...m].map(([c, n]) => `${NAMES[c]} ×${n}`).join(', ') || '-'; };
  out.push(`Round ${R.i + 1}: level ${R.cfg.level} · asked ${names(R.cfg.cats)} · new ${names(R.cfg.news)} · taught so far ${names(taught)}`);
  out.push(`  targets ${rep.targets.length}: found ${by((t) => t.at >= 0)} · missed ${by((t) => t.at < 0)} · ended: ${R.why || 'open'}${R.ext.length ? ` · extra: ${R.ext.map((e) => ['', '+30 s', 'keep looking', 'show me'][e.mode]).join(', ')}` : ''}`);
}
const m = revealModel(g);
if (!m) out.push('No quake in this log yet.');
else {
  out.push(`Quake: ${m.failed.length} failed, ${m.held.length} braced held, ${m.blocked.length} streets closed · types taught at the quake: ${names(m.taught)}`);
  for (const c of m.cards) {
    if (c.kind === 'failed') {
      const b = c.b;
      out.push(`  Building ${b.bid} FAILED · true risk ${b.risk}/100 (${b.band}; flag at ${FLAG_AT}) · as you knew it ${b.known}${b.braced ? ' · was braced' : ''}`);
      for (const f of b.feats) out.push(`    ${NAMES[f.cls].padEnd(13)} +${String(f.pts).padStart(2)}  ${f.spotted ? 'spotted' : f.taught ? 'MISSED (taught)' : 'new: not taught yet'}${f.change ? ' (seen by new imagery)' : ''}`);
    }
    if (c.kind === 'held') for (const b of c.list) out.push(`  Building ${b.bid} braced and HELD · true risk ${b.risk} (${b.band})${b.band === 'high' ? ' · a correct brace' : ''}`);
  }
  out.push(`  Queued to teach next: ${names(m.teach)}`);
}
if (g.evac) out.push(`Evacuation: ${g.evac.evac}/${g.evac.total} safe${g.tries.length ? ` · ${g.tries.length} practice redraw(s)` : ''}`);
if (g.triage) out.push(`Dispatch: ${g.dispatches.map((x) => x.score).join(' → ')} of best ${g.best.score} points`);
if (dump && dump.skill) out.push(`Skill now: level ${dump.skill.level} · taught ${(dump.skill.taught || []).join(', ') || '-'} · queued ${(dump.skill.queued || []).join(', ') || '-'}`);
void CLASSES;
console.log(out.join('\n'));
