// The game as a pure state machine: no DOM, no clock, no Math.random.
// Every state change goes through apply(event), which records the (already
// quantised) event. replay(bytes) rebuilds the identical game from the log.
// Stages: spot -> score -> route -> triage -> done.
import { generate } from './district.js';
import { resolveTap } from './cam.js';
import { scoreAll, truth, changeEvent, hazardOutcome } from './risk.js';
import { routeValid, simulate } from './evac.js';
import { scenario, canPlace, evaluate, solve } from './triage.js';
import { EV, encode, decode } from './tele.js';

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
  }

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
        const { fid, bid } = resolveTap(d, cam, su, sv, cls, this.found);
        let result;
        if (fid < 0) result = 'none';
        else if (d.features[fid].cls !== cls) result = 'wrong';
        else if (this.found.has(fid)) result = 'repeat';
        else { result = 'hit'; this.found.add(fid); }
        const l = { t, cls, su, sv, cam, fid, bid, result };
        this.labels.push(l);
        return l;
      }
      case EV.END_SPOT:
        if (this.stage !== 'spot') return null;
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
        this.best = solve(this.sc);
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
      braced: [...this.braced].sort((a, b) => a - b), events: this.log.length };
    if (this.outcome) out.hazardResult = { collapsed: [...this.outcome.collapsed].sort((a, b) => a - b),
      blocked: [...this.outcome.blocked].sort((a, b) => a - b) };
    if (this.evac) out.evac = this.evac;
    if (this.triage) out.triage = { score: this.triage.score, best: this.best.score };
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
