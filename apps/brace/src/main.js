// Bootstrap, input and UI. The game itself is game.js (pure); this file turns
// touches into quantised events, feeds them to game.apply(), and draws.
import { Game, BRACES } from './game.js';
import { View, fitCam, heatColor, drawBarrier, drawFailMark, drawPulse } from './view.js';
import { quantCam, quantTap, clampView } from './cam.js';
import { EV, cocoExport, toB64, gameDump } from './tele.js';
import { SKINS, skinById, CLS_COLOR, icon } from './skins.js';
import { WEIGHTS, base, aggregate, screening, FLAG_AT } from './risk.js';
import { Flow, stepEdge } from './evac.js';
import { evaluate } from './triage.js';
import { edgeBetween } from './district.js';
import { DEADLINE, POINTS, REQUIRES, solve } from './triage.js';
import { NAME, TITLE, VERSION } from './config.js';
import { nextRoundConfig, updateSkill, planRound, frameCam, roundBytes, roundSeed, tutorialSeed,
  loadSkill, saveSkill, newSkill, listOf, INTRO_ORDER, showCam, queueTeach, beforeCams } from './adapt.js';
import { revealModel, revealBuilding, HELD_CARD } from './reveal.js';
import { Deck, riskBar, weightsDiagram, featChip, supplyIcon, deckStyles, deckVs, deckHand, deckRing,
  deckCall, deckLegend, deckBefore } from './deck.js';
import { routeDebrief, triageDebrief, nextFix, CUE } from './debrief.js';

const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* sandboxed: fine */ } }
};
const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

// ---------------------------------------------------------------- viewport
(function fitViewport() {
  const vv = window.visualViewport, app = $('app');
  const sync = () => {
    const h = Math.round(vv ? vv.height : innerHeight), w = Math.round(vv ? vv.width : innerWidth);
    if (h > 0) { app.style.height = h + 'px'; app.style.width = w + 'px'; }
    if (typeof view !== 'undefined' && view) { view.resize(); layout(); dirty(); }
  };
  if (vv) vv.addEventListener('resize', sync);
  addEventListener('resize', sync);
  addEventListener('orientationchange', () => setTimeout(sync, 250));
  setTimeout(sync, 0);
})();

// ---------------------------------------------------------------- state
const view = new View(/** @type {HTMLCanvasElement} */ ($('cv')));
let skin = skinById(store.get('brace.skin') || 'city');
let hazard = store.get('brace.hazard') === 'flood' ? 'flood' : 'quake';
/** @type {Game} */ let game;
let cam = { tx: 150, ty: 150, yaw: 0.5, pitch: 0.95, dist: 300 }, goal = null;
// adaptive Spot rounds (adapt.js): the skill estimate persists across sessions
let skill = loadSkill(store.get('brace.skill'));
/** client-side round clock: started, last progress, wrong taps since a hint, auto-hints used */
let rs = null;
/** the hint flash on screen: { fid, until } (until 0: waiting for the camera to settle) */
let flash = null;
let tool = 2, sel = -1, draftHood = 0, draft = [], selTok = -1;
let clockMs = 0, lastNow = 0, paused = false, running = false;
let pulses = [], flow = null, flowAcc = 0, needDraw = true, raf = 0;
const inset = { top: 0, bottom: 0 };
/** the quake reveal (P031): { m: revealModel, card, mode: 'after'|'before', shown, at } while it is open */
let rv = null;
/** rendered-state manifest: every outcome marker drawn in the last frame (test hook, ux-principles.md) */
let markers = [];
/** v0.4.0 debriefs (P032): rd = route debrief { m, card, drawing, draft }; td = dispatch debrief { m, k, view } */
let rd = null, td = null, hintMoves = null;

const ann = (msg) => { const el = $('live'); el.textContent = ''; setTimeout(() => { el.textContent = msg; }, 30); };
let toastT = 0;
function toast(msg, kind = '') {
  const el = $('toast'); el.textContent = msg; el.className = kind; clearTimeout(toastT);
  $('coach').hidden = true;
  toastT = setTimeout(() => { el.className = 'off'; }, 1800);
  ann(msg);
}
const tds = () => Math.min(65535, Math.round(clockMs / 100));
const W = () => skin.words;

function applySkin() {
  const r = document.documentElement.style;
  for (const [k, v] of Object.entries(skin.ui)) r.setProperty(k, v);
  r.setProperty('--font', skin.font);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', skin.ui['--bg']);
  $('tagline').textContent = skin.words.tagline;
  document.querySelectorAll('.hz').forEach((e) => { e.textContent = W().hazard[hazard]; });
  buildTools(); segs(); if (game) { renderStage(); } dirty();
}

// ---------------------------------------------------------------- game flow
function newGame(seed) {
  // a first-time player needs a district whose tutorial frame is close and clear
  if (!skill.intro) seed = tutorialSeed(seed);
  game = new Game(seed, { hazard, skin: SKINS.indexOf(skin) });
  clockMs = 0; sel = -1; draft = []; draftHood = 0; selTok = -1; flow = null; pulses = []; rs = null; flash = null;
  if (rd) { rd = null; rdeck.close(); }
  td = null; hintMoves = null; timeupHide();
  const A = view.area(insetFor('spot'));
  cam = fitCam(game.d, A.aspect, 0.92, 0.55, 0.0);
  cam.dist *= 0.5;
  goal = null;
  running = !$('intro').hidden ? false : true; paused = false;
  buildTools();
  renderStage();
  if (running) startRound();
}

// ---------------------------------------------------------------- adaptive rounds
const roundCfg = () => (game && game.round ? game.round.cfg : null);
function startRound() {
  if (!game || game.stage !== 'spot' || game.inRound) return;
  const cfg = nextRoundConfig(skill, roundSeed(game.seed, game.rounds.length));
  const R = game.apply([EV.ROUND, tds(), ...roundBytes(cfg, skill)]);
  if (!R) { surveyed(); return; }
  const cats = listOf(cfg.cats), news = listOf(cfg.news);
  tool = news.length ? news[0] : cats[0];
  rs = { at: clockMs, last: clockMs, wrong: 0, auto: 0, end: clockMs + cfg.timer * 1000, mode: 0, hold: false, showing: -1 };
  pulses = [];
  buildTools(); renderStage();
  // soft storeys are a ground-floor cue: look from lower so the open floor reads
  const low = R.targets.some((x) => game.d.features[x].cls === 2);
  const c = clampCam(frameCam(R.focus, view.area(insetFor('spot')).aspect, low ? 0.74 : 0.95));
  if (R.i === 0 || reduced.matches) { cam = c; goal = null; } else goal = c;
  const lead = news.length ? `New: ${W().feature[news[0]]}. ${W().coach[news[0]]}.` : `Round ${R.i + 1}. Find ${R.targets.length}: ${cats.map((k) => W().feature[k].toLowerCase()).join(', ')}.`;
  coach(lead, !!news.length);
  for (const k of news) { const fid = R.targets.find((x) => game.d.features[x].cls === k); if (fid != null) giveHint(fid, 0); }
  spotHud(); dirty();
}
/** Coach line: a pill under the top bar, announced to screen readers. */
let coachT = 0;
function coach(msg, isNew) {
  const el = $('coach');
  el.innerHTML = `${isNew ? '<span class="new">New</span>' : ''}<span>${msg.replace(/^New: /, '')}</span>`;
  el.hidden = false; clearTimeout(coachT);
  coachT = setTimeout(() => { el.hidden = true; }, 4200);
  ann(msg);
}
function giveHint(fid, why) {
  if (!game.apply([EV.HINT, tds(), fid, why])) return;
  flash = { fid, until: 0 };          // the 1.2 s starts once the camera has settled
  if (why) { rs.auto++; toast(`Hint: one ${W().feature[game.d.features[fid].cls].toLowerCase()} is flashing`); }
  dirty();
}
function autoHint(why) {
  const R = game.round, cfg = R.cfg;
  if (!rs || rs.auto >= cfg.hints) return;
  const open = R.targets.filter((x) => !game.found.has(x));
  const fid = open.find((x) => !R.hints.some((h) => h.fid === x)) ?? open[0];
  if (fid == null) return;
  if (!listOf(cfg.cats).includes(tool) || game.d.features[fid].cls !== tool) { tool = game.d.features[fid].cls; buildTools(); }
  giveHint(fid, why);
  rs.last = clockMs; rs.wrong = 0;
}
function endRound(why) {
  if (!game.inRound) return;
  timeupHide();
  game.apply([EV.END_ROUND, tds(), why]);
  roundOver();
}

// ---------------------------------------------------------------- SPOT to 100% (P032)
// When the timer ends, or the player stops, with targets left: +30 s, keep
// looking (untimed practice), show me (one by one, the player taps to confirm),
// or end the round. Finds after the timer are weaker skill evidence (adapt.js EVIDENCE).
function timeUp(why) {
  if (!game.inRound || !rs || rs.hold) return;
  const st = game.roundStats();
  if (st.found >= st.total) return;
  rs.hold = true; rs.why = why; flash = null; $('coach').hidden = true;
  const el = $('timeup');
  el.innerHTML = `<div class="tuh">${deckRing(st.found, st.total, 58)}<div><b>${why === 1 ? "Time's up" : 'Stop here?'}</b><small>${st.total - st.found} still hidden</small></div></div>
    <div class="tug"><button class="btn" id="tu30" type="button">+30 s</button><button class="btn alt" id="tukeep" type="button">Keep looking</button>
    <button class="btn alt" id="tushow" type="button">Show me</button><button class="btn alt" id="tuend" type="button">End round</button></div>`;
  el.hidden = false;
  $('tu30').onclick = () => extend(1);
  $('tukeep').onclick = () => extend(2);
  $('tushow').onclick = () => extend(3);
  $('tuend').onclick = () => endRound(rs.why || why);
  $('camctl').style.bottom = (el.offsetHeight + 10) + 'px';
  ann(`${why === 1 ? "Time's up" : 'Round paused'}: ${st.found} of ${st.total} found.`);
  spotHud(); dirty();
}
function timeupHide() { const el = document.getElementById('timeup'); if (el && !el.hidden) { el.hidden = true; el.innerHTML = ''; layout(); } }
function extend(mode) {
  if (!game.apply([EV.EXTEND, tds(), mode])) return;
  timeupHide();
  rs.hold = false; rs.last = clockMs; rs.wrong = 0;
  if (mode === 1) { rs.end = clockMs + 30000; rs.mode = Math.max(rs.mode, 1); toast('+30 s', 'good'); }
  else rs.mode = mode;
  if (mode === 2) toast('Practice: no clock', 'good');
  if (mode === 3) showNext();
  spotHud(); dirty();
}
/** Show me: fly to the next unfound target, point at it, wait for the tap. */
function showNext() {
  if (!game.inRound || !rs) return;
  const R = game.round, fid = R.targets.find((x) => !game.found.has(x));
  if (fid == null) return;
  game.apply([EV.HINT, tds(), fid, 3]);
  rs.showing = fid;
  const k = game.d.features[fid].cls;
  if (tool !== k) { tool = k; buildTools(); }
  goal = showCam(game.d, fid, view.area(inset).aspect);
  if (reduced.matches) { cam = goal; goal = null; }
  ann(`Here: a ${W().feature[k].toLowerCase()}. Tap it.`);
  dirty();
}
const pips = (L) => `<span class="pips" role="img" aria-label="Level ${L} of 5">${[1, 2, 3, 4, 5].map((k) => `<i class="${k <= L ? 'on' : ''}"></i>`).join('')}</span>`;
function roundOver() {
  const rep = game.roundReport(), before = skill;
  skill = updateSkill(skill, rep);
  store.set('brace.skill', saveSkill(skill));
  rs = null; flash = null; $('coach').hidden = true;
  spotHud(); buildTools(); dirty();
  $('lvl').innerHTML = pips(skill.level);
  const n = rep.targets.length, found = rep.targets.filter((x) => x.at >= 0).length, done = rep.why === 'complete';
  const secs = (rep.dur / 10).toFixed(1), L = skill.level;
  const nextCfg = nextRoundConfig(skill, roundSeed(game.seed, game.rounds.length));
  const canNext = !!planRound(game.d, nextCfg, game.found, roundSeed(game.seed, game.rounds.length));
  const newNext = canNext ? listOf(nextCfg.news) : [];
  const ext = rep.ext || [], helped = ext.some((m) => m >= 2);
  const stars = done && !ext.length && !rep.autoHints && !rep.wrong.length ? 3 : done && !helped ? 2 : found ? 1 : 0;
  const lvl = L > before.level ? `<div class="lvlup">Level up! ${pips(L)} <b>Level ${L}</b></div>`
    : `<div class="lvl">${pips(L)} Level ${L} of 5</div>`;
  const next = newNext.length ? `<p>Next round adds <b>${newNext.map((k) => W().feature[k].toLowerCase()).join(' and ')}</b>.</p>`
    : !canNext ? `<p>You have checked everything this district has at your level. Time to score the block.</p>`
    : found < n ? `<p>Missed ones show as dashed rings. Next round gives you more help.</p>` : '';
  const toBlock = canNext && (game.rounds.length >= 3 || skill.intro === 31) ? '<button class="btn alt wide" id="toblock" type="button">Continue to the block</button>' : '';
  const how = ext.includes(3) ? 'with help' : ext.includes(2) ? 'in practice' : ext.includes(1) ? 'with extra time' : '';
  showResult(`<div class="rres">${deckRing(found, n, 72)}${done ? '<div class="burst" aria-hidden="true">✓</div>' : ''}</div><div class="kicker">Round ${rep.i + 1} ${done ? 'complete' : rep.why === 'timeout' ? '· time is up' : 'over'}</div>
    <h2>${done ? (rep.i === 0 && !how ? 'You spotted them all!' : `100%: all ${n} found${how ? ' ' + how : ''}`) : `${found} of ${n} found`}</h2>
    <div class="stars" aria-label="${stars} of 3 stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
    <p class="secs">Time ${secs} s${rep.autoHints ? ` · ${rep.autoHints} hint${rep.autoHints > 1 ? 's' : ''}` : ''}${rep.wrong.length ? ` · ${rep.wrong.length} miss-tap${rep.wrong.length > 1 ? 's' : ''}` : ''}</p>
    ${lvl}${next}${toBlock}`, canNext ? 'Next round' : 'Continue to the block', () => { if (canNext) startRound(); else endSpot(); });
  if (L !== before.level) setTimeout(() => ann(L > before.level ? `Level up: level ${L} of 5` : `Level ${L} of 5`), 900);
  const tb = document.getElementById('toblock');
  if (tb) tb.onclick = () => { $('result').hidden = true; resultNext = null; endSpot(); };
}
function surveyed() {
  showResult(`<div class="kicker">${W().stage[0]}</div><h2>District surveyed</h2><p>Nothing left to find here at your level. Score the block with what you spotted.</p>`,
    'Continue to the block', () => endSpot());
}
function insetFor(stage) {
  const top = 64;
  if (stage === 'spot') return { top, bottom: ($('tools').offsetHeight || 120) };
  if (rd) return { top, bottom: rdeck.height || 250 };
  if (stage === 'triage') return { top, bottom: Math.round(view.H * 0.6) };
  if (stage === 'route' && rv) return { top, bottom: deck.height || 250 };
  return { top, bottom: Math.min(Math.round(view.H * 0.46), $('panel').offsetHeight || 260) };
}
function layout() {
  if (!game) return;
  const st = game.stage;
  const ins = insetFor(st === 'done' ? 'route' : st);
  inset.top = ins.top; inset.bottom = ins.bottom;
  $('camctl').style.top = '';
  $('camctl').style.bottom = (ins.bottom + 10) + 'px';
  if (rd) { if (rd.card) rdFocus(rd.card); return; }
  if (td && st === 'done') requestAnimationFrame(() => dArrows(false));
  if ((st === 'route' && !rv) || st === 'triage' || st === 'done') frameTop(true);
}
function frameTop(instant) {
  const A = view.area(inset);
  const c = fitCam(game.d, A.aspect, 1.22, 0, 0.015, 14);
  if (instant || reduced.matches) { cam = c; goal = null; } else goal = c;
}

function renderStage() {
  const st = game.stage;
  const idx = { spot: 0, score: 1, route: 2, triage: 3, done: 3 }[st];
  $('stagenum').textContent = String(idx + 1);
  $('stagename').textContent = W().stage[idx];
  $('lvl').innerHTML = st === 'spot' ? pips(skill.level) : '';
  $('tools').hidden = st !== 'spot';
  $('camctl').hidden = !(st === 'spot' || st === 'score');
  $('panel').hidden = st === 'spot' || (st === 'route' && !!rv);
  $('clock').textContent = '';
  if (rd) {
    $('stagenum').textContent = '3'; $('stagename').textContent = W().stage[2];
    $('panel').hidden = true; $('camctl').hidden = false;
    $('status').innerHTML = `You ${rd.m.you} → <b style="color:var(--good)">Ideal ${rd.m.ideal}</b>`;
    layout(); dirty();
    return;
  }
  if (st === 'route' && rv) {
    const hz = W().hazard[hazard];
    $('stagename').textContent = hz[0].toUpperCase() + hz.slice(1);
    $('status').innerHTML = revealChip();
    layout(); dirty();
    return;
  }
  if (st === 'spot') spotHud();
  if (st === 'score') scorePanel();
  if (st === 'route') routePanel();
  if (st === 'triage' || st === 'done') triagePanel();
  layout();
  dirty();
}

// ---------------------------------------------------------------- SPOT
function buildTools() {
  const row = $('toolrow');
  row.innerHTML = '';
  // only the types this round has unlocked; the rest wait behind a lock
  const cfg = roundCfg();
  const open = cfg ? listOf(cfg.cats) : INTRO_ORDER.filter((k) => skill.intro & (1 << k));
  const shown = open.length ? open : [INTRO_ORDER[0]];
  if (!shown.includes(tool)) tool = shown[0];
  row.style.gridTemplateColumns = `repeat(${shown.length},1fr)`;
  row.classList.toggle('one', shown.length === 1);
  const locked = 5 - INTRO_ORDER.filter((k) => skill.intro & (1 << k) || (cfg && cfg.news & (1 << k))).length;
  $('locks').hidden = !locked;
  $('locks').innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg> ${locked} more risk type${locked === 1 ? '' : 's'} unlock as you play`;
  W().feature.forEach((name, k) => {
    if (!shown.includes(k)) return;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'tool'; b.id = 'tool' + k;
    b.style.setProperty('--c', CLS_COLOR[k]);
    b.setAttribute('aria-pressed', String(k === tool));
    b.innerHTML = `<span class="ic">${icon(k, 24)}</span><span>${name}</span>`;
    b.addEventListener('click', () => { tool = k; buildTools(); });
    row.appendChild(b);
  });
  $('hint').innerHTML = `<span style="color:${CLS_COLOR[tool]}">●</span><span><b>${W().feature[tool]}:</b> ${W().coach[tool]}. Tap one on the map.</span>`;
}
function spotHud() {
  const R = game.round;
  if (!R) { $('status').textContent = 'Get ready'; $('clock').textContent = ''; return; }
  const rsx = game.roundStats();
  $('status').textContent = `Round ${R.i + 1} · ${rsx.found} of ${rsx.total} found`;
  $('finish').textContent = game.inRound ? 'End round' : 'Finish';
  if (!game.inRound || !rs) { $('clock').textContent = ''; $('clock').className = ''; return; }
  if (rs.mode >= 2) { $('clock').textContent = rs.mode === 2 ? 'Practice' : 'Show me'; $('clock').className = 'prac'; return; }
  const left = rs.hold ? 0 : Math.max(0, Math.ceil((rs.end - clockMs) / 1000));
  $('clock').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  $('clock').className = left <= 10 ? 'low' : '';
}
function spotTap(px, py) {
  if (!game.inRound || (rs && rs.hold)) return;
  const A = view.area(inset);
  const [u, v] = view.norm(px, py, inset);
  if (u < 0 || u > 1 || v < 0 || v > 1) return;
  const q = quantCam(cam, A.aspect), [su, sv] = quantTap(u, v);
  const r = game.apply([EV.LABEL, tds(), tool, su, sv, ...q]);
  if (!r) return;
  const nm = W().feature[tool];
  pulses.push({ px, py, at: performance.now(), r: r.result, fid: r.fid });
  if (r.result === 'hit') {
    const st = game.roundStats(), more = st.total - st.found;
    toast(more > 0 ? `${nm}: found! ${more} to go` : `${nm}: found!`, 'good');
    rs.last = clockMs; rs.wrong = 0;
    if (flash && flash.fid === r.fid) flash = null;
    if (rs.mode === 3 && !r.done) setTimeout(showNext, reduced.matches ? 0 : 500);
  } else if (r.result === 'repeat') toast(`Already labelled`);
  else {
    toast(r.result === 'wrong' ? `Something is there, but not a ${nm.toLowerCase()}` : r.bid >= 0 ? `No ${nm.toLowerCase()} on that ${W().building}` : 'Nothing there', 'bad');
    if (++rs.wrong >= game.round.cfg.wrong && rs.mode < 3) autoHint(2);
  }
  spotHud();
  if (r.done) setTimeout(roundOver, reduced.matches ? 0 : 450);   // let the hit ring land first
  dirty();
}
function endSpot() {
  if (game.stage !== 'spot') return;
  const open = game.inRound;
  timeupHide();
  game.apply([EV.END_SPOT, tds()]);
  if (open) { skill = updateSkill(skill, game.roundReport()); store.set('brace.skill', saveSkill(skill)); }
  rs = null; flash = null; $('coach').hidden = true;
  const s = game.spotStats();
  showResult(`<div class="kicker">${W().stage[0]} complete</div><h2>You spotted ${s.found} of ${s.total} in this district</h2>
    <dl class="stat"><div><dt>Rounds</dt><dd>${game.rounds.length}</dd></div><div><dt>Accurate (precision)</dt><dd>${s.precision}%</dd></div></dl>
    <p>Dashed rings: not found yet. Every tap is a label, kept on this device.</p>`,
    'Next: score the blocks', () => {
      renderStage();
      // back out from the round's close-up to the whole district for scoring
      const f = fitCam(game.d, view.area(inset).aspect, 0.92, cam.yaw, 0);
      goal = clampCam({ ...f, dist: f.dist * 0.8 });
      if (reduced.matches) { cam = goal; goal = null; }
      dirty();
    });
}

// ---------------------------------------------------------------- SCORE
function tints(scores) {
  const sc = scores || game.scores().map((x) => x.score), t = {};
  for (const b of game.d.buildings) {
    const h = heatColor(skin, sc[b.id]), r = skin.roof(b);
    t[b.id] = mix(skin.wall(b), h, 0.55);
    if (r) t['r' + b.id] = mix(r.color, h, 0.6);
  }
  return t;
}
function mix(a, b, k) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const c = (s) => Math.round(((pa >> s) & 255) * (1 - k) + ((pb >> s) & 255) * k);
  return '#' + ((1 << 24) | (c(16) << 16) | (c(8) << 8) | c(0)).toString(16).slice(1);
}
function scorePanel() {
  const P = $('panel');
  const ag = aggregate(game.d, game.scores());
  const legend = `<div class="legend"><span><i style="background:${skin.world.heat[0]}"></i>Low</span><span><i style="background:${skin.world.heat[1]}"></i>Moderate</span><span><i style="background:${skin.world.heat[2]}"></i>High: look closer</span></div>`;
  const hoods = `<div class="kv">${ag.hoods.map((h) => `<span class="tag ${h.mean >= FLAG_AT ? 'hi' : ''}">${W().hoods[h.id]} ${h.mean}${h.high ? ` · ${h.high} flagged` : ''}</span>`).join('')}</div>`;
  if (!game.changed) {
    const c = game.change, b = game.d.buildings[c.bid];
    $('status').textContent = 'New imagery arrived';
    const kn = game.scores()[b.id], parts = kn.parts.map(([cls, pts]) => ({ cls, pts }));
    P.innerHTML = `<h2>New imagery: ${W().building} ${b.id} changed</h2><div class="card">
      <div class="chg"><span class="chgk">Before</span>${riskBar(base(b), parts, kn.score)}</div>
      <div class="chg"><span class="chgk" style="color:${CLS_COLOR[0]}">${icon(0, 18)} +${WEIGHTS[0]}</span>${riskBar(base(b), [...parts, { cls: 0, pts: WEIGHTS[0] }], Math.min(100, kn.score + WEIGHTS[0]))}</div></div>
      ${legend}<div class="row"><button class="btn" id="ack" type="button">Update the map</button></div>`;
    $('ack').onclick = () => {
      const r = game.apply([EV.ACK, tds()]);
      if (!r) return;
      sel = r.bid; focusBuilding(r.bid);
      toast(`${W().building[0].toUpperCase() + W().building.slice(1)} ${r.bid}: ${r.before} → ${r.after}`);
      scorePanel(); dirty();
    };
    return;
  }
  $('status').textContent = `${BRACES - game.braced.size} of ${BRACES} braces left`;
  let selHtml = `<p>Tap a ${W().building} to see why it scores. Brace up to ${BRACES}.</p>`;
  if (sel >= 0) {
    const b = game.d.buildings[sel], s = game.scores()[sel];
    const on = game.braced.has(sel), hosp = b.use === 'hospital';
    selHtml = `<div class="card"><div class="row" style="justify-content:space-between"><b>${hosp ? W().origin : W().building[0].toUpperCase() + W().building.slice(1) + ' ' + b.id}</b><span class="tag">${b.storeys + (b.added ? 1 : 0)} storeys</span></div>
      <div class="rf" style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0">${s.parts.length ? s.parts.map(([c]) => featChip({ cls: c, spotted: true }, W())).join('') : '<span class="tag">Nothing spotted</span>'}</div>
      ${riskBar(base(b), s.parts.map(([cls, pts]) => ({ cls, pts })), s.score)}
      <div style="font-size:12.5px;color:var(--ink2);margin:4px 0 8px">${screening(s.score)}</div>
      ${hosp ? '<div style="font-size:12.5px;color:var(--ink3)">The hospital is already on the retrofit list.</div>' :
      `<button class="btn ${on ? 'alt' : ''} wide" id="brace" type="button" aria-pressed="${on}">${on ? 'Remove brace' : `${W().brace} this ${W().building}`}</button>`}</div>`;
  }
  P.innerHTML = `${selHtml}${hoods}${legend}
    <div class="row"><button class="btn alt" id="how" type="button" style="flex:none">Scoring</button><button class="btn" id="quake" type="button">${hazard === 'flood' ? 'Bring the flood' : 'Trigger the quake'}</button></div>`;
  $('how').onclick = howCard;
  $('quake').onclick = quake;
  const br = document.getElementById('brace');
  if (br) br.onclick = () => {
    const r = game.apply([EV.BRACE, tds(), sel]);
    if (!r) { toast(`All ${BRACES} braces used. Remove one first.`, 'bad'); return; }
    toast(r.on ? `${W().braced}: ${W().building} ${sel}` : 'Brace removed', r.on ? 'good' : '');
    scorePanel(); dirty();
  };
  requestAnimationFrame(layout);
}
function focusBuilding(bid) {
  const b = game.d.buildings[bid];
  // close enough to see the change, far enough to read the block heat map
  const f = fitCam(game.d, view.area(inset).aspect, cam.pitch, cam.yaw, 0);
  goal = clampCam({ ...cam, tx: (b.x0 + b.x1) / 2, ty: (b.y0 + b.y1) / 2, dist: f.dist * 0.5 });
  if (reduced.matches) { cam = goal; goal = null; }
}
function howCard() {
  const ex = { base: 23, parts: [{ cls: 2, pts: WEIGHTS[2] }, { cls: 4, pts: WEIGHTS[4] }] };
  const exScore = ex.base + ex.parts.reduce((a, p) => a + p.pts, 0);
  showResult(`<h2>How a ${W().building} scores</h2>
    <div class="honest">A game score, not an engineering assessment. It can only suggest a closer look. It never says a ${W().building} is safe.</div>
    ${weightsDiagram(W())}
    <h3>Example</h3>
    <div class="exrow">${featChip({ cls: 2, spotted: true }, W())}${featChip({ cls: 4, spotted: true }, W())}<span class="tag">5 storeys</span></div>
    ${riskBar(ex.base, ex.parts, exScore)}
    <p class="fine2">Line at ${FLAG_AT}: closer look suggested. Only features you spot count.</p>
    <p class="fine2"><b style="color:var(--good)">⛨ ${W().brace}</b>: 60% less likely to fail.</p>`, 'Got it', () => {});
}
function quake() {
  const o = game.apply([EV.QUAKE, tds()]);
  if (!o) return;
  sel = -1; draftHood = 0; draft = [game.d.hoods[0].node];
  startReveal();
}

// ---------------------------------------------------------------- QUAKE REVEAL (P031: show, don't tell)
// The map stays visible. A short shake, then every building shows its outcome
// in place (rubble under a red silhouette, a shield on braced buildings that
// held) over a heat map of its true pre-event risk; a card deck walks through
// the failures, flying the camera to each and pulsing its risk features on the
// model. Everything here reads only sim outputs (revealModel).
const deck = new Deck($('app'), {
  words: () => W(),
  heat: () => skin.world.heat,
  announce: (m) => ann(m),
  store,
  onKey: () => showLegend(true),
  onCell: (bid) => { ann(`${W().building} ${bid}: risk ${rv ? rv.m.risk[bid] : ''}`); dirty(); },
  onLinks: (on) => { ann(on ? 'Links shown' : 'Links hidden'); dirty(); },
  onBefore: (bid) => showBefore(bid),
  onFocus: (card, i, first) => {
    if (!rv) return;
    rv.card = card;
    if (first) game.apply([EV.REVEAL, tds(), card.bid]);
    revealFocus(card);
    dirty();
  },
  onCompare: (mode) => { if (rv) { rv.mode = mode; ann(mode === 'before' ? 'Before: risk as you knew it' : 'After: true risk and what failed'); dirty(); } },
  onDone: () => endReveal()
});
function startReveal() {
  const m = revealModel(game);
  rv = { m, card: m.cards[0], mode: 'after', shown: !!reduced.matches };
  // P033: types that caused a failure before they were taught are taught next
  if (m.teach) { skill = queueTeach(skill, m.teach); store.set('brace.skill', saveSkill(skill)); }
  saveLocal();
  clearTimeout(toastT); $('toast').className = 'off';
  renderStage();
  deck.show(m);
  layout();
  // pull back to the whole district first, so every outcome is on screen
  cam = clampCam(overviewCam(view.area(insetFor('route')))); goal = null;
  const hz = W().hazard[hazard];
  const sayIt = () => {
    rv && (rv.shown = true);
    ann(`${hz[0].toUpperCase() + hz.slice(1)}: ${m.failed.length} ${W().building}${m.failed.length === 1 ? '' : 's'} failed${m.held.length ? `, ${m.held.length} braced held` : ''}${m.blocked.length ? `, ${m.blocked.length} street${m.blocked.length === 1 ? '' : 's'} closed` : ''}.`);
    if (rv) revealFocus(rv.card);
    dirty();
  };
  if (reduced.matches) sayIt();
  else {
    cv.classList.remove('shake'); void cv.offsetWidth; cv.classList.add('shake');
    setTimeout(() => { cv.classList.remove('shake'); sayIt(); }, 650);
  }
  legendSoon();
  dirty();
}
function endReveal() {
  if (!rv) return;
  rv = null; deck.close(); $('calls').innerHTML = ''; closeLegend(); document.getElementById('bsheet')?.remove();
  renderStage();
  frameTop(reduced.matches);
  ann(`Plan an escape route for each neighbourhood.`);
  dirty();
}
/** The whole district, square to the screen (fills a phone's width best), steep enough to fill its height. */
function overviewCam(A) {
  const T = Math.PI / 2, yaw = T * Math.round(cam.yaw / T);
  const f = fitCam(game.d, A.aspect, 1.0, yaw, 0, 8);
  return { ...f, dist: f.dist * 0.94 };
}
/** Camera to a card's building(s), facing the street front where the risk features are. */
function revealFocus(card) {
  if (!rv || !rv.shown) return;
  const d = game.d, bids = card.kind === 'failed' ? [card.bid] : card.kind === 'held' ? card.list.map((b) => b.bid) : [];
  const A = view.area(inset);
  if (!bids.length) { goal = clampCam(overviewCam(A)); if (reduced.matches) { cam = goal; goal = null; } return; }
  const bs = bids.map((i) => d.buildings[i]);
  const x0 = Math.min(...bs.map((b) => b.x0)), x1 = Math.max(...bs.map((b) => b.x1));
  const y0 = Math.min(...bs.map((b) => b.y0)), y1 = Math.max(...bs.map((b) => b.y1));
  const y = bs[0].front === 'n' ? Math.PI : 0, T = Math.PI * 2;
  const yaw = y + T * Math.round((cam.yaw - y) / T);
  const R = Math.max(44, Math.hypot(x1 - x0, y1 - y0) / 2 + 14);
  goal = clampCam(frameCam({ tx: (x0 + x1) / 2, ty: (y0 + y1) / 2, yaw, R }, A.aspect, 0.9));
  if (reduced.matches) { cam = goal; goal = null; }
}
// ---- the marker legend (P033 "what does everything mean?"): once per marker kind, then on "?"
const legendSeen = () => new Set((store.get('brace.pref.legend') || '').split(',').filter(Boolean));
let legendT = 0;
function legendSoon() { clearTimeout(legendT); legendT = setTimeout(() => { if (rv && !goal) showLegend(false); else if (rv) legendSoon(); }, 700); }
function closeLegend() { clearTimeout(legendT); document.getElementById('rlegend')?.remove(); }
function showLegend(all) {
  if (!rv) return;
  draw(performance.now());
  const seen = legendSeen(), mk = markers.filter((m) => all || !seen.has(m.kind));
  if (!mk.length) return;
  const el = deckLegend($('app'), mk, () => {}, inset.top + 56);
  if (!el) return;
  for (const m of mk) seen.add(m.kind);
  store.set('brace.pref.legend', [...seen].join(','));
  ann('Marks: ' + [...el.querySelectorAll('.lt')].map((t) => t.textContent).join(', '));
}
// ---- "what it looked like before" (P033): the building standing, from 2-3 views, missed features circled
function showBefore(bid) {
  if (!rv) return;
  const b = revealBuilding(game, bid), d = game.d;
  const feats = b.feats.filter((f) => !f.spotted).map((f) => ({ cls: f.cls, fid: f.fid, fresh: !f.taught }));
  closeLegend();
  deckBefore($('app'), {
    title: `${W().building[0].toUpperCase() + W().building.slice(1)} ${bid} · before`, feats, words: W(), views: 3,
    draw: (c, k) => {
      const v = new View(c), cams = beforeCams(d, bid, v.W / v.H), cm = cams[k];
      v.draw({ d, skin, cam: cm, inset: { top: 0, bottom: 0 }, now: 0, outcome: null, showCollapse: false, change: game.change, changeOn: game.changed });
      return feats.map((f) => { const F = d.features[f.fid], [x, y, z] = v.P(F.x, F.y, F.z); return { fid: f.fid, u: z > 0 ? x / v.W : -1, v: y / v.H }; });
    },
    onClose: () => { ann('Back to the card'); dirty(); }
  });
  ann(`${W().building} ${bid} before the ${W().hazard[hazard]}: ${feats.map((f) => W().feature[f.cls]).join(', ')}.`);
}
/** Header chip: icons and counts only; a zero is not printed. */
function revealChip() {
  const m = rv.m, bits = [];
  if (m.failed.length) bits.push(`<span style="color:var(--bad);font-weight:800">✕</span> ${m.failed.length} failed`);
  if (m.held.length) bits.push(`<span style="color:var(--good);font-weight:800">⛨</span> ${m.held.length} held`);
  return bits.join(' · ') || 'Nothing failed';
}

// ---------------------------------------------------------------- ROUTE
const HOOD_COL = ['#2b6cb0', '#c2185b', '#2f855a'];
function routePanel() {
  const d = game.d, P = $('panel');
  const done = game.routes.filter(Boolean).length;
  $('status').textContent = `${done} of ${d.hoods.length} routes drawn`;
  const chips = d.hoods.map((h) => {
    const rt = game.routes[h.id];
    return `<button type="button" class="tok ${h.id === draftHood ? 'sel' : ''}" data-hood="${h.id}" style="--c:${HOOD_COL[h.id]}"><span class="dot">${rt ? '✓' : h.id + 1}</span>${W().hoods[h.id]}<small>${h.pop}</small></button>`;
  }).join(' ');
  const h = d.hoods[draftHood];
  P.innerHTML = `<div class="howto">${routeExample(HOOD_COL[draftHood])}<p>Tap corners from <b style="color:${HOOD_COL[draftHood]}">${W().hoods[draftHood]}</b> to open space. Avoid <span class="barr" role="img" aria-label="closed streets"></span>.</p></div>
    <div class="kv" role="group" aria-label="Neighbourhoods">${chips}</div>
    <div class="row"><button class="btn alt" id="undo" type="button">Undo</button><button class="btn alt" id="clear" type="button">Clear</button><button class="btn" id="run" type="button" ${done ? '' : 'disabled'}>Evacuate</button></div>`;
  P.querySelectorAll('[data-hood]').forEach((b) => b.addEventListener('click', () => {
    draftHood = +b.getAttribute('data-hood');
    const rt = game.routes[draftHood];
    draft = rt ? rt.nodes.slice() : [d.hoods[draftHood].node];
    routePanel(); dirty();
  }));
  $('undo').onclick = () => {
    if (game.routes[draftHood]) { game.apply([EV.CLEAR, tds(), draftHood]); draft = draft.slice(0, -1); }
    else if (draft.length > 1) draft.pop();
    routePanel(); dirty();
  };
  $('clear').onclick = () => { game.apply([EV.CLEAR, tds(), draftHood]); draft = [h.node]; routePanel(); dirty(); };
  $('run').onclick = runEvac;
  requestAnimationFrame(layout);
}
/** A tiny animated example of drawing a route: meeting point -> corners -> open space, around a closed street. */
function routeExample(col) {
  const g = [14, 46, 78];
  const streets = g.map((v) => `<path d="M${g[0]} ${v}H${g[2]}M${v} ${g[0]}V${g[2]}"/>`).join('');
  return `<svg class="ex" viewBox="0 0 120 92" width="120" height="92" role="img" aria-label="Example: tap corner by corner from the meeting point to the open space, avoiding the closed street">
    <rect x="86" y="58" width="30" height="30" rx="4" fill="${skin.world.park}"/>
    <g stroke="${skin.world.street}" stroke-width="6" stroke-linecap="round" fill="none">${streets}</g>
    <g transform="translate(62 46)"><circle r="6" fill="${skin.world.blocked}"/><path d="M-2.6 -2.6L2.6 2.6M2.6 -2.6L-2.6 2.6" stroke="#fff" stroke-width="1.8"/></g>
    <path class="exp" d="M14 14V46H46V78H78L96 78" stroke="${col}" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    ${[[14, 46], [46, 46], [46, 78], [78, 78]].map(([x, y], i) => `<circle class="exd" style="animation-delay:${0.35 * (i + 1)}s" cx="${x}" cy="${y}" r="4.5" fill="${skin.ui['--accent']}" stroke="#fff" stroke-width="1.5"/>`).join('')}
    <circle cx="14" cy="14" r="8" fill="${col}" stroke="#fff" stroke-width="2"/>
  </svg>`;
}
function nodeAt(px, py) {
  let best = -1, bd = 30;
  for (const n of game.d.nodes) {
    const [x, y, z] = view.P(n.x, n.y, 0);
    if (z <= 0) continue;
    const dd = Math.hypot(x - px, y - py);
    if (dd < bd) { bd = dd; best = n.id; }
  }
  return best;
}
function routeTap(px, py) {
  const d = game.d, n = nodeAt(px, py);
  if (n < 0) return;
  if (game.routes[draftHood]) { toast('Route done. Clear it to redraw, or pick another neighbourhood.'); return; }
  const i = draft.indexOf(n);
  if (i >= 0) { draft = draft.slice(0, i + 1); dirty(); return; }
  const end = draft[draft.length - 1];
  const e = d.edges.findIndex((ed) => (ed.a === end && ed.b === n) || (ed.b === end && ed.a === n));
  if (e < 0) { toast('Pick a corner next to the end of your route'); return; }
  if (stepEdge(d, game.outcome.blocked, end, n) < 0) { toast('That street is blocked', 'bad'); return; }
  draft.push(n);
  const sp = d.spaces.findIndex((s) => s.entry.includes(n));
  if (sp >= 0) {
    const r = game.apply([EV.ROUTE, tds(), draftHood, sp, draft.length, ...draft]);
    if (r) {
      toast(`${W().hoods[draftHood]} → ${W().space[d.spaces[sp].kind]}: ${(draft.length - 1) * d.P} m`, 'good');
      const next = d.hoods.findIndex((hh) => !game.routes[hh.id]);
      if (next >= 0) { draftHood = next; draft = [d.hoods[next].node]; }
    }
  }
  routePanel(); dirty();
}
function runEvac() {
  const routes = game.routes.filter(Boolean);
  const r = game.apply([EV.EVAC, tds()]);
  if (!r) return;
  flow = new Flow(game.d, game.outcome.blocked, routes);
  flowAcc = 0;
  $('panel').innerHTML = `<h2>Evacuating…</h2><p id="flowtxt" aria-live="off">0 of ${flow.total} ${W().residents} safe</p><div class="bar"><i id="flowbar" style="width:0"></i></div>
    <div class="row" style="margin-top:10px"><button class="btn alt" id="skip" type="button">Skip to result</button></div>`;
  $('skip').onclick = () => { while (!flow.done) flow.step(); };
  if (reduced.matches) while (!flow.done) flow.step();
  dirty();
}
function flowTick(dt) {
  if (!flow) return;
  if (!flow.done) {
    flowAcc += dt * 60;                 // one simulated minute per real second
    while (flowAcc >= 1 && !flow.done) { flow.step(); flowAcc--; }
    const res = flow.result();
    const t = document.getElementById('flowtxt');
    if (t) t.textContent = `${res.evac} of ${res.total} ${W().residents} safe · ${Math.floor(flow.t / 60)}:${String(flow.t % 60).padStart(2, '0')} of 10:00`;
    const b = document.getElementById('flowbar'); if (b) b.style.width = res.pct + '%';
    $('clock').textContent = `${Math.floor(flow.t / 60)}:${String(flow.t % 60).padStart(2, '0')}`;
  }
  if (flow.done && !flow.shown) {
    flow.shown = true;
    flow = null;
    startRouteDebrief();
  }
}

// ---------------------------------------------------------------- ROUTE DEBRIEF (P032: show the ideal, point at the turn)
// The player's routes stay on the map; the ideal route glows on top as an
// animated ghost; a hand points at the first corner where they part. One card
// per neighbourhood (swipe), each with You vs Ideal bars and Try again.
const rdeck = new Deck($('app'), {
  id: 'rdeck', cls: 'rdeck', label: 'Your routes and the ideal ones', compare: false,
  words: () => W(), announce: (m) => ann(m),
  render: (c, i, n) => rdCard(c, i, n),
  say: (c) => (c.kind === 'rtotal' ? `You got ${rd.m.you} out. Ideal: ${rd.m.ideal}.` : rdSay(rd.m.hoods[c.hood])),
  goText: (all) => (all ? 'Move the patients →' : 'Skip'),
  bind: (el) => {
    el.querySelectorAll('[data-try]').forEach((b) => b.addEventListener('click', () => rdTry(+b.getAttribute('data-try'))));
    el.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', () => { rd.drawing = -1; rdRender(); }));
  },
  onFocus: (c, i, first) => {
    if (!rd) return;
    rd.card = c;
    if (first) game.apply([EV.DEBRIEF, tds(), c.kind === 'rtotal' ? 0 : 1, c.kind === 'rtotal' ? 0 : c.hood]);
    if (rd.drawing >= 0 && (c.kind !== 'rhood' || c.hood !== rd.drawing)) { rd.drawing = -1; }
    rdFocus(c); dirty();
  },
  onDone: () => endRouteDebrief()
});
const rdCue = (x) => (x.tries && x.tryCue ? (x.tryIdeal ? (x.trySame ? 'same' : 'good') : x.tryCue.cue) : x.cue);
const rdOk = (cue) => cue === 'ideal' || cue === 'good' || cue === 'same';
/** The cue as the player reads it: a full space is named (P033: "Space full" pointed at the wrong space). */
const rdCueText = (x) => { const cue = rdCue(x), dv = x.tries && x.tryCue ? x.tryCue : x; return cue === 'full' && dv.full >= 0 ? `${W().space[game.d.spaces[dv.full].kind]} full` : CUE[cue]; };
const RD_SAY = { ideal: 'Your route is the ideal one.', good: 'Different, but just as fast.', start: 'No route drawn: nobody left.',
  turn: 'Turn here: the glowing path is faster.', narrow: 'Narrow street is slow. Take the wide one.', full: 'Full: the glow goes where there is room.',
  same: 'Your new route is the ideal one.' };
function rdSay(x) { return RD_SAY[rdCue(x)]; }
function startRouteDebrief() {
  clearTimeout(toastT); $('toast').className = 'off';
  rd = { m: routeDebrief(game), card: null, drawing: -1, draft: [] };
  rdRender(0);
  renderStage();
  ann(`${rd.m.you} of ${rd.m.total} safe. The ideal plan gets ${rd.m.ideal} out.`);
}
function rdModel() { return { cards: [{ kind: 'rtotal' }, ...rd.m.hoods.map((h) => ({ kind: 'rhood', hood: h.hood }))] }; }
function rdRender(at) { rdeck.show(rdModel(), at ?? rdeck.i, at == null); layout(); }
function rdCard(c, i, n) {
  const k = `<span class="rk">${i + 1}/${n}</span>`, m = rd.m;
  if (c.kind === 'rtotal') {
    const mini = m.hoods.map((x) => { const cue = rdCue(x); return `<span style="--c:${HOOD_COL[x.hood]}"><i class="hd">${x.hood + 1}</i>${rdOk(cue) ? '<b style="color:var(--good)">✓</b>' : rdCueText(x)}</span>`; }).join('');
    return `<div class="rh"><span class="ro ov" aria-hidden="true">◎</span><b>Safe in 10 min</b>${m.matched ? '<span class="cue ok">✓ Ideal</span>' : ''}${k}</div>
      ${deckVs(m.you, m.ideal, m.total, { unit: 'people safe' })}<div class="rmini">${mini}</div>
      <div class="say">${m.matched ? 'Every route is as good as ideal!' : 'Swipe: see each faster way.'}</div>`;
  }
  const x = m.hoods[c.hood], col = HOOD_COL[x.hood];
  const drawing = rd.drawing === x.hood, playing = rd.replay && rd.replay.hood === x.hood;
  // while the new route replays, the card still shows the previous result; then the bar grows to the new one (P033)
  const cue = playing ? (rd.replay.prevCue) : rdCue(x);
  const you = playing ? rd.replay.from : x.tries && x.tryEvac >= 0 ? x.tryEvac : x.you;
  const cueTxt = playing ? '▶ Replay' : rdCueText(x);
  return `<div class="rh"><span class="ro" style="background:${col}" aria-hidden="true">${x.hood + 1}</span><b>${W().hoods[x.hood]}</b><span class="cue ${rdOk(cue) && !playing ? 'ok' : ''}">${rdOk(cue) && !playing ? '✓ ' : ''}${cueTxt}</span>${k}</div>
    ${deckVs(you, x.ideal, m.total, { you: playing ? (x.tries > 1 ? `Try ${x.tries - 1}` : 'You') : x.tries ? `Try ${x.tries}` : 'You', col, unit: 'people safe' })}
    <div class="rrow"><div class="say">${drawing ? 'Tap corners along the glow.' : playing ? 'Watch your new route.' : rdSay(x)}</div>${drawing
      ? `<button class="btn alt" type="button" data-cancel="1">Cancel</button>`
      : playing || cue === 'ideal' || cue === 'same' ? '' : `<button class="btn alt" type="button" data-try="${x.hood}">Try again</button>`}</div>`;
}
function rdTry(h) {
  if (!rd) return;
  rd.drawing = h; rd.draft = [game.d.hoods[h].node];
  rdRender();
  ann(`Redraw ${W().hoods[h]}: tap corners along the glowing path.`);
  dirty();
}
/** Camera on a card: the whole district for the overview, else both routes of one neighbourhood. */
function rdFocus(c) {
  const A = view.area(inset);
  if (c.kind !== 'rhood') { frameTop(reduced.matches); return; }
  const x = rd.m.hoods[c.hood], d = game.d;
  const ids = [...(x.mine ? x.mine.nodes : []), ...(x.best ? x.best.nodes : [])];
  const ns = ids.map((n) => d.nodes[n]);
  const x0 = Math.min(...ns.map((n) => n.x)), x1 = Math.max(...ns.map((n) => n.x)), y0 = Math.min(...ns.map((n) => n.y)), y1 = Math.max(...ns.map((n) => n.y));
  const R = Math.max(70, Math.hypot(x1 - x0, y1 - y0) / 2 + 30);
  goal = clampCam(frameCam({ tx: (x0 + x1) / 2, ty: (y0 + y1) / 2, yaw: 0, R }, A.aspect, 1.22, 0.04));
  if (reduced.matches) { cam = goal; goal = null; }
}
function rdTap(px, py) {
  const d = game.d, n = nodeAt(px, py), h = rd.drawing;
  if (n < 0 || h < 0) return;
  const i = rd.draft.indexOf(n);
  if (i >= 0) { rd.draft = rd.draft.slice(0, i + 1); dirty(); return; }
  const end = rd.draft[rd.draft.length - 1];
  if (edgeBetween(d, end, n) < 0) { toast('Pick a corner next to the end of your route'); return; }
  if (stepEdge(d, game.outcome.blocked, end, n) < 0) { toast('That street is blocked', 'bad'); return; }
  rd.draft.push(n);
  const sp = d.spaces.findIndex((s2) => s2.entry.includes(n));
  if (sp >= 0) {
    const before = rd.m.hoods[h];
    const r = game.apply([EV.ROUTE_TRY, tds(), h, sp, rd.draft.length, ...rd.draft]);
    rd.drawing = -1; rd.draft = [];
    if (r) {
      rd.m = routeDebrief(game);
      rdReplay(h, before.tries && before.tryEvac >= 0 ? before.tryEvac : before.you, rdCue(before), r);
    }
  }
  dirty();
}
/** Try again feedback (P033: "it just snaps"): the new route's people flow for a few
 *  seconds, then the You bar grows to its new value and the result is named. */
function rdReplay(h, from, prevCue, r) {
  const plan = game.ideal().routes.slice(); plan[h] = r.rt;
  rd.replay = { hood: h, from, to: r.evac, prevCue, flow: new Flow(game.d, game.outcome.blocked, plan.filter(Boolean)), acc: 0 };
  rdRender();
  if (reduced.matches) { while (!rd.replay.flow.done) rd.replay.flow.step(); rdReplayDone(); return; }
  dirty();
}
function rdReplayTick(dt) {
  const R = rd && rd.replay;
  if (!R) return;
  R.acc += dt * 220;                      // ~3 s for the ten simulated minutes
  while (R.acc >= 1 && !R.flow.done) { R.flow.step(); R.acc--; }
  if (R.flow.done) rdReplayDone();
}
function rdReplayDone() {
  const R = rd.replay, x = rd.m.hoods[R.hood];
  rd.replay = null;
  rdRender();
  const bar = $('rdeck')?.querySelector('.rcard.on .vb:not(.best) i'), num = $('rdeck')?.querySelector('.rcard.on .vn');
  if (bar && !reduced.matches) {
    const to = bar.style.width, pc = Math.round((R.from / Math.max(1, rd.m.total)) * 100);
    bar.style.transition = 'none'; bar.style.width = pc + '%';
    requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transition = 'width .9s cubic-bezier(.3,.9,.3,1)'; bar.style.width = to; }));
    if (num) { const t0 = performance.now(), step = (now) => { const k = Math.min(1, (now - t0) / 900); num.textContent = String(Math.round(R.from + (R.to - R.from) * k)); if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); }
  }
  toast(x.trySame ? '✓ Same as ideal' : x.tryIdeal ? '✓ As good as ideal' : `${R.to} safe · ideal ${x.ideal}`, x.tryIdeal ? 'good' : '');
  dirty();
}
function endRouteDebrief() {
  if (!rd) return;
  rd = null; rdeck.close(); document.getElementById('rfull')?.remove();
  const el = document.getElementById('rpoint'); if (el) el.remove();
  renderStage();
  ann('Move the patients.');
}
/** The ideal route as a glowing, flowing ghost on top of the player's line. */
function ghostLine(ctx, v, nodes, now) {
  if (!nodes || nodes.length < 2) return;
  const pts = nodes.map((id) => { const n = game.d.nodes[id]; return v.P(n.x, n.y, 0.8); });
  if (pts.some((p) => p[2] <= 0)) return;
  const path = () => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); };
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  path(); ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.lineWidth = 13; ctx.shadowColor = skin.ui['--good']; ctx.shadowBlur = 16; ctx.stroke();
  ctx.shadowBlur = 0;
  path(); ctx.strokeStyle = skin.ui['--good']; ctx.lineWidth = 6; ctx.setLineDash([11, 8]);
  ctx.lineDashOffset = reduced.matches ? 0 : -((now / 35) % 19); ctx.stroke(); ctx.setLineDash([]);
  // arrowhead into the open space
  const [ax, ay] = pts[pts.length - 2], [bx, by] = pts[pts.length - 1], a = Math.atan2(by - ay, bx - ax);
  ctx.fillStyle = skin.ui['--good']; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(bx + 4 * Math.cos(a), by + 4 * Math.sin(a));
  ctx.lineTo(bx - 14 * Math.cos(a - 0.5), by - 14 * Math.sin(a - 0.5)); ctx.lineTo(bx - 14 * Math.cos(a + 0.5), by - 14 * Math.sin(a + 0.5)); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}
function rdOverlay(v, ctx, now) {
  const d = game.d, c = rd.card || { kind: 'rtotal' }, focus = c.kind === 'rhood' ? c.hood : -1;
  const on = (x, y, z) => z > 0 && x >= 0 && x <= v.W && y >= v.A.y && y <= v.A.y + v.A.h;
  // space labels say whose plan each number is (P033): your fill, the ideal's as a ghost value;
  // on a "full" card the full space is red and the ideal's space shows it had room
  const fx = focus >= 0 ? rd.m.hoods[focus] : null, fdv = fx && fx.tries && fx.tryCue ? fx.tryCue : fx;
  const fullSp = fdv && rdCue(fx) === 'full' ? fdv.full : -1, roomSp = fullSp >= 0 ? fdv.room : -1;
  // label anchors, pushed apart when two spaces sit close on screen (narrow phones, tilted views)
  const lp = d.spaces.map((s2) => { const [x0, y] = v.P((s2.x0 + s2.x1) / 2, (s2.y0 + s2.y1) / 2, 0); return [Math.max(62, Math.min(v.W - 62, x0)), y]; });
  for (let i = 0; i < lp.length; i++) for (let j = i + 1; j < lp.length; j++) {
    const dx = lp[j][0] - lp[i][0], need = 124 - Math.abs(dx);
    if (need > 0 && Math.abs(lp[j][1] - lp[i][1]) < 50) { const sg = dx >= 0 ? 1 : -1; lp[i][0] -= sg * need / 2; lp[j][0] += sg * need / 2; }
  }
  for (const s2 of d.spaces) {
    const [x, y] = lp[s2.id];
    const mine = rd.m.fill[s2.id], full = s2.id === fullSp, room = s2.id === roomSp;
    if (full || room) { ctx.save(); ctx.strokeStyle = full ? skin.ui['--bad'] : skin.ui['--good']; ctx.lineWidth = 3; ctx.setLineDash(full ? [] : [6, 4]);
      ctx.beginPath(); ctx.ellipse(x, y + 4, 54, 29, 0, 0, 7); ctx.stroke(); ctx.restore(); }
    label(ctx, W().space[s2.kind], x, y - 14, full ? skin.ui['--bad'] : skin.ui['--good'], 12.5);
    label(ctx, `You ${mine}/${s2.cap}${full ? ' full' : ''}`, x, y + 2, full ? skin.ui['--bad'] : skin.ui['--ink'], 11.5, 750);
    label(ctx, room ? `Ideal ${rd.m.idealFill[s2.id]} · room` : `Ideal ${rd.m.idealFill[s2.id]}`, x, y + 17, skin.ui['--good'], 10.5, 650);
    if (full) markers.push({ kind: 'full', space: s2.id, x, y });
    if (room) markers.push({ kind: 'room', space: s2.id, x, y });
  }
  // the hand's corner points at the full space with a dashed arrow
  if (fullSp >= 0) {
    const at = fdv.at >= 0 ? d.nodes[fdv.at] : null, sp = d.spaces[fullSp];
    if (at) {
      const [ax, ay] = v.P(at.x, at.y, 0.5), [bx, by] = v.P((sp.x0 + sp.x1) / 2, (sp.y0 + sp.y1) / 2, 0);
      const an = Math.atan2(by - ay, bx - ax), ex = bx - 60 * Math.cos(an), ey = by - 32 * Math.sin(an);
      ctx.save(); ctx.strokeStyle = skin.ui['--bad']; ctx.lineWidth = 3; ctx.setLineDash([7, 6]);
      ctx.beginPath(); ctx.moveTo(ax + 26 * Math.cos(an), ay + 26 * Math.sin(an)); ctx.lineTo(ex, ey); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = skin.ui['--bad']; ctx.beginPath(); ctx.moveTo(ex + 6 * Math.cos(an), ey + 6 * Math.sin(an));
      ctx.lineTo(ex - 10 * Math.cos(an - 0.5), ey - 10 * Math.sin(an - 0.5)); ctx.lineTo(ex - 10 * Math.cos(an + 0.5), ey - 10 * Math.sin(an + 0.5)); ctx.closePath(); ctx.fill(); ctx.restore();
    }
  }
  for (const x of rd.m.hoods) {
    const dim = focus >= 0 && focus !== x.hood;
    const lastTry = game.tries.filter((t) => t.hood === x.hood).pop();
    if (x.mine) polyline(ctx, v, x.mine.nodes, HOOD_COL[x.hood], 6, dim ? 0.22 : lastTry ? 0.35 : 0.9, lastTry ? [4, 6] : null);
    if (lastTry) polyline(ctx, v, lastTry.rt.nodes, HOOD_COL[x.hood], 6, dim ? 0.22 : 0.9);
  }
  // the ideal ghosts: every neighbourhood on the overview, the focused one on its card
  for (const x of rd.m.hoods) {
    if (focus >= 0 && focus !== x.hood) continue;
    if (focus < 0 && rdOk(rdCue(x))) continue;
    ghostLine(ctx, v, x.best && x.best.nodes, now);
    const end = x.best && d.nodes[x.best.nodes[x.best.nodes.length - 1]];
    if (end) { const [ex, ey, ez] = v.P(end.x, end.y, 0.8); if (on(ex, ey, ez)) markers.push({ kind: 'ghost', hood: x.hood, x: ex, y: ey }); }
  }
  // the Try again replay: people flowing along the new plan, the redrawn neighbourhood in front
  if (rd.replay) for (const p of rd.replay.flow.packs) {
    const fl = rd.replay.flow, hd = fl.routes[p.r].hood, [wx, wy] = fl.pos(p), [x, y] = v.P(wx, wy, 1);
    ctx.globalAlpha = hd === rd.replay.hood ? 1 : 0.3;
    ctx.fillStyle = HOOD_COL[hd]; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x, y, hd === rd.replay.hood ? 5 : 3.5, 0, 7); ctx.fill(); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  if (rd.drawing >= 0 && rd.draft.length) {
    polyline(ctx, v, rd.draft, HOOD_COL[rd.drawing], 6, 0.9, [8, 6]);
    const end = rd.draft[rd.draft.length - 1];
    for (const n of d.nodes) {
      const next = stepEdge(d, game.outcome.blocked, end, n.id) >= 0 && !rd.draft.includes(n.id);
      if (!next) continue;
      const [x, y] = v.P(n.x, n.y, 0);
      ctx.fillStyle = skin.ui['--accent']; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, 10, 0, 7); ctx.fill(); ctx.stroke();
    }
  }
  for (const h of d.hoods) {
    const n = d.nodes[h.node], [x, y] = v.P(n.x, n.y, 0), x2 = rd.m.hoods[h.id];
    ctx.globalAlpha = focus >= 0 && focus !== h.id ? 0.45 : 1;
    ctx.fillStyle = HOOD_COL[h.id]; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, 14, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = `800 13px ${skin.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(rdOk(rdCue(x2)) ? '✓' : String(h.id + 1), x, y + 0.5);
    ctx.globalAlpha = 1;
  }
}
/** The pointing hand (DOM, so testable): the divergence corner of the focused card, or ✓ at the end of an ideal route. */
function placePoint() {
  let el = document.getElementById('rpoint');
  const c = rd && rd.card;
  if (!rd || !c || c.kind !== 'rhood' || game.stage === 'spot') { if (el) el.remove(); return; }
  const x = rd.m.hoods[c.hood], tc = x.tries && x.tryCue ? x.tryCue : null;
  if (rd.replay) { if (el) el.remove(); return; }     // the result is named after the replay, not before
  const cue = rdCue(x), ok = rdOk(cue);
  const at = rd.drawing >= 0 ? (x.at >= 0 ? x.at : x.best.nodes[0]) : ok ? x.best.nodes[x.best.nodes.length - 1] : tc ? tc.at : x.at;
  if (at < 0) { if (el) el.remove(); return; }
  const key = `${c.hood}:${cue}:${at}:${x.tries}`;
  if (!el || el.dataset.k !== key) {
    if (el) el.remove();
    const wrap = document.createElement('div');
    wrap.innerHTML = deckHand(ok ? '✓ ' + CUE[cue] : rdCueText(x), { ok, id: 'rpoint' });
    el = /** @type {HTMLElement} */ (wrap.firstElementChild);
    el.dataset.k = key;
    $('app').appendChild(el);
  }
  const n = game.d.nodes[at], [px, py, pz] = view.P(n.x, n.y, 0.5);
  const vis = pz > 0 && py > view.A.y && py < view.A.y + view.A.h;
  el.style.transform = `translate(${px}px,${py}px)`; el.style.display = vis ? '' : 'none';
  if (vis) markers.push({ kind: 'pointer', hood: c.hood, node: at, cue, x: px, y: py });
}
/** Show me: the hand on the feature to tap, with its icon. */
function placeShow() {
  let el = document.getElementById('spoint');
  const fid = rs && rs.mode === 3 && game.stage === 'spot' && game.inRound ? rs.showing : -1;
  if (fid < 0 || game.found.has(fid) || goal) { if (el) el.hidden = true; return; }
  const f = game.d.features[fid];
  if (!el || el.dataset.k !== String(fid)) {
    if (el) el.remove();
    const wrap = document.createElement('div');
    wrap.innerHTML = deckHand('Tap it', { id: 'spoint', col: CLS_COLOR[f.cls], icon: icon(f.cls, 20) });
    el = /** @type {HTMLElement} */ (wrap.firstElementChild); el.dataset.k = String(fid);
    $('app').appendChild(el);
  }
  const [x, y, z] = view.P(f.x, f.y, f.z);
  el.hidden = !(z > 0);
  el.style.transform = `translate(${x}px,${y}px)`;
  if (z > 0) markers.push({ kind: 'show', fid, x, y });
}

// ---------------------------------------------------------------- TRIAGE
const TYPE_COL = { icu: '#c2185b', surgery: '#d9480f', dialysis: '#2b6cb0', general: '#2f855a', water: '#0284c7', food: '#a16207', power: '#7c3aed' };
function tokLabel(t) { return t.kind === 'truck' ? W().truck[t.type] : W().patient[t.type]; }
function late(i) {
  const t = game.sc.tokens[i], a = game.assign[i];
  return t.kind === 'patient' && a >= 0 && game.sc.dests[a].etaP > DEADLINE[t.type];
}
const glyph = (t) => (t.kind === 'truck' ? supplyIcon(t.type, 15) : String(POINTS[t.type]));
/** A supply as an icon with its state: ✓ there, ✕ missing. */
const needIc = (type, ok, words) => `<span class="need ${ok ? 'met' : ''}" role="img" aria-label="${words} ${ok ? 'supplied' : 'missing'}">${supplyIcon(type, 14)}${ok ? '✓' : '✕'}</span>`;
/** Waiting groups of one type collapse into one chip with a count. */
function yardHtml(hTok = new Set()) {
  const sc = game.sc, seen = new Map();
  sc.tokens.forEach((t, i) => {
    if (game.assign[i] >= 0) return;
    const k = t.kind + t.type;
    if (!seen.has(k)) seen.set(k, { t, i, n: 0, sel: false });
    const g = seen.get(k); g.n++;
    if (selTok === i) g.sel = true;
  });
  return [...seen.values()].map(({ t, i, n, sel }) => {
    const id = sel ? selTok : i;
    const req = t.kind === 'patient' && REQUIRES[t.type];
    const sub = t.kind === 'truck' ? 'supply' : `≤${DEADLINE[t.type]} min`;
    const hinted = sc.tokens.some((t2, j) => hTok.has(j) && t2.kind + t2.type === t.kind + t.type);
    return `<button type="button" class="tok ${sel ? 'sel' : ''} ${hinted ? 'hint' : ''}" data-tok="${id}" style="--c:${TYPE_COL[t.type]}" aria-pressed="${sel}" aria-label="${tokLabel(t)}, ${n} waiting, ${t.kind === 'truck' ? 'supply' : `${req ? 'needs ' + req + ', ' : ''}within ${DEADLINE[t.type]} min`}"><span class="dot">${glyph(t)}</span><span class="tl"><b>${tokLabel(t)}${req ? ` <span class="nreq">${supplyIcon(req, 12)}</span>` : ''}</b><small>${sub}${n > 1 ? ' · ×' + n : ''}</small></span></button>`;
  }).join('');
}
function triagePanel() {
  if (game.stage === 'done' && td) { dPanel(); return; }
  const sc = game.sc, P = $('panel'), done = game.stage === 'done';
  const hm = hintMoves || [], hTok = new Set(hm.filter((x) => game.assign[x.tok] === x.from).map((x) => x.tok)), hDest = new Set(hm.map((x) => x.to));
  const sup = new Set();
  sc.tokens.forEach((t, i) => { const a = game.assign[i]; if (t.kind === 'truck' && a >= 0 && sc.dests[a].etaT != null) sup.add(a + ':' + t.type); });
  const can = selTok >= 0 ? sc.dests.map((_, k) => game.check(selTok, k).ok) : [];
  const dests = sc.dests.map((D, k) => {
    const used = sc.tokens.filter((t, i) => t.kind === 'patient' && game.assign[i] === k).length;
    const inn = sc.tokens.map((t, i) => (game.assign[i] === k
      ? `<button type="button" class="pin ${selTok === i ? 'sel' : ''} ${late(i) ? 'late' : ''} ${hTok.has(i) ? 'hint' : ''}" data-tok="${i}" style="--c:${TYPE_COL[t.type]}" aria-label="${tokLabel(t)}${late(i) ? ', arrives late' : ''}. Tap to move.">${glyph(t)}</button>` : '')).join('');
    const eta = D.etaP == null ? '<b style="color:var(--bad)">Cut off by closed roads</b>'
      : `Patients ${D.etaP} min · trucks ${D.etaT == null ? 'cut off' : D.etaT + ' min'}`;
    const needs = D.needs.map((n) => needIc(n, sup.has(k + ':' + n), W().truck[n])).join(' ');
    const acc = D.kind === 'shelter' ? `${W().patient.general} only` : 'any group';
    return `<div class="dest ${D.etaP == null ? 'cut' : ''} ${can[k] ? 'can' : ''} ${hDest.has(k) && !can.length ? 'hintdest' : ''}" data-dest="${k}" role="button" tabindex="0" aria-label="Send to ${W().dest[k]}">
      <div class="h"><span>${W().dest[k]}</span><span class="beds">${used}/${D.beds} beds</span></div>
      <div class="m">${eta} · takes ${acc}</div><div class="needs">${needs}</div>${inn ? `<div class="in">${inn}</div>` : ''}</div>`;
  }).join('');
  const sent = game.assign.filter((a) => a >= 0).length;
  $('status').textContent = done ? 'Dispatched' : `${sent} of ${sc.tokens.length} sent`;
  const yard = yardHtml(hTok);
  const lost = `<span class="lostrow"><b>${W().origin}</b>${needIc('power', false, 'power')}${needIc('water', false, 'water')}</span>`;
  P.innerHTML = `<p class="lead">${selTok >= 0 ? `Now tap where <b>${tokLabel(sc.tokens[selTok])}</b> should go.` : `${lost}Move each group somewhere that can take it in time.`}</p>
    <div class="needkey" aria-hidden="true"><span>${W().patient.icu} needs ${supplyIcon('power', 14)}</span><span>${W().patient.dialysis} needs ${supplyIcon('water', 14)}</span></div>
    <div id="yard" aria-label="Waiting">${yard || '<span class="empty">Everyone has somewhere to go.</span>'}</div>
    ${dests}
    <div class="row"><button class="btn" id="dispatch" type="button" ${done ? 'disabled' : ''}>Dispatch</button></div>
    <p class="fine">Numbers are priority points. All patients here are synthetic.</p>`;
  P.querySelectorAll('[data-tok]').forEach((el) => bindTok(el));
  P.querySelectorAll('[data-dest]').forEach((el) => {
    el.addEventListener('click', (ev) => { if (ev.target.closest('[data-tok]')) return; placeAt(+el.getAttribute('data-dest')); });
    el.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); placeAt(+el.getAttribute('data-dest')); } });
  });
  $('yard').addEventListener('click', (ev) => { if (!ev.target.closest('[data-tok]') && selTok >= 0) placeAt(-1); });
  $('dispatch').onclick = dispatch;
}
function placeAt(dest) {
  if (selTok < 0 || game.stage !== 'triage') return;
  const t = game.sc.tokens[selTok];
  if (dest >= 0) {
    const c = game.check(selTok, dest);
    if (!c.ok) {
      toast(c.why === 'cut' ? 'No road gets there' : c.why === 'full' ? 'No beds left there' : `${W().dest[dest]} cannot take ${tokLabel(t)}`, 'bad');
      return;
    }
  }
  const r = game.apply([EV.ASSIGN, tds(), selTok, dest + 1]);
  if (!r) return;
  if (r.late) toast(`${tokLabel(t)} will arrive too late`, 'bad');
  else if (dest >= 0) toast(`${tokLabel(t)} → ${W().dest[dest]}`, 'good');
  selTok = -1;
  triagePanel();
}
function bindTok(el) {
  const i = +el.getAttribute('data-tok');
  let sx = 0, sy = 0, ghost = null, id = -1;
  el.addEventListener('pointerdown', (e) => {
    if (game.stage !== 'triage') return;
    id = e.pointerId; sx = e.clientX; sy = e.clientY;
    try { el.setPointerCapture(id); } catch {}
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    if (!ghost && Math.hypot(e.clientX - sx, e.clientY - sy) > 8) {
      ghost = /** @type {HTMLElement} */ (el.cloneNode(true)); ghost.classList.add('ghost'); $('app').appendChild(ghost);
      selTok = i;
    }
    if (ghost) { ghost.style.left = (e.clientX - 40) + 'px'; ghost.style.top = (e.clientY - 22) + 'px'; }
  });
  const end = (e) => {
    if (e.pointerId !== id) return;
    id = -1;
    if (ghost) {
      ghost.remove(); ghost = null;
      const tgt = document.elementFromPoint(e.clientX, e.clientY);
      const dest = tgt && tgt.closest('[data-dest]');
      if (dest) placeAt(+dest.getAttribute('data-dest'));
      else if (tgt && tgt.closest('#yard')) placeAt(-1);
      else { selTok = -1; triagePanel(); }
      e.preventDefault();
      el._dragged = true;
    }
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', (e) => { if (ghost) { ghost.remove(); ghost = null; } id = -1; });
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    if (el._dragged) { el._dragged = false; return; }
    selTok = selTok === i ? -1 : i;
    triagePanel();
  });
}
function dispatch() {
  const r = game.apply([EV.DISPATCH, tds()]);
  if (!r) return;
  selTok = -1; hintMoves = null;
  clearTimeout(toastT); $('toast').className = 'off';
  td = { m: triageDebrief(game), k: 0, view: 'you', fixed: new Set() };
  game.apply([EV.DEBRIEF, tds(), 2, Math.min(255, game.dispatches.length - 1)]);
  if (td.m.moves.length) game.apply([EV.DEBRIEF, tds(), 3, 0]);
  triagePanel();
  $('panel').scrollTop = 0;
  ann(td.m.moves.length ? `${r.score} of ${td.m.best} points. ${td.m.moves.length} to move.` : `${r.score} points: the best possible.`);
  saveLocal();
}

// ---------------------------------------------------------------- DISPATCH DEBRIEF (P032: arrows to where it should have gone)
const WHY = {
  late: () => '⏱ late', stayed: () => 'waited', 'no-power': () => `${supplyIcon('power', 13)}✕`, 'no-water': () => `${supplyIcon('water', 13)}✕`,
  full: () => 'no bed', cut: () => '✕ road', accepts: () => '✕ type', bed: () => 'bed', better: () => 'needed', unneeded: () => 'not needed'
};
const shortDest = (k) => (k < 0 ? 'Wait' : W().dest[k].split(' ')[0]);
function dPanel() {
  const P = $('panel'), sc = game.sc, m = td.m, best = td.view === 'best';
  // "Here" (P033): moves the player has made in the debrief are applied to their plan, as practice
  const asg = best ? m.assign : dPlan(), mv = new Map(m.moves.map((x, k) => [x.tok, k]));
  const pinOf = (t, i) => {
    const k = mv.get(i), fixed = k != null && td.fixed.has(k), cls = k == null ? '' : best || fixed ? 'moved' : 'wrong';
    return `<button type="button" class="pin ${cls}" data-tok="${i}" ${k != null && !fixed ? `data-move="${k}"` : ''} style="--c:${TYPE_COL[t.type]}" aria-label="${tokLabel(t)}${k != null && !fixed && !best ? '. Tap to move it to its best place' : ''}">${glyph(t)}</button>`;
  };
  const slots = (k2) => (best ? '' : m.moves.map((x, k) => (x.to === k2 && !td.fixed.has(k) ? `<span class="pin slot" data-slot="${k}" style="--c:${TYPE_COL[x.type]}" aria-hidden="true">${glyph(sc.tokens[x.tok])}</span>` : '')).join(''));
  const sup = new Set();
  sc.tokens.forEach((t, i) => { const a = asg[i]; if (t.kind === 'truck' && a >= 0 && sc.dests[a].etaT != null) sup.add(a + ':' + t.type); });
  const dests = sc.dests.map((D, k) => {
    const inn = sc.tokens.map((t, i) => (asg[i] === k ? pinOf(t, i) : '')).join('') + slots(k);
    const used = sc.tokens.filter((t, i) => t.kind === 'patient' && asg[i] === k).length;
    return `<div class="dest ${D.etaP == null ? 'cut' : ''}" data-ddest="${k}"><div class="h"><span>${W().dest[k]}</span><span class="beds">${used}/${D.beds} beds</span></div>
      <div class="needs">${D.needs.map((n) => needIc(n, sup.has(k + ':' + n), W().truck[n])).join(' ')}${D.etaP != null ? `<span class="tag">⏱ ${D.etaP} min</span>` : '<span class="need">✕ cut off</span>'}</div>${inn ? `<div class="in">${inn}</div>` : ''}</div>`;
  }).join('');
  const waiting = sc.tokens.map((t, i) => (asg[i] < 0 ? pinOf(t, i) : '')).join('') + slots(-1);
  const left = m.moves.filter((_, k) => !td.fixed.has(k)).length, youNow = td.fixed.size ? evaluate(sc, asg).score : m.you;
  const mvx = left || best ? m.moves[td.k] : null, mt = mvx && sc.tokens[mvx.tok];
  const step = mvx ? `<div class="dstep"><button class="ibtn" id="dprev" type="button" aria-label="Previous" ${td.k ? '' : 'disabled'}>‹</button>
      <span class="dchip on" data-mk="${td.k}" style="--c:${TYPE_COL[mvx.type]}"><span class="dot">${glyph(mt)}</span><span class="dl">${shortDest(mvx.from)} → <b>${shortDest(mvx.to)}</b></span>${best ? '' : `<span class="why">${WHY[mvx.why] ? WHY[mvx.why]() : mvx.why}</span>`}</span>
      <span class="dn">${td.k + 1}/${m.moves.length}</span><button class="ibtn" id="dnext" type="button" aria-label="Next" ${td.k < m.moves.length - 1 ? '' : 'disabled'}>›</button></div>` : '';
  $('status').textContent = `You ${best ? m.you : youNow} → Best ${m.best}`;
  P.innerHTML = `${deckVs(best ? m.you : youNow, m.best, Math.max(1, m.best), { best: 'Best', unit: 'points' })}
    ${m.moves.length ? `<div class="drow"><div class="seg" role="group" aria-label="Show">${['you', 'best'].map((v2) => `<button type="button" data-dv="${v2}" aria-pressed="${td.view === v2}">${v2 === 'you' ? 'You' : '▶ Best'}</button>`).join('')}</div><button class="lchip" type="button" data-links aria-pressed="${linksPref()}"><i aria-hidden="true"></i>Show links</button></div>${step || (!best && !left ? '<div class="dok"><i aria-hidden="true">✓</i>All moved: the best plan</div>' : '')}`
    : `<div class="dok"><i aria-hidden="true">✓</i>Best possible dispatch!</div>`}
    <div id="dyard" class="dest ${waiting ? '' : 'emp'}" data-ddest="-1"><div class="h"><span>Waiting</span></div>${waiting ? `<div class="in">${waiting}</div>` : ''}</div>
    ${dests}
    <div class="row"><button class="btn alt" id="dretry" type="button" ${m.moves.length ? '' : 'hidden'}>Try again</button><button class="btn" id="dsum" type="button">Summary →</button></div>`;
  const focusMove = (k) => {
    td.k = Math.max(0, Math.min(m.moves.length - 1, k));
    game.apply([EV.DEBRIEF, tds(), 3, td.k]);
    const top = P.scrollTop; dPanel(); P.scrollTop = top;
    requestAnimationFrame(() => dArrows(true));
  };
  const pv = document.getElementById('dprev'), nx = document.getElementById('dnext');
  if (pv) pv.onclick = () => focusMove(td.k - 1);
  if (nx) nx.onclick = () => focusMove(td.k + 1);
  P.querySelectorAll('[data-dv]').forEach((b) => b.addEventListener('click', () => dView(b.getAttribute('data-dv'))));
  $('dretry').onclick = () => {
    if (!game.apply([EV.REDO, tds()])) return;
    hintMoves = td.m.moves; td = null; selTok = -1;
    renderStage(); toast('Move the pulsing ones', 'good');
  };
  $('dsum').onclick = () => finalCard();
  // learn by doing: tap the misplaced pin, its dashed slot or the hand to move it there
  P.querySelectorAll('.pin[data-move]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); if (td.view === 'you') fixMove(+b.getAttribute('data-move')); }));
  P.querySelectorAll('.pin.slot[data-slot]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); fixMove(+b.getAttribute('data-slot')); }));
  P.querySelectorAll('[data-links]').forEach((b) => b.addEventListener('click', () => { const on = !linksPref(); store.set('brace.pref.links', on ? '1' : '0'); b.setAttribute('aria-pressed', String(on)); dArrows(false); }));
  requestAnimationFrame(() => dArrows(false));
}
/** "Show links" (P033), the same remembered preference as the reveal's leader lines. */
const linksPref = () => store.get('brace.pref.links') !== '0';
/** The player's plan with the moves made in the debrief applied. */
function dPlan() {
  const a = game.assign.slice();
  for (const k of td.fixed) { const x = td.m.moves[k]; a[x.tok] = x.to; }
  return a;
}
/** "Here" (P033): move one misplaced token to its best place, animated; the You bar follows. Practice: the first score stands. */
function fixMove(k) {
  if (!td || td.view !== 'you' || td.fixed.has(k) || !td.m.moves[k]) return;
  const P_ = $('panel'), x = td.m.moves[k];
  if (!game.apply([EV.DEBRIEF, tds(), 5, x.tok])) return;
  const before = new Map([...P_.querySelectorAll('.pin[data-tok]')].map((e) => [e.getAttribute('data-tok'), e.getBoundingClientRect()]));
  const was = td.fixed.size ? evaluate(game.sc, dPlan()).score : td.m.you;
  td.fixed.add(k);
  const n = td.m.moves.length, nx = nextFix(game.sc, game.assign, td.m.moves, td.fixed);
  if (nx >= 0) td.k = nx;
  const top = P_.scrollTop; dPanel(); P_.scrollTop = top;
  const now = evaluate(game.sc, dPlan()).score;
  ann(`${tokLabel(game.sc.tokens[x.tok])} moved to ${x.to < 0 ? 'wait' : W().dest[x.to]}. ${now} of ${td.m.best} points.`);
  if (td.fixed.size === n) toast('✓ Same as the best plan', 'good');
  if (reduced.matches) return;
  const e = P_.querySelector(`.pin[data-tok="${x.tok}"]`), a = before.get(String(x.tok));
  if (e && a) { const b = e.getBoundingClientRect(); e.style.transition = 'none'; e.style.transform = `translate(${a.left - b.left}px,${a.top - b.top}px)`; e.style.zIndex = '3';
    requestAnimationFrame(() => requestAnimationFrame(() => { e.style.transition = 'transform .6s cubic-bezier(.3,.9,.3,1)'; e.style.transform = ''; })); }
  const bar = P_.querySelector('.vs .vb:not(.best) i');
  if (bar) { const to = bar.style.width; bar.style.transition = 'none'; bar.style.width = Math.round((was / Math.max(1, td.m.best)) * 100) + '%';
    requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transition = 'width .7s ease-out'; bar.style.width = to; })); }
}
/** Switch between the player's dispatch and the best one; pins fly to their new places (the replay of the ideal). */
function dView(v2) {
  if (!td || td.view === v2) return;
  const P = $('panel'), before = new Map([...P.querySelectorAll('.pin[data-tok]')].map((e) => [e.getAttribute('data-tok'), e.getBoundingClientRect()]));
  td.view = v2;
  if (v2 === 'best') game.apply([EV.DEBRIEF, tds(), 4, 0]);
  dPanel();
  if (reduced.matches) return;
  for (const e of P.querySelectorAll('.pin[data-tok]')) {
    const a = before.get(e.getAttribute('data-tok')), b = e.getBoundingClientRect();
    if (!a || (Math.abs(a.left - b.left) < 1 && Math.abs(a.top - b.top) < 1)) continue;
    e.style.transition = 'none'; e.style.transform = `translate(${a.left - b.left}px,${a.top - b.top}px)`; e.style.zIndex = '3';
    requestAnimationFrame(() => requestAnimationFrame(() => { e.style.transition = 'transform .7s cubic-bezier(.3,.9,.3,1)'; e.style.transform = ''; }));
  }
}
/** One arrow per misplaced token, from where it went to where it should have gone; the hand at the focused one. */
function dArrows(scroll) {
  const P = $('panel');
  if (!td || game.stage !== 'done') return;
  P.querySelectorAll('.darrows, #dpoint').forEach((e) => e.remove());
  if (td.view !== 'you' || !td.m.moves.length) return;
  const pr = P.getBoundingClientRect(), W2 = P.scrollWidth, H2 = P.scrollHeight;
  const at = (e) => { const r = e.getBoundingClientRect(); return [r.left - pr.left + r.width / 2 + P.scrollLeft, r.top - pr.top + r.height / 2 + P.scrollTop]; };
  const svgNS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', 'darrows'); svg.setAttribute('width', String(W2)); svg.setAttribute('height', String(H2)); svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<defs><marker id="dah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${skin.ui['--bad']}"/></marker></defs>`;
  let focus = null;
  const all = linksPref();
  td.m.moves.forEach((x, k) => {
    const a = P.querySelector(`.pin[data-move="${k}"]`), b = P.querySelector(`.pin.slot[data-slot="${k}"]`);
    if (!a || !b || (!all && k !== td.k)) return;
    const [x0, y0] = at(a), [x1, y1] = at(b), bend = Math.min(W2 - Math.max(x0, x1) - 8, 70 + 10 * k);
    const pth = document.createElementNS(svgNS, 'path');
    pth.setAttribute('d', `M${x0 + 18} ${y0}C${Math.max(x0, x1) + bend} ${y0} ${Math.max(x0, x1) + bend} ${y1} ${x1 + 20} ${y1}`);
    pth.setAttribute('class', 'darrow' + (k === td.k ? ' on' : '')); pth.setAttribute('marker-end', 'url(#dah)'); pth.setAttribute('data-move', String(k));
    if (k === td.k) { focus = [x1, y1, b]; svg.dataset.on = String(k); }
    svg.appendChild(pth);
  });
  const onP = svg.querySelector('.darrow.on'); if (onP) svg.appendChild(onP);   // the focused arrow on top
  P.appendChild(svg);
  if (focus) {
    const x = td.m.moves[td.k], wrap = document.createElement('div');
    wrap.innerHTML = deckHand(x.to < 0 ? 'Tap: wait here' : 'Tap: move here', { id: 'dpoint', ok: true });
    const h = /** @type {HTMLElement} */ (wrap.firstElementChild);
    h.classList.add('act');
    h.addEventListener('click', () => fixMove(td.k));
    requestAnimationFrame(() => {     // keep the label inside the panel
      const lb = h.querySelector('b'); if (!lb) return;
      const r = lb.getBoundingClientRect(), pr2 = P.getBoundingClientRect(), dx = Math.max(0, pr2.left + 6 - r.left) - Math.max(0, r.right - (pr2.right - 6));
      if (dx) lb.style.transform = `translateX(calc(-50% + ${dx}px))`;
    });
    h.style.transform = `translate(${focus[0]}px,${focus[1]}px)`;
    P.appendChild(h);
    if (scroll) focus[2].scrollIntoView({ block: 'center', behavior: reduced.matches ? 'auto' : 'smooth' });
  }
}
function finalCard() {
  const s = game.spotStats(), e = game.evac, t = game.triage;
  const bytes = game.bytes();
  showResult(`<div class="kicker">${game.d.name} · district #${game.seed.toString(16)}</div><h2>Your ${W().hazard[hazard]} plan</h2>
    <table class="w"><tr><td>Features spotted</td><td>${s.found}/${s.total}</td></tr><tr><td>Label accuracy</td><td>${s.precision}%</td></tr>
    <tr><td>${W().braced} ${W().building}s</td><td>${game.braced.size}</td></tr><tr><td>${W().building[0].toUpperCase() + W().building.slice(1)}s failed</td><td>${game.outcome.collapsed.size}</td></tr>
    <tr><td>Evacuated in 10 min</td><td>${e.pct}%</td></tr><tr><td>Triage points</td><td>${t.score}/${game.best.score}</td></tr></table>
    <p>${game.labels.length} labels · ${bytes.length} bytes · on this device only. Synthetic demo labels.</p>
    <div class="row"><button class="btn alt" id="fexport" type="button">Export labels</button><button class="btn alt" id="fsame" type="button">Replay district</button></div>`,
  'Play a new district', () => newGame(rndSeed()));
  $('fexport').onclick = () => { $('result').hidden = true; exportLabels(); };
  $('fsame').onclick = () => { $('result').hidden = true; newGame(game.seed); };
}
const BUILD = `brace ${VERSION} (lightweight)`;
function saveLocal() {
  store.set('brace.last', JSON.stringify({ summary: game.summary(), log: toB64(game.bytes()), build: BUILD, at: new Date().toISOString() }));
  store.set('brace.labels', JSON.stringify(cocoExport(game)));
}

// ---------------------------------------------------------------- sheets
let resultNext = null;
function showResult(html, btn, next) {
  $('resultbox').innerHTML = html + `<button class="btn wide" id="resnext" type="button">${btn}</button>`;
  resultNext = next;
  $('result').hidden = false;
  $('resnext').onclick = () => { $('result').hidden = true; const n = resultNext; resultNext = null; if (n) n(); };
  ann($('resultbox').querySelector('h2')?.textContent || '');
  $('resnext').focus({ preventScroll: true });
}
function exportLabels() {
  if (typeof exportHead === 'function') exportHead();
  const json = JSON.stringify(game ? cocoExport(game) : JSON.parse(store.get('brace.labels') || '{}'), null, 1);
  $('exporttext').value = json;
  $('exportsheet').hidden = false;
}
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('exporttext').value); toast('Copied'); }
  catch { $('exporttext').select(); toast('Select all and copy'); }
};
$('download').onclick = () => {
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([$('exporttext').value], { type: 'application/json' }));
    a.download = `brace-labels-${game ? game.seed.toString(16) : 'last'}.json`;
    document.body.appendChild(a); a.click(); a.remove();
  } catch { toast('Download blocked here; use Copy', 'bad'); }
};
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => { b.closest('.sheet').hidden = true; if (b.closest('#settings')) setPaused(false); }));
function segs() {
  const s = $('skinseg'), h = $('hazseg');
  s.innerHTML = SKINS.map((k) => `<button type="button" data-skin="${k.id}" aria-pressed="${k === skin}">${k.name}</button>`).join('');
  h.innerHTML = [['quake', 'Earthquake'], ['flood', 'Flood']].map(([id, n]) => `<button type="button" data-haz="${id}" aria-pressed="${id === hazard}">${n}</button>`).join('');
  s.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { skin = skinById(b.getAttribute('data-skin')); store.set('brace.skin', skin.id); applySkin(); }));
  h.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { hazard = b.getAttribute('data-haz') === 'flood' ? 'flood' : 'quake'; store.set('brace.hazard', hazard); segs(); toast('Applies to the next district'); }));
  $('labelinfo').textContent = game ? `${game.labels.length} labels in this district, on this device only.` : 'No labels yet.';
  $('skillinfo').innerHTML = `${pips(skill.level)} Level ${skill.level} of 5 · ${INTRO_ORDER.filter((k) => skill.intro & (1 << k)).length} of 5 risk types learned`;
  $('buildv').textContent = BUILD;
  $('skipblock').hidden = !game || game.stage !== 'spot';
}
$('mbtn').onclick = () => { segs(); $('settings').hidden = false; setPaused(true, true); };
$('export').onclick = () => { $('settings').hidden = true; exportLabels(); };
/** The export sheet's heading and line (it serves labels, results and the game log). */
let exportDefault = null;
function exportHead(h, p) {
  const sh = $('exportsheet'), H2 = sh.querySelector('h2'), P0 = sh.querySelector('p');
  if (!exportDefault) exportDefault = [H2.textContent, P0.textContent];
  H2.textContent = h ?? exportDefault[0]; P0.textContent = p ?? exportDefault[1];
}
/** "Copy my last game" (P033): the log, the skill and what each round taught, as JSON on the clipboard (textarea fallback). */
$('copylog').onclick = async () => {
  if (game && game.log.length && (game.outcome || game.stage === 'done')) saveLocal();
  let last = null; try { last = JSON.parse(store.get('brace.last') || 'null'); } catch { last = null; }
  const txt = JSON.stringify(gameDump(last, skill, BUILD), null, 1);
  exportHead('Your last game', 'The event log and what each round taught. On this device only; nothing is sent.');
  $('exporttext').value = txt; $('settings').hidden = true; $('exportsheet').hidden = false;
  try { await navigator.clipboard.writeText(txt); toast('Copied your last game', 'good'); } catch { $('exporttext').select(); toast('Select all and copy'); }
};
$('aboutbtn').onclick = () => { $('about').hidden = false; };
$('aboutbtn2').onclick = () => { $('settings').hidden = true; $('about').hidden = false; };
$('newgame').onclick = () => { $('settings').hidden = true; $('intro').hidden = true; newGame(rndSeed()); };
$('begin').onclick = () => { $('intro').hidden = true; running = true; lastNow = 0; startRound(); dirty(); };
$('resetskill').onclick = () => { skill = newSkill(); store.set('brace.skill', saveSkill(skill)); $('settings').hidden = true; setPaused(false); toast('Training reset. It starts again in the next district.'); };
$('skipblock').onclick = () => { $('settings').hidden = true; setPaused(false); if (game && game.stage === 'spot') endSpot(); };
$('resume').onclick = () => setPaused(false);
$('pbtn').onclick = () => setPaused(!paused);
$('finish').onclick = () => {
  if (!game || game.stage !== 'spot') return;
  if (!game.inRound) { endSpot(); return; }
  const st = game.roundStats();
  if (st.found < st.total && rs && !rs.hold) timeUp(2); else endRound(2);
};
function setPaused(v, quiet) {
  if (!running) return;
  paused = v;
  $('pbtn').setAttribute('aria-pressed', String(v));
  if (!quiet) $('paused').hidden = !v;
  if (!v) $('paused').hidden = true;
  ann(v ? 'Paused' : 'Resumed');
  dirty();
}
document.addEventListener('visibilitychange', () => { if (document.hidden && running) setPaused(true); });
addEventListener('keydown', (e) => {
  if ((e.key === 'p' || e.key === 'P') && running) { e.preventDefault(); setPaused(!paused); }
});
// Seed choice only; the game itself never calls Math.random. ?seed=N pins the
// first district (tests, shared challenges).
let pinned = Number.parseInt(new URLSearchParams(location.search).get('seed') || '', 10);
function rndSeed() {
  if (Number.isFinite(pinned) && pinned >= 0) { const s = pinned >>> 0; pinned = NaN; return s; }
  return (Math.random() * 0xffffffff) >>> 0;
}

// ---------------------------------------------------------------- camera controls
const clampCam = clampView;
const nudge = (f) => { const g = { ...(goal || cam) }; f(g); goal = clampCam(g); if (reduced.matches) { cam = goal; goal = null; } dirty(); };
$('rotl').onclick = () => nudge((g) => { g.yaw -= Math.PI / 4; });
$('rotr').onclick = () => nudge((g) => { g.yaw += Math.PI / 4; });
$('zin').onclick = () => nudge((g) => { g.dist /= 1.35; });
$('zout').onclick = () => nudge((g) => { g.dist *= 1.35; });

// ---------------------------------------------------------------- pointer input on the map
const ptrs = new Map();
let gesture = null;
const cv = $('cv');
cv.addEventListener('pointerdown', (e) => {
  if (!game || paused) return;
  if (document.getElementById('rlegend') && ptrs.size === 0) closeLegend();
  try { cv.setPointerCapture(e.pointerId); } catch {}
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
  if (ptrs.size === 2) gesture = { kind: 'two', ...twoState(), cam: { ...cam } };
  else if (ptrs.size === 1) gesture = { kind: 'one', moved: false, cam: { ...cam } };
  goal = null;
});
function twoState() {
  const [a, b] = [...ptrs.values()];
  return { d: Math.hypot(a.x - b.x, a.y - b.y), ang: Math.atan2(b.y - a.y, b.x - a.x) };
}
cv.addEventListener('pointermove', (e) => {
  const p = ptrs.get(e.pointerId);
  if (!p || !gesture) return;
  p.x = e.clientX; p.y = e.clientY;
  const st = game.stage;
  if (!(st === 'spot' || st === 'score' || (st === 'route' && rv) || rd)) { if (Math.hypot(p.x - p.x0, p.y - p.y0) > 10) gesture.moved = true; return; }
  if (gesture.kind === 'two' && ptrs.size >= 2) {
    const s = twoState();
    cam = clampCam({ ...gesture.cam, dist: gesture.cam.dist * (gesture.d / Math.max(20, s.d)), yaw: gesture.cam.yaw - (s.ang - gesture.ang) });
    gesture.moved = true; dirty();
  } else if (gesture.kind === 'one') {
    const dx = p.x - p.x0, dy = p.y - p.y0;
    if (!gesture.moved && Math.hypot(dx, dy) < 9) return;
    gesture.moved = true;
    const A = view.area(inset), mpp = gesture.cam.dist / (1.15 * A.h);
    const c = gesture.cam, cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
    const k = 1 / Math.max(0.35, Math.sin(c.pitch));   // screen-down covers more ground when tilted
    cam = clampCam({ ...c, tx: c.tx + (-dx * cy + dy * sy * k) * mpp, ty: c.ty + (dx * sy + dy * cy * k) * mpp });
    dirty();
  }
});
const up = (e) => {
  const p = ptrs.get(e.pointerId);
  ptrs.delete(e.pointerId);
  if (!p || !gesture) return;
  if (gesture.kind === 'one' && !gesture.moved && ptrs.size === 0) tapAt(p.x, p.y);
  if (ptrs.size === 0) gesture = null;
};
cv.addEventListener('pointerup', up);
cv.addEventListener('pointercancel', (e) => { ptrs.delete(e.pointerId); gesture = null; });
cv.addEventListener('wheel', (e) => { e.preventDefault(); if (game && (game.stage === 'spot' || game.stage === 'score' || rv || rd)) nudge((g) => { g.dist *= e.deltaY > 0 ? 1.12 : 1 / 1.12; }); }, { passive: false });

function tapAt(x, y) {
  if (paused || !game) return;
  const r = cv.getBoundingClientRect();
  const px = x - r.left, py = y - r.top;
  if (rd) { if (rd.drawing >= 0) rdTap(px, py); return; }
  if (game.stage === 'spot') spotTap(px, py);
  else if (game.stage === 'score' && game.changed) {
    const b = view.pick(px, py);
    sel = b; scorePanel(); dirty();
    if (b >= 0) ann(`${W().building} ${b} selected, score ${game.scores()[b].score}`);
  } else if (game.stage === 'route' && rv) {
    // tap a building on the map: open its card, if it has one
    closeLegend();
    const b = view.pick(px, py);
    // on the overview a first tap links the building to its cell; a second tap opens its card, if it has one
    if (rv.card.kind === 'overview' && b >= 0 && b !== deck.sel && game.d.buildings[b].use !== 'hospital') { deck.select(b); ann(`${W().building} ${b}: risk ${rv.m.risk[b]}`); dirty(); return; }
    const i = rv.m.cards.findIndex((c) => (c.kind === 'failed' ? c.bid === b : (c.list || []).some((x) => x.bid === b)));
    if (b >= 0 && i >= 0) deck.go(i, true);
  } else if (game.stage === 'route' && !flow) routeTap(px, py);
}

// ---------------------------------------------------------------- drawing
function dirty() { needDraw = true; if (!raf) raf = requestAnimationFrame(frame); }
function frame(now) {
  raf = 0;
  const dt = Math.min(0.1, (now - (lastNow || now)) / 1000); lastNow = now;
  let anim = false;
  if (game && running && !paused) {
    if (game.stage === 'spot' && game.inRound && rs) {
      const before = Math.floor(clockMs / 1000), cfg = game.round.cfg;
      clockMs += dt * 1000;
      if (Math.floor(clockMs / 1000) !== before) spotHud();
      if (!rs.hold && rs.mode < 2 && clockMs >= rs.end) timeUp(1);
      else if (!rs.hold && rs.mode < 3 && !flash && rs.auto < cfg.hints && clockMs - rs.last >= cfg.idle * 1000) autoHint(1);
      anim = true;
    } else clockMs += dt * 1000;
    if (flow) { flowTick(dt); anim = anim || (!!flow && !flow.done); }
    if (rd && rd.replay) { rdReplayTick(dt); anim = true; }
  }
  if (goal) {
    const k = 1 - Math.pow(0.001, dt);
    let dyaw = goal.yaw - cam.yaw;
    cam = { tx: cam.tx + (goal.tx - cam.tx) * k, ty: cam.ty + (goal.ty - cam.ty) * k, yaw: cam.yaw + dyaw * k,
      pitch: cam.pitch + (goal.pitch - cam.pitch) * k, dist: cam.dist + (goal.dist - cam.dist) * k };
    if (Math.abs(goal.dist - cam.dist) < 0.5 && Math.abs(dyaw) < 0.002 && Math.abs(goal.tx - cam.tx) < 0.2 && Math.abs(goal.pitch - cam.pitch) < 0.002) { cam = goal; goal = null; }
    anim = true;
  }
  pulses = pulses.filter((p) => now - p.at < 900);
  if (flash && !flash.until && !goal) flash.until = now + 1200;
  if (flash && flash.until && now > flash.until) flash = null;
  placeFlash();
  if (flash) anim = true;
  if (pulses.length) anim = true;
  if ((rd && !reduced.matches) || (rs && rs.mode === 3) || (rv && rv.shown && !reduced.matches)) anim = true;
  if (game && skin.world.glow && game.stage === 'spot' && !reduced.matches) anim = true;
  if (game && (needDraw || anim)) draw(now);
  needDraw = false;
  if (anim) raf = requestAnimationFrame(frame);
}
/** The hint flash is a DOM ring over the feature (CSS pulse; a static outline
 *  under prefers-reduced-motion), so it is testable and sits above the canvas. */
function placeFlash() {
  const el = $('flash');
  if (!flash || !flash.until || !game || game.stage !== 'spot') { if (!el.hidden) el.hidden = true; return; }
  const f = game.d.features[flash.fid], [x, y, z] = view.P ? view.P(f.x, f.y, f.z) : [0, 0, 0];
  if (z <= 0) { el.hidden = true; return; }
  el.style.left = x + 'px'; el.style.top = y + 'px';
  el.style.setProperty('--c', CLS_COLOR[f.cls]);
  if (el.hidden) el.hidden = false;
}
function draw(now) {
  const st = game.stage;
  const S = {
    d: game.d, skin, cam, inset, now,
    outcome: game.outcome, showCollapse: st !== 'spot' && st !== 'score',
    change: game.change, changeOn: game.changed,
    tint: st === 'score' && game.changed ? tints() : null,
    heat: st === 'score' ? aggregate(game.d, game.scores()) : null,
    overlay
  };
  if (st === 'route' && rv) {
    // before: the map as the player knew it (spotted features only, nothing fallen yet)
    // after: the true pre-event risk, and what failed
    const before = rv.mode === 'before' || !rv.shown;
    const sc = before ? rv.m.known : rv.m.risk;
    S.tint = tints(sc); S.ring = rings(sc);
    S.showCollapse = !before; S.hideOutcome = before;
  }
  markers = [];
  view.draw(S);
  placeCalls();
  placePoint();
  placeShow();
}
/** Ground halo colour per building: moderate and high risk only. */
function rings(sc) {
  const r = {};
  for (const b of game.d.buildings) if (sc[b.id] >= 35) r[b.id] = heatColor(skin, sc[b.id]);
  return r;
}
/** Risk features of the focused reveal card, pulsing at their 3D positions (DOM, so testable). */
function placeCalls() {
  const el = $('calls');
  // leader lines between the overview's cells and the buildings on the map (P033)
  if (rv && rv.shown && rv.mode === 'after' && game.stage === 'route') for (const l of deck.links(revealAt)) markers.push({ kind: 'link', bid: l.bid, on: l.on, x: l.x, y: l.y });
  else deck.links(() => null);
  if (!rv || !rv.shown || rv.mode !== 'after' || game.stage !== 'route') { if (el.childElementCount) el.innerHTML = ''; return; }
  const c = rv.card, bs = c.kind === 'failed' ? [c.b] : c.list || [];
  const feats = bs.flatMap((b) => b.feats);
  const key = c.bid + ':' + feats.length;
  if (el.dataset.k !== key) {
    el.dataset.k = key;
    el.innerHTML = feats.map((f) => deckCall(f)).join('');
  }
  const A = view.area(inset);
  [...el.children].forEach((n) => {
    const f = game.d.features[+n.getAttribute('data-fid')], [x, y, z] = view.P(f.x, f.y, f.z);
    const vis = z > 0 && x > 0 && x < view.W && y > A.y && y < A.y + A.h;
    n.style.left = x + 'px'; n.style.top = y + 'px'; n.style.display = vis ? '' : 'none';
    if (vis) markers.push({ kind: 'feature', fid: f.id, cls: f.cls, bid: f.bid, x, y });
  });
}
function label(ctx, txt, x, y, col = skin.world.label, size = 12.5, weight = 700) {
  ctx.font = `${weight} ${size}px ${skin.font}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.strokeText(txt, x, y);
  ctx.fillStyle = col; ctx.fillText(txt, x, y);
}
/** @param {View} v @param {CanvasRenderingContext2D} ctx */
function overlay(v, ctx, S) {
  const d = game.d, st = game.stage, now = S.now;
  if (st === 'route' && rv) { revealOverlay(v, ctx); return; }
  if (rd) { rdOverlay(v, ctx, now); return; }
  if (st === 'spot' || st === 'score') {
    for (const f of d.features) {
      if (f.change && !game.changed) continue;
      const [x, y, z] = v.P(f.x, f.y, f.z);
      if (z <= 0) continue;
      const col = CLS_COLOR[f.cls];
      if (game.found.has(f.id)) {
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(x, y, 11, 0, 7); ctx.stroke();
        ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 11, 0, 7); ctx.stroke();
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x + 8, y - 8, 5, 0, 7); ctx.fill();
      } else if (st === 'score' || (st === 'spot' && game.round && game.round.targets.includes(f.id) &&
          (!game.inRound || game.round.hints.some((h) => h.fid === f.id && h.why > 0)))) {
        // missed targets after a round, and auto-hinted ones until found
        ctx.setLineDash([4, 3]); ctx.strokeStyle = col; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(x, y, 12, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      } else if (skin.world.glow && (!roundCfg() || roundCfg().cats & (1 << f.cls))) {
        const k = reduced.matches ? 0.5 : 0.5 + 0.5 * Math.sin(now / 380 + f.id);
        const r = 9 + 5 * k;
        const g = ctx.createRadialGradient(x, y, 1, x, y, r);
        g.addColorStop(0, 'rgba(255,248,200,.95)'); g.addColorStop(0.45, 'rgba(255,214,102,.55)'); g.addColorStop(1, 'rgba(255,214,102,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      }
    }
    for (const p of pulses) {
      const k = (now - p.at) / 900;
      const r = view.cv.getBoundingClientRect();
      const x = p.px, y = p.py;
      ctx.globalAlpha = 1 - k;
      if (p.r === 'hit') { ctx.strokeStyle = skin.ui['--good']; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 12 + 22 * k, 0, 7); ctx.stroke(); }
      else if (p.r !== 'repeat') {
        ctx.strokeStyle = skin.ui['--bad']; ctx.lineWidth = 3; const s = 8;
        ctx.beginPath(); ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s); ctx.moveTo(x + s, y - s); ctx.lineTo(x - s, y + s); ctx.stroke();
      }
      ctx.globalAlpha = 1; void r;
    }
  }
  if (st === 'score' && game.changed) {
    const sc = game.scores();
    for (const b of d.buildings) {
      const flag = sc[b.id].score >= FLAG_AT, br = game.braced.has(b.id);
      if (!flag && !br && b.id !== sel) continue;
      const [x, y, z] = v.P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.h + 7);
      if (z <= 0) continue;
      if (br) pin(ctx, x, y, skin.world.braced, '⛨');
      else if (flag) pin(ctx, x, y, skin.ui['--bad'], '!');
    }
    if (sel >= 0) {
      ctx.strokeStyle = skin.ui['--accent']; ctx.lineWidth = 2.5;
      for (const f of v.faces) if (f.bid === sel) {
        ctx.beginPath(); ctx.moveTo(f.p[0][0], f.p[0][1]); for (const q of f.p) ctx.lineTo(q[0], q[1]); ctx.closePath(); ctx.stroke();
      }
    }
  }
  if (st === 'route' || st === 'triage' || st === 'done') {
    const tri = st !== 'route' && !flow;
    // open spaces
    for (const s of d.spaces) {
      if (tri) continue;
      const [x, y] = v.P((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, 0);
      const fill = flow ? flow.fill[s.id] : 0;
      label(ctx, W().space[s.kind], x, y - 8, skin.ui['--good'], 12.5);
      label(ctx, `${flow ? fill + ' / ' : 'room for '}${s.cap}`, x, y + 8, skin.ui['--good'], 11.5, 650);
    }
    // routes
    if (!tri) game.routes.forEach((rt, h) => { if (rt) polyline(ctx, v, rt.nodes, HOOD_COL[h], 6, 0.85); });
    if (st === 'route' && !game.routes[draftHood] && draft.length > 1) polyline(ctx, v, draft, HOOD_COL[draftHood], 6, 0.55, [8, 6]);
    // candidate corners
    if (st === 'route' && !flow && !game.routes[draftHood]) {
      const end = draft[draft.length - 1];
      for (const n of d.nodes) {
        const [x, y] = v.P(n.x, n.y, 0);
        const next = stepEdge(d, game.outcome.blocked, end, n.id) >= 0 && !draft.includes(n.id);
        ctx.fillStyle = next ? skin.ui['--accent'] : 'rgba(255,255,255,.9)';
        ctx.strokeStyle = next ? '#fff' : skin.world.node; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, next ? 10 : 5, 0, 7); ctx.fill(); ctx.stroke();
      }
    }
    // neighbourhood meeting points
    for (const h of tri ? [] : d.hoods) {
      const n = d.nodes[h.node], [x, y] = v.P(n.x, n.y, 0);
      ctx.fillStyle = HOOD_COL[h.id]; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, 14, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = `800 13px ${skin.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(game.routes[h.id] ? '✓' : String(h.id + 1), x, y + 0.5);
      label(ctx, flow ? `${flow.evac[h.id]}/${h.pop}` : W().hoods[h.id], x, y + 25, HOOD_COL[h.id], 12);
    }
    // packets of people
    if (flow) {
      for (const p of flow.packs) {
        const [wx, wy] = flow.pos(p), [x, y] = v.P(wx, wy, 1);
        ctx.fillStyle = HOOD_COL[flow.routes[p.r].hood]; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 7); ctx.fill(); ctx.stroke();
      }
    }
    // hospitals and depot at the district edge (triage)
    if (tri) {
      const marks = [[d.hospitals[0].node, W().origin, '+'], [d.hospitals[1].node, W().dest[0], '1'], [d.hospitals[2].node, W().dest[1], '2'], [d.depot.node, 'Depot', '▣']];
      const cx = (d.extent.x0 + d.extent.x1) / 2, cy = (d.extent.y0 + d.extent.y1) / 2;
      for (const [nid, txt, ch] of marks) {
        const n = d.nodes[nid], [x, y] = v.P(n.x, n.y, 0);
        pin(ctx, x, y, skin.ui['--accent'], ch);
        // label inward, away from the canvas edge
        const [lx, ly] = v.P(n.x + Math.sign(cx - n.x) * 30 * (n.x !== cx ? 1 : 0), n.y + Math.sign(cy - n.y) * 14, 0);
        ctx.save(); ctx.textAlign = 'center'; label(ctx, txt, lx, ly, skin.ui['--ink'], 11.5); ctx.restore();
      }
    }
  }
}
/** Outcome marks for the reveal, each recorded in the rendered-state manifest. */
function revealOverlay(v, ctx) {
  const d = game.d, m = rv.m, A = v.A;
  const on = (x, y, z) => z > 0 && x >= 0 && x <= v.W && y >= A.y && y <= A.y + A.h;
  const focus = new Set(rv.card.kind === 'failed' ? [rv.card.bid] : (rv.card.list || []).map((b) => b.bid));
  if (rv.mode === 'before' || !rv.shown) {
    // what the map said before: flagged from what you spotted, and your braces
    for (const b of d.buildings) {
      const br = game.braced.has(b.id), flag = m.known[b.id] >= FLAG_AT;
      if (!br && !flag) continue;
      const [x, y, z] = v.P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.h + 7);
      if (z <= 0) continue;
      pin(ctx, x, y, br ? skin.world.braced : skin.ui['--bad'], br ? '⛨' : '!');
      if (on(x, y, z)) markers.push({ kind: br ? 'braced' : 'flag', bid: b.id, x, y });
    }
    return;
  }
  const t = reduced.matches ? null : performance.now() / 1000, ov = rv.card.kind === 'overview';
  // closed streets: the view draws a striped road barrier (not the failed ✕, P033); list them
  for (const id of m.blocked) {
    const e = d.edges[id], a = d.nodes[e.a], b = d.nodes[e.b], [x, y, z] = v.P((a.x + b.x) / 2, (a.y + b.y) / 2, 0.5);
    if (on(x, y, z)) markers.push({ kind: 'closed', icon: 'barrier', edge: id, x, y });
  }
  // the building picked on the overview (a cell or a map tap): a dark ring
  if (ov && deck.sel >= 0) {
    const b = d.buildings[deck.sel], [x, y, z] = v.P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.h + 7);
    if (z > 0) { ctx.save(); ctx.strokeStyle = skin.ui['--ink']; ctx.lineWidth = 3; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.arc(x, y, 18, 0, 7); ctx.stroke(); ctx.restore();
      if (!m.failed.includes(deck.sel) && !m.held.includes(deck.sel)) pin(ctx, x, y, heatColor(skin, m.risk[deck.sel]), String(m.risk[deck.sel]));
      markers.push({ kind: 'picked', bid: deck.sel, x, y }); }
  }
  // failed: a red dashed silhouette of what stood there, a large red ring and ✕; the focused one pulses slowly
  for (const bid of m.failed) {
    const b = d.buildings[bid], f = focus.has(bid);
    ghostBox(v, ctx, b, f);
    const [x, y, z] = v.P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.h + 12);
    if (z <= 0) continue;
    if (ov) drawPulse(ctx, x, y, skin.ui['--bad'], t, 17);
    drawFailMark(ctx, x, y, f, t, skin.ui['--bad'], skin.font);
    if (on(x, y, z)) markers.push({ kind: 'failed', style: 'ring', focus: f, bid, x, y });
  }
  // braced and held: a green shield (pulsing on the overview: "remind me what I braced")
  for (const bid of m.held) {
    const b = d.buildings[bid], [x, y, z] = v.P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.h + 7);
    if (z <= 0) continue;
    if (ov) drawPulse(ctx, x, y, skin.world.braced, t, 12);
    if (focus.has(bid)) { ctx.strokeStyle = skin.world.braced; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 16, 0, 7); ctx.stroke(); }
    pin(ctx, x, y, skin.world.braced, '⛨');
    if (on(x, y, z)) markers.push({ kind: 'held', bid, x, y });
  }
}
/** Where a building's reveal marker sits on screen (leader lines start there), or null. */
function revealAt(bid) {
  const b = game.d.buildings[bid], fl = rv && rv.m.failed.includes(bid);
  const [x, y, z] = view.P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.h + (fl ? 12 : 7)), A = view.area(inset);
  return z > 0 && x > 0 && x < view.W && y > A.y && y < A.y + A.h ? [x, y] : null;
}
/** The 12 edges of a building's pre-event box, dashed: "this stood here". */
function ghostBox(v, ctx, b, strong) {
  const P = (x, y, z) => v.P(x, y, z), h = b.h;
  const c = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]];
  const lo = c.map(([x, y]) => P(x, y, 0)), hi = c.map(([x, y]) => P(x, y, h));
  if ([...lo, ...hi].some((q) => q[2] <= 2)) return;
  ctx.save();
  ctx.setLineDash(strong ? [6, 4] : [4, 4]); ctx.strokeStyle = skin.ui['--bad']; ctx.lineWidth = strong ? 2.2 : 1.4;
  ctx.globalAlpha = strong ? 0.95 : 0.7;
  if (strong) { ctx.fillStyle = 'rgba(180,35,24,.10)'; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; ctx.beginPath(); ctx.moveTo(lo[i][0], lo[i][1]); ctx.lineTo(lo[j][0], lo[j][1]); ctx.lineTo(hi[j][0], hi[j][1]); ctx.lineTo(hi[i][0], hi[i][1]); ctx.closePath(); ctx.fill(); } }
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    ctx.moveTo(lo[i][0], lo[i][1]); ctx.lineTo(lo[j][0], lo[j][1]);
    ctx.moveTo(hi[i][0], hi[i][1]); ctx.lineTo(hi[j][0], hi[j][1]);
    ctx.moveTo(lo[i][0], lo[i][1]); ctx.lineTo(hi[i][0], hi[i][1]);
  }
  ctx.stroke(); ctx.restore();
}
function pin(ctx, x, y, col, ch) {
  ctx.fillStyle = col; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(x, y, 10, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = `800 12px ${skin.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(ch, x, y + 0.5);
}
function polyline(ctx, v, nodes, col, w, a, dash) {
  ctx.globalAlpha = a; ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (dash) ctx.setLineDash(dash);
  ctx.beginPath();
  nodes.forEach((id, i) => { const n = game.d.nodes[id], [x, y] = v.P(n.x, n.y, 0.5); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
  ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- boot
document.title = TITLE;
deckStyles();
$('title').textContent = TITLE;
$('version').textContent = `Version ${VERSION}`;
applySkin();
setTimeout(() => newGame(rndSeed()), 0);   // drawn behind the intro; the clock starts on Start

// test hooks (read-only views of state; tests drive the game through taps)
window.__brace = {
  game: () => game, cam: () => ({ ...cam }), paused: () => paused, skin: () => skin.id,
  clock: () => clockMs, skill: () => ({ ...skill }), flash: () => (flash ? { ...flash } : null), settled: () => !goal,
  /** client px of a feature / node, for synthetic taps */
  featureXY: (fid) => { const f = game.d.features[fid]; const [x, y] = view.P(f.x, f.y, f.z); const r = cv.getBoundingClientRect(); return [x + r.left, y + r.top]; },
  nodeXY: (id) => { const n = game.d.nodes[id]; const [x, y] = view.P(n.x, n.y, 0); const r = cv.getBoundingClientRect(); return [x + r.left, y + r.top]; },
  buildingXY: (bid) => { const b = game.d.buildings[bid]; const [x, y] = view.P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.h); const r = cv.getBoundingClientRect(); return [x + r.left, y + r.top]; },
  /** the exact triage optimum for the current scenario (tests check the UI can reach it) */
  solve: () => solve(game.sc),
  /** screenshot helper: put the camera on a building at once (camera only; taps still select) */
  focus: (bid) => { focusBuilding(bid); if (goal) { cam = goal; goal = null; } draw(performance.now()); },
  /** rendered-state manifest: the outcome markers on screen in the last frame */
  markers: () => markers.map((m) => ({ ...m })),
  reveal: () => (rv ? { failed: rv.m.failed.slice(), held: rv.m.held.slice(), blocked: rv.m.blocked.slice(), cards: rv.m.cards.length,
    i: deck.i, bid: rv.card.bid, mode: rv.mode, shown: rv.shown, deckTop: $('reveal')?.getBoundingClientRect().top ?? 0 } : null),
  /** v0.4.0 debriefs and Spot options (P032) */
  routeDebrief: () => (rd ? { you: rd.m.you, ideal: rd.m.ideal, card: rd.card, i: rdeck.i, cards: rdeck.cards.length, drawing: rd.drawing,
    hoods: rd.m.hoods.map((x) => ({ hood: x.hood, cue: x.cue, at: x.at, you: x.you, ideal: x.ideal, tries: x.tries, tryIdeal: x.tryIdeal, mine: x.mine && x.mine.nodes, best: x.best && x.best.nodes })) } : null),
  dispatchDebrief: () => (td ? { you: td.m.you, best: td.m.best, moves: td.m.moves.map((x) => ({ ...x })), view: td.view, k: td.k, fixed: [...td.fixed] } : null),
  spot: () => (rs ? { hold: rs.hold, mode: rs.mode, showing: rs.showing, end: rs.end } : null),
  /** test/screenshot hook: run the round's clock out now (the timer path itself is unchanged) */
  expire: () => { if (rs && !rs.hold && rs.mode < 2) rs.end = clockMs; dirty(); },
  name: NAME
};

if ('serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
