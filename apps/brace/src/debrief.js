// Debriefs as data (P032: "show the correct, ideal route ... pointing at what
// they should've done"). Pure: reads only sim state, so both clients draw the
// same debrief from the same log, and a replay rebuilds it exactly.
//
//   routeDebrief(g)  -> per neighbourhood: the player's route, the ideal one,
//                       people safe each way, and the first corner where they
//                       part (with a one-word reason)
//   triageDebrief(g) -> the optimum closest to the player's dispatch and the
//                       exact list of groups/trucks that should have gone elsewhere
import { edgeBetween } from './district.js';
import { simulate } from './evac.js';
import { REQUIRES, evaluate } from './triage.js';

/** Cue at the divergence point. Labels are short on purpose (ux-principles.md). */
export const CUE = {
  ideal: 'Ideal route!', good: 'As good as ideal', start: 'Start here',
  turn: 'Turn here', narrow: 'Narrow = slow', full: 'Space full', same: 'Same as ideal'
};

export const sameRoute = (a, b) => !!a && !!b && a.space === b.space && a.nodes.length === b.nodes.length && a.nodes.every((n, i) => n === b.nodes[i]);

/**
 * One neighbourhood's comparison.
 * @param {import('./district.js').District} d
 * @param {import('./evac.js').Route|null} mine @param {import('./evac.js').Route} best
 * @param {number} you people safe with the player's plan @param {number} ideal with the ideal plan
 * @param {number[]} fill open-space fill with the player's route (and the ideal elsewhere)
 * @returns {{cue:keyof CUE, at:number, k:number, mineNext:number, bestNext:number, full:number, room:number}}
 *   at: the corner (node id) to point at, -1 none; k: index into both routes where they part;
 *   full: for cue 'full', the open space that was full (the player's), else -1; room: the
 *   ideal route's space, which had room (P033: point the tag at the full space itself)
 */
export function divergence(d, mine, best, you, ideal, fill) {
  const none = { full: -1, room: -1 };
  if (!mine) return { cue: 'start', at: best ? best.nodes[0] : -1, k: 0, mineNext: -1, bestNext: best && best.nodes.length > 1 ? best.nodes[1] : -1, ...none };
  if (sameRoute(mine, best)) return { cue: 'ideal', at: -1, k: -1, mineNext: -1, bestNext: -1, ...none };
  if (you >= ideal) return { cue: 'good', at: -1, k: -1, mineNext: -1, bestNext: -1, ...none };
  let k = 1;
  while (k < mine.nodes.length && k < best.nodes.length && mine.nodes[k] === best.nodes[k]) k++;
  const at = mine.nodes[k - 1], mineNext = mine.nodes[k] ?? -1, bestNext = best.nodes[k] ?? -1;
  const capOf = (a, b) => { const e = a >= 0 && b >= 0 ? edgeBetween(d, a, b) : -1; return e >= 0 ? d.edges[e].cap : 0; };
  let cue = 'turn';
  if (mineNext >= 0 && bestNext >= 0 && capOf(at, mineNext) < capOf(at, bestNext)) cue = 'narrow';
  else if (mine.space !== best.space && fill[mine.space] >= d.spaces[mine.space].cap) cue = 'full';
  return { cue, at, k, mineNext, bestNext, full: cue === 'full' ? mine.space : -1, room: cue === 'full' ? best.space : -1 };
}

/** People safe in total when one neighbourhood uses `rt` and every other one
 *  its ideal route: what that one choice costs everyone (routes share streets
 *  and open spaces, so a per-neighbourhood count alone would mislead). */
export function withOne(g, hood, rt) {
  const id = g.ideal(), plan = id.routes.slice();
  plan[hood] = rt || null;
  return simulate(g.d, g.outcome.blocked, plan.filter(Boolean));
}
/**
 * The route debrief, after Evacuate. Uses the ideal plan from g.ideal().
 * Per neighbourhood, `you` is everyone safe with the player's route there and
 * the ideal routes elsewhere; `ideal` is everyone safe with the ideal plan.
 * @param {import('./game.js').Game} g
 */
export function routeDebrief(g) {
  if (!g.evac) return null;
  const d = g.d, id = g.ideal(), e = g.evac, ideal = id.res.evac;
  const hoods = d.hoods.map((h) => {
    const mine = g.routes[h.id] || null, best = id.routes[h.id];
    const r = withOne(g, h.id, mine), you = r.evac;
    const tries = g.tries.filter((x) => x.hood === h.id);
    const last = tries[tries.length - 1];
    const dv = divergence(d, mine, best, you, ideal, r.fill);
    return { hood: h.id, pop: h.pop, mine, best, you, ideal, ...dv, hoodFill: r.fill.slice(),
      tries: tries.length, tryEvac: last ? last.evac : -1, trySame: !!last && sameRoute(last.rt, best), tryIdeal: !!last && (sameRoute(last.rt, best) || last.evac >= ideal),
      tryCue: last ? divergence(d, last.rt, best, last.evac, ideal, withOne(g, h.id, last.rt).fill) : null };
  });
  // open-space fill with the player's plan and with the ideal one: the debrief's
  // space labels say which plan each number is (P033)
  return { you: e.evac, ideal: id.res.evac, total: e.total, hoods, fill: e.fill.slice(), idealFill: id.res.fill.slice(),
    matched: hoods.every((x) => x.cue === 'ideal' || x.cue === 'good') };
}

/**
 * The dispatch debrief, after Dispatch: every token whose destination differs
 * from the optimum closest to the player's plan (g.best, solved with the
 * player's plan as the tie-break), and why at a glance.
 * @param {import('./game.js').Game} g
 */
export function triageDebrief(g) {
  if (!g.triage) return null;
  const sc = g.sc, best = g.best, rows = g.triage.rows;
  const moves = [];
  sc.tokens.forEach((t, i) => {
    const from = g.assign[i] ?? -1, to = best.assign[i] ?? -1;
    if (from === to) return;
    const row = rows[i];
    // why it should move: what went wrong where it went (or that it could do more elsewhere)
    const why = row.why === 'ok' ? (t.kind === 'truck' ? 'better' : 'bed') : row.why;
    moves.push({ tok: i, kind: t.kind, type: t.type, from, to, why,
      need: t.kind === 'truck' ? t.type : (REQUIRES[t.type] || null), pts: row.pts });
  });
  return { you: g.triage.score, best: best.score, moves, assign: best.assign.slice() };
}

/**
 * Dispatch "Here" (P033): after the player moves one misplaced token in the
 * debrief, which one to point at next: the unmoved one that raises the score
 * most with the moves made so far (ties: list order), so every tap shows
 * progress where it can. -1 when all are moved.
 * @param {any} sc @param {number[]} assign the player's plan @param {{tok:number,to:number}[]} moves @param {Set<number>} fixed
 */
export function nextFix(sc, assign, moves, fixed) {
  const plan = assign.slice();
  for (const k of fixed) plan[moves[k].tok] = moves[k].to;
  const now = evaluate(sc, plan).score;
  let best = -1, gain = -Infinity;
  moves.forEach((x, k) => {
    if (fixed.has(k)) return;
    const p = plan.slice(); p[x.tok] = x.to;
    const g = evaluate(sc, p).score - now;
    if (g > gain) { gain = g; best = k; }
  });
  return best;
}
