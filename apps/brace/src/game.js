// The game as a pure state machine: no DOM, no clock, no Math.random.
// Every state change goes through apply(event), which records the (already
// quantised) event. replay(bytes) rebuilds the identical game from the log.
// Stages: spot -> score -> route -> triage -> done.
// Spot runs either as one open hunt (v0.1, no ROUND events: what the HD client
// does today) or as a series of short adaptive rounds (EV.ROUND, v0.2): each
// round names its active risk types and targets; labels outside a round, or
// with a type the round has not unlocked, are refused.
import { generate } from './district.js';
import { resolveTap } from './cam.js';
import { scoreAll, truth, changeEvent, hazardOutcome } from './risk.js';
import { routeValid, simulate, idealRoutes } from './evac.js';
import { scenario, canPlace, evaluate, solve } from './triage.js';
import { EV, encode, decode } from './tele.js';
import { planRound, fromRoundBytes, roundSeed, listOf } from './adapt.js';
import { taughtMask, revealModel } from './reveal.js';

export const SPOT_SECONDS = 90;
export const BRACES = 3;

export class Game {
  /** @param {number} seed @param {{hazard?:'quake'|'flood', skin?:number}} [o] */
  constructor(seed, o = {}) {
    this.seed = seed >>> 0;
    this.hazard = o.hazard === 'flood' ? 'flood' : 'quake';
    this.skin = o.skin | 0;
    this.d = generate(this.seed);
    this.stage = 'spot';
    /** @type {number[][]} */ this.log = [];
    this.found = new Set();
    /** @type {{t:number,cls:number,su:number,sv:number,cam:number[],fid:number,bid:number,result:string}[]} */
    this.labels = [];
    this.change = null; this.changed = false;
    this.braced = new Set();
    this.outcome = null; this.routes = []; this.evac = null;
    this.sc = null; this.assign = []; this.triage = null; this.best = null;
    /** Adaptive spot rounds, in order; `round` is the current (or last) one. */
    this.rounds = []; this.round = null;
    /** quake-reveal cards viewed, in order: { t, bid } (255: the held card) */
    this.views = [];
    /** v0.4.0 debriefs (P032): practice redraws after Evacuate, dispatch attempts, debrief cards viewed */
    /** @type {{t:number,hood:number,rt:import('./evac.js').Route,evac:number,hoodEvac:number}[]} */ this.tries = [];
    /** @type {{t:number,score:number}[]} */ this.dispatches = [];
    /** @type {{t:number,what:number,i:number}[]} */ this.debriefs = [];
    this._ideal = null;
  }
  /** The ideal evacuation plan for this event, compared with the player's (computed once, after Evacuate). */
  ideal() {
    if (!this.evac) return null;
    if (!this._ideal) this._ideal = idealRoutes(this.d, this.outcome, this.routes);
    return this._ideal;
  }
  /** A round is open: started and not ended. */
  get inRound() { return !!this.round && this.round.end < 0; }

  /** Apply one event. Returns a result for UI feedback, or null if refused
   *  (a refused event is not recorded). */
  apply(ev) {
    // the log is bytes: anything that would not survive encoding is refused
    if (!ev.length || ev[1] < 0 || ev[1] > 65535 || ev.some((v, i) => i !== 1 && (v !== (v & 255)))) return null;
    const r = this.#apply(ev);
    if (r) this.log.push(ev.map((v) => v | 0));
    return r;
  }
  #apply(ev) {
    const [k, t] = ev, d = this.d;
    switch (k) {
      case EV.LABEL: {
        if (this.stage !== 'spot') return null;
        const [, , cls, su, sv, ...cam] = ev;
        if (cls < 0 || cls > 4 || cam.length !== 6) return null;
        const R = this.round;
        if (this.rounds.length && (!this.inRound || !listOf(R.cfg.cats).includes(cls))) return null;
        const { fid, bid } = resolveTap(d, cam, su, sv, cls, this.found);
        let result;
        if (fid < 0) result = 'none';
        else if (d.features[fid].cls !== cls) result = 'wrong';
        else if (this.found.has(fid)) result = 'repeat';
        else { result = 'hit'; this.found.add(fid); }
        const l = { t, cls, su, sv, cam, fid, bid, result };
        if (R) {
          l.round = R.i;
          l.hinted = fid >= 0 && R.hints.some((h) => h.fid === fid);
          if (R.mode) l.mode = R.mode;           // found after the timer: 1 extra time, 2 practice, 3 shown
          if (result === 'hit' && R.targets.every((x) => this.found.has(x))) { R.end = t; R.why = 'complete'; l.done = true; }
        }
        this.labels.push(l);
        return l;
      }
      case EV.ROUND: {
        if (this.stage !== 'spot' || this.inRound || ev.length !== 28) return null;
        const { cfg, skill } = fromRoundBytes(ev.slice(2));
        if (cfg.level < 1 || cfg.level > 5 || !cfg.cats) return null;
        const plan = planRound(d, cfg, this.found, roundSeed(this.seed, this.rounds.length));
        if (!plan) return null;
        this.round = { i: this.rounds.length, t0: t, end: -1, why: '', cfg, skill, ...plan, hints: [], ext: [], mode: 0 };
        this.rounds.push(this.round);
        return this.round;
      }
      case EV.HINT: {
        const R = this.round, fid = ev[2];
        if (this.stage !== 'spot' || !this.inRound || !R.targets.includes(fid) || this.found.has(fid)) return null;
        const h = { fid, t, why: ev[3] };
        R.hints.push(h);
        return h;
      }
      case EV.EXTEND: {
        // P032: the timer ran out (or the player asked to stop) with targets left;
        // the round goes on: 1 +30 s, 2 untimed practice, 3 "show me" (then HINT why 3, one by one)
        const mode = ev[2], R = this.round;
        if (this.stage !== 'spot' || !this.inRound || mode < 1 || mode > 3 || R.targets.every((x) => this.found.has(x))) return null;
        R.ext.push({ t, mode });
        R.mode = Math.max(R.mode, mode);
        return { mode };
      }
      case EV.END_ROUND:
        if (this.stage !== 'spot' || !this.inRound) return null;
        this.round.end = t; this.round.why = ev[2] === 1 ? 'timeout' : 'ended';
        return this.round;
      case EV.END_SPOT:
        if (this.stage !== 'spot') return null;
        if (this.inRound) { this.round.end = t; this.round.why = 'ended'; }
        this.stage = 'score';
        this.change = changeEvent(d);
        return { stage: 'score' };
      case EV.ACK: {
        if (this.stage !== 'score' || this.changed) return null;
        const before = this.scores()[this.change.bid].score;
        d.features.push(this.change);
        this.found.add(this.change.id);          // seen by the new imagery
        this.changed = true;
        return { bid: this.change.bid, before, after: this.scores()[this.change.bid].score };
      }
      case EV.BRACE: {
        if (this.stage !== 'score' || !this.changed) return null;
        const bid = ev[2];
        if (!d.buildings[bid] || d.buildings[bid].use === 'hospital') return null;
        if (this.braced.has(bid)) { this.braced.delete(bid); return { bid, on: false }; }
        if (this.braced.size >= BRACES) return null;
        this.braced.add(bid);
        return { bid, on: true };
      }
      case EV.QUAKE:
        if (this.stage !== 'score' || !this.changed) return null;
        this.outcome = hazardOutcome(d, this.braced, this.hazard);
        this.stage = 'route';
        this.routes = d.hoods.map(() => null);
        return this.outcome;
      case EV.REVEAL: {
        // a reveal card was viewed (P031): recorded for UX analytics, changes nothing.
        // payload: building id, 254 the overview card, 255 the braced-and-held card
        const bid = ev[2];
        if (this.stage !== 'route' || (bid < 254 && !d.buildings[bid])) return null;
        this.views.push({ t, bid });
        return { bid };
      }
      case EV.ROUTE: {
        if (this.stage !== 'route') return null;
        const [, , hood, space, n, ...nodes] = ev;
        const rt = { hood, space, nodes: nodes.slice(0, n) };
        if (!d.hoods[hood] || !routeValid(d, this.outcome.blocked, rt)) return null;
        this.routes[hood] = rt;
        return rt;
      }
      case EV.CLEAR:
        if (this.stage !== 'route' || !d.hoods[ev[2]]) return null;
        this.routes[ev[2]] = null;
        return { hood: ev[2] };
      case EV.EVAC:
        if (this.stage !== 'route') return null;
        this.evac = simulate(d, this.outcome.blocked, this.routes.filter(Boolean));
        this.stage = 'triage';
        this.sc = scenario(d, this.outcome.blocked);
        this.assign = this.sc.tokens.map(() => -1);
        return this.evac;
      case EV.ROUTE_TRY: {
        // a practice redraw of one neighbourhood after the debrief: scored with the
        // ideal routes elsewhere (as the debrief card compares), recorded, and
        // never changes the evacuation result
        if (this.stage !== 'triage' && this.stage !== 'done') return null;
        const [, , hood, space, n, ...nodes] = ev;
        const rt = { hood, space, nodes: nodes.slice(0, n) };
        if (!d.hoods[hood] || !routeValid(d, this.outcome.blocked, rt)) return null;
        const plan = this.ideal().routes.slice(); plan[hood] = rt;
        const res = simulate(d, this.outcome.blocked, plan.filter(Boolean));
        const tr = { t, hood, rt, evac: res.evac, hoodEvac: res.perHood[hood] };
        this.tries.push(tr);
        return tr;
      }
      case EV.DEBRIEF: {
        const what = ev[2], i = ev[3];
        // what 5 (log v4, P033): the player moved a misplaced token to its place in the debrief ("Here")
        if (what > 5 || (what <= 1 && !this.evac) || (what >= 2 && !this.triage) || (what === 5 && (!this.best || i >= this.sc.tokens.length))) return null;
        const v = { t, what, i };
        this.debriefs.push(v);
        return v;
      }
      case EV.REDO:
        if (this.stage !== 'done') return null;
        this.stage = 'triage';
        return { stage: 'triage' };
      case EV.ASSIGN: {
        if (this.stage !== 'triage') return null;
        const tok = ev[2], dest = ev[3] - 1;
        if (!this.sc.tokens[tok]) return null;
        if (dest < 0) { this.assign[tok] = -1; return { tok, dest }; }
        const c = canPlace(this.sc, this.assign, tok, dest);
        if (!c.ok) return null;
        this.assign[tok] = dest;
        return { tok, dest, late: !!c.late };
      }
      case EV.DISPATCH:
        if (this.stage !== 'triage') return null;
        this.triage = evaluate(this.sc, this.assign);
        // the optimum closest to what the player did, so the debrief moves only what must move
        this.best = solve(this.sc, this.assign);
        this.dispatches.push({ t, score: this.triage.score });
        this.stage = 'done';
        return this.triage;
    }
    return null;
  }

  /** Scores from what the player has found (plus imagery-seen changes). */
  scores() { return scoreAll(this.d, this.found); }
  truthScores() { return truth(this.d); }
  /** Why a token cannot go somewhere (for feedback), without applying. */
  check(tok, dest) { return canPlace(this.sc, this.assign, tok, dest); }

  /** What round i (default: the last) tells the skill model, from the log alone.
   *  @returns {import('./adapt.js').RoundReport & {skill:import('./adapt.js').Skill, i:number}} */
  roundReport(i = this.rounds.length - 1) {
    const R = this.rounds[i];
    if (!R) return null;
    const L = this.labels.filter((l) => l.round === i);
    const hitAt = new Map(L.filter((l) => l.result === 'hit').map((l) => [l.fid, l.t - R.t0]));
    const modeOf = new Map(L.filter((l) => l.result === 'hit').map((l) => [l.fid, l.mode | 0]));
    const tset = new Set(R.targets);
    return { i, cfg: R.cfg, skill: R.skill, why: R.why, dur: (R.end < 0 ? R.t0 : R.end) - R.t0,
      autoHints: R.hints.filter((h) => h.why > 0).length,
      targets: R.targets.map((fid) => ({ fid, cls: this.d.features[fid].cls, at: hitAt.has(fid) ? hitAt.get(fid) : -1, hinted: R.hints.some((h) => h.fid === fid), mode: modeOf.get(fid) | 0 })),
      extra: L.filter((l) => l.result === 'hit' && !tset.has(l.fid)).map((l) => ({ cls: l.cls, at: l.t - R.t0, mode: l.mode | 0 })),
      // wrong taps in untimed practice or while being shown are not held against the player
      wrong: L.filter((l) => (l.result === 'wrong' || l.result === 'none') && (l.mode | 0) < 2).map((l) => ({ cls: l.cls, at: l.t - R.t0 })),
      ext: R.ext.map((e) => e.mode) };
  }
  /** What the current (or last) Spot round asks for, in the shape the HD
   *  client's seam expects (apps/brace-hd/src/main.js spotRoundConfig): the
   *  risk-type ids the player may label and those new this round. Without
   *  rounds (the open v0.1 hunt) every type is asked at once. */
  roundConfig() {
    if (!this.round) return { classes: [0, 1, 2, 3, 4], news: [] };
    return { classes: listOf(this.round.cfg.cats).sort((a, b) => a - b), news: listOf(this.round.cfg.news), level: this.round.cfg.level };
  }
  /** Progress inside the current round. */
  roundStats() {
    const R = this.round;
    if (!R) return null;
    return { found: R.targets.filter((x) => this.found.has(x)).length, total: R.targets.length };
  }

  spotStats() {
    const L = this.labels, total = this.d.features.filter((f) => !f.change).length;
    const hit = L.filter((l) => l.result === 'hit').length;
    const wrong = L.filter((l) => l.result === 'wrong').length;
    const none = L.filter((l) => l.result === 'none').length;
    const judged = hit + wrong + none;
    return { total, found: hit, taps: L.length, wrong, none, repeat: L.length - judged,
      precision: judged ? Math.round((hit / judged) * 100) : 0, recall: Math.round((hit / total) * 100) };
  }
  summary() {
    const s = this.spotStats();
    const out = { seed: this.seed, hazard: this.hazard, stage: this.stage, spot: s,
      // per round: the types asked (cats), new this round (news) and taught so far (taught), as bitmasks by class id
      rounds: this.rounds.map((R) => ({ level: R.cfg.level, cats: R.cfg.cats, news: R.cfg.news,
        taught: (this.rounds[0].skill.intro | this.rounds.slice(0, R.i + 1).reduce((m, x) => m | x.cfg.cats | x.cfg.news, 0)) & 31,
        targets: R.targets, found: R.targets.filter((f) => this.labels.some((l) => l.round === R.i && l.result === 'hit' && l.fid === f)).length,
        why: R.why, hints: R.hints.length, ...(R.ext.length ? { ext: R.ext.map((e) => e.mode) } : {}) })),
      braced: [...this.braced].sort((a, b) => a - b), events: this.log.length };
    if (this.views.length) out.views = this.views.map((v) => v.bid);
    if (this.outcome) {
      out.hazardResult = { collapsed: [...this.outcome.collapsed].sort((a, b) => a - b),
        blocked: [...this.outcome.blocked].sort((a, b) => a - b) };
      // P033: what the player had been taught, and what this outcome queued for teaching next
      const m = revealModel(this);
      out.taught = taughtMask(this);
      if (m.teach) out.teachNext = m.teach;
    }
    if (this.evac) out.evac = this.evac;
    if (this.triage) out.triage = { score: this.triage.score, best: this.best.score, ...(this.dispatches.length > 1 ? { first: this.dispatches[0].score, attempts: this.dispatches.map((x) => x.score) } : {}) };
    if (this.tries.length) out.tries = this.tries.map((x) => ({ hood: x.hood, evac: x.evac, hoodEvac: x.hoodEvac }));
    if (this.debriefs.length) out.debriefs = this.debriefs.length;
    return out;
  }
  bytes() { return encode({ seed: this.seed, hazard: this.hazard, skin: this.skin }, this.log); }
}

/** Rebuild a game from its log. @param {Uint8Array} bytes */
export function replay(bytes) {
  const { head, events } = decode(bytes);
  const g = new Game(head.seed, { hazard: head.hazard, skin: head.skin });
  for (const ev of events) g.apply(ev);
  return g;
}
