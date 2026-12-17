// Brace HD: bootstrap, input, UI and the 2D overlay. The game is the MVP's
// pure sim (apps/brace/src), imported unchanged: same seed + same events =
// same score in either version (ADR-010, ADR-011). This file only turns
// touches into the same quantised events and shows the result in 3D.
import { Game, BRACES } from '../../brace/src/game.js';
import { fitCam, heatColor, drawBarrier, drawFailMark, drawPulse } from '../../brace/src/view.js';
import { quantCam, quantTap, basis, project, NEAR, LIMITS } from '../../brace/src/cam.js';
import { EV, cocoExport, toB64, gameDump } from '../../brace/src/tele.js';
import { SKINS, skinById, CLS_COLOR, icon } from '../../brace/src/skins.js';
import { WEIGHTS, base, aggregate, screening, FLAG_AT } from '../../brace/src/risk.js';
import { Flow, stepEdge } from '../../brace/src/evac.js';
import { DEADLINE, POINTS, REQUIRES, solve, evaluate } from '../../brace/src/triage.js';
import { adjacency, edgeBetween } from '../../brace/src/district.js';
import { NAME, TITLE, VERSION } from '../../brace/src/config.js';
import { revealModel, revealBuilding } from '../../brace/src/reveal.js';
import { nextRoundConfig, updateSkill, planRound, frameCam, roundBytes, roundSeed, tutorialSeed,
  loadSkill, saveSkill, newSkill, listOf, INTRO_ORDER, showCam , queueTeach, beforeCams } from '../../brace/src/adapt.js';
/** The HD tier's own version (package.json) and the shared sim's (config.js), shown in Settings and in "Copy my last game". */
const BUILD = `brace-hd ${typeof __HD_VERSION__ === 'string' ? __HD_VERSION__ : '?'} (sim ${VERSION})`;
import { Deck, riskBar, weightsDiagram, featChip, deckStyles, deckVs, deckHand, deckRing, supplyIcon, deckCall, deckLegend, deckBefore } from '../../brace/src/deck.js';
import { routeDebrief, triageDebrief, nextFix, CUE } from '../../brace/src/debrief.js';
import { compose } from './world/compose.js';
import { autofix } from '../../../tools/worldlint/rules.mjs';
import { World } from './render/world.js';
import { loadKit } from './render/kit.js';
import { kitMeta, kitBuffer } from './assets.js';
import { sound } from './audio.js';
import { daily, shareText, shareCard } from './share.js';

const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* sandboxed: fine */ } }
};
const Q = new URLSearchParams(location.search);
const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
const HOOD_COL = ['#3b82f6', '#e0457b', '#22a06b'];
const TYPE_COL = { icu: '#c2185b', surgery: '#d9480f', dialysis: '#2b6cb0', general: '#2f855a', water: '#0284c7', food: '#a16207', power: '#7c3aed' };

// ---------------------------------------------------------------- state
const cv = /** @type {HTMLCanvasElement} */ ($('cv'));
const ov = /** @type {HTMLCanvasElement} */ ($('ov'));
const octx = /** @type {CanvasRenderingContext2D} */ (ov.getContext('2d'));
let world = null;
try { world = new World(cv, { quality: Q.get('q') || 'auto' }); }
catch (e) { $('nogl').hidden = false; throw e; }
let skin = skinById(Q.get('skin') || store.get('brace.skin') || 'city');
let hazard = store.get('brace.hazard') === 'flood' ? 'flood' : 'quake';
/** @type {Game} */ let game;
let man = null;                                    // the scene manifest on screen
const kits = new Map();                             // skin id -> Map(role -> geometry)
let cam = { tx: 150, ty: 150, yaw: 0.5, pitch: 0.95, dist: 300 }, goal = null;
let tool = 2, sel = -1, draftHood = 0, draft = [], selTok = -1;
let clockMs = 0, lastNow = 0, paused = false, running = false;
let autoplaying = false;
let pulses = [], flow = null, flowAcc = 0, raf = 0, hazardAt = -1, dailyN = 0;
const inset = { top: 0, bottom: 0 };
let W = 390, H = 844;
/** the quake reveal (P031, shared model and deck with the MVP): { m, card, mode } while open */
let rv = null;
// adaptive Spot rounds (shared adapt.js, the MVP's v0.2.0 onboarding): the skill persists across sessions
let skill = loadSkill(store.get('brace.skill'));
/** client round clock { at, last, wrong, auto } and the hint flash { fid, until } */
let rs = null, flash = null, flashes = 0;
/** rendered-state manifest: outcome markers drawn in the last frame (test hook, ux-principles.md) */
let markers = [];
/** v0.4.0 debriefs (P032, shared debrief.js): rd = route debrief { m, card, drawing, draft }; td = dispatch debrief { m, k, view } */
let rd = null, td = null, hintMoves = null;

const ann = (msg) => { const el = $('live'); el.textContent = ''; setTimeout(() => { el.textContent = msg; }, 30); };
let toastT = 0;
function toast(msg, kind = '') {
  const el = $('toast'); el.textContent = msg; el.className = kind; clearTimeout(toastT);
  toastT = setTimeout(() => { el.className = 'off'; }, 1800);
  ann(msg);
}
const tds = () => Math.min(65535, Math.round(clockMs / 100));
const Wd = () => skin.words;
const cap = (s) => s[0].toUpperCase() + s.slice(1);

// ---------------------------------------------------------------- viewport and projection (cam.js, exactly)
function area() {
  const h = Math.max(50, H - inset.top - inset.bottom);
  return { x: 0, y: inset.top, w: W, h, aspect: W / h };
}
/** Sim point -> canvas px [x, y, depth]. */
function P(x, y, z) {
  const A = area(), B = basis(cam), [u, v, d] = project(B, A.aspect, x, y, z);
  return [A.x + u * A.w, A.y + v * A.h, d > NEAR ? d : 0];
}
function resize() {
  const vv = window.visualViewport, app = $('app');
  H = Math.round(vv ? vv.height : innerHeight); W = Math.round(vv ? vv.width : innerWidth);
  if (H > 0) { app.style.height = H + 'px'; app.style.width = W + 'px'; }
  world.resize(W, H);
  const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
  ov.width = Math.round(W * dpr); ov.height = Math.round(H * dpr);
  octx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (game) layout();
  dirty();
}
// the bottom sheet changes height with its content: keep the 3D view framed above it
if (typeof ResizeObserver === 'function') {
  const ro = new ResizeObserver(() => { if (game && hazardAt < 0) { layout(); dirty(); } });
  ro.observe($('panel')); ro.observe($('tools'));
}
(function () {
  const vv = window.visualViewport;
  if (vv) vv.addEventListener('resize', resize);
  addEventListener('resize', resize);
  addEventListener('orientationchange', () => setTimeout(resize, 250));
})();

// ---------------------------------------------------------------- skins and kits
async function ensureKit(id) {
  if (!kits.has(id)) kits.set(id, await loadKit(await kitBuffer(id)));
  return kits.get(id);
}
function applySkin() {
  const r = document.documentElement.style;
  for (const [k, v] of Object.entries(skin.ui)) r.setProperty(k, v);
  r.setProperty('--font', skin.font);
  document.documentElement.dataset.skin = skin.id;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', skin.ui['--bg']);
  $('tagline').textContent = skin.words.tagline;
  document.querySelectorAll('.hz').forEach((e) => { e.textContent = Wd().hazard[hazard]; });
  buildTools(); segs();
}
async function setSkin(id) {
  skin = skinById(id); store.set('brace.skin', skin.id);
  applySkin();
  if (game) { await rebuild(); renderStage(); }
}
/** (Re)compose the world from the district and the hazard outcome so far. */
async function rebuild() {
  const kit = await ensureKit(skin.id);
  world.district = game.d;
  const change = game.changed ? game.change : null;
  man = compose(game.d, { skin: skin.id, kit: kitMeta, change });
  autofix(man);                                   // safe snaps only; worldlint fails the build on anything else
  world.build(man, kit, skin.id);
  if (game.outcome) {
    world.setPost(postManifest());
    world.playHazard(game.outcome.collapsed, game.hazard, { instant: true });
  }
  world.setLook(lookStage(), true);
  refreshRibbons(); tints();
  dirty();
}
function postManifest() {
  const m = compose(game.d, { skin: skin.id, kit: kitMeta, outcome: game.outcome, change: game.changed ? game.change : null });
  autofix(m);
  return m;
}
const lookStage = () => (game.stage === 'done' ? 'triage' : game.stage);

// ---------------------------------------------------------------- game flow
async function newGame(seed, isDaily = false) {
  dailyN = isDaily ? daily().n : 0;
  // a first-time player needs a district whose tutorial frame is close and clear (not for the shared daily seed)
  if (!skill.intro && !isDaily) seed = tutorialSeed(seed);
  game = new Game(seed, { hazard, skin: SKINS.indexOf(skin) });
  rs = null; flash = null;
  clockMs = 0; sel = -1; draft = []; draftHood = 0; selTok = -1; flow = null; pulses = []; hazardAt = -1;
  if (rv) { rv = null; deck.close(); $('calls').innerHTML = ''; }
  if (rd) { rd = null; rdeck.close(); }
  td = null; hintMoves = null; timeupHide();
  world.setConvoy([]); world.setCrowd([]);
  layout();
  const A = area();
  cam = fitCam(game.d, A.aspect, 0.86, 0.55, 0.0);
  cam.dist *= 0.4;
  goal = null;
  running = $('intro').hidden; paused = false;
  await rebuild();
  buildTools();
  renderStage();
  if (running) startRound();
}
function insetFor(stage) {
  const top = 64;
  if (stage === 'spot') return { top, bottom: ($('tools').offsetHeight || 150) };
  if (rd) return { top, bottom: rdeck.height || 250 };
  if (stage === 'triage') return { top, bottom: Math.round(H * 0.6) };
  if (stage === 'route' && rv) return { top, bottom: deck.height || 250 };
  return { top, bottom: Math.min(Math.round(H * 0.46), $('panel').offsetHeight || 260) };
}
function layout() {
  if (!game) return;
  const st = game.stage;
  const ins = insetFor(st === 'done' ? 'route' : st);
  inset.top = ins.top; inset.bottom = ins.bottom;
  $('camctl').style.bottom = (ins.bottom + 10) + 'px';
  if (rd) { if (rd.card) rdFocus(rd.card); return; }
  if (td && st === 'done') requestAnimationFrame(() => dArrows(false));
  if (((st === 'route' && !rv) || st === 'triage' || st === 'done') && hazardAt < 0 && !flow) frameTop(true);
}
function frameTop(instant) {
  const c = fitCam(game.d, area().aspect, 1.12, 0.18, 0.06, 18);
  if (instant || reduced.matches) { cam = c; goal = null; } else goal = c;
}
function renderStage() {
  const st = game.stage;
  const idx = { spot: 0, score: 1, route: 2, triage: 3, done: 3 }[st];
  $('stagenum').textContent = String(idx + 1);
  $('stagename').textContent = Wd().stage[idx];
  $('lvl').innerHTML = st === 'spot' ? pips(skill.level) : '';
  document.querySelectorAll('#dots i').forEach((e, k) => { e.className = k < idx ? 'done' : k === idx ? 'on' : ''; });
  $('tools').hidden = st !== 'spot';
  $('camctl').hidden = !(st === 'spot' || st === 'score');
  $('panel').hidden = st === 'spot' || (st === 'route' && !!rv);
  $('clock').textContent = '';
  if (rd) {
    $('stagenum').textContent = '3'; $('stagename').textContent = Wd().stage[2];
    document.querySelectorAll('#dots i').forEach((e, k) => { e.className = k < 2 ? 'done' : k === 2 ? 'on' : ''; });
    $('panel').hidden = true; $('camctl').hidden = false;
    $('status').innerHTML = `You ${rd.m.you} → <b style="color:var(--good)">Ideal ${rd.m.ideal}</b>`;
    world.setLook('route'); layout(); tints(); refreshRibbons(); dirty();
    return;
  }
  if (st === 'route' && rv) {
    $('stagename').textContent = cap(Wd().hazard[hazard]);
    $('status').innerHTML = revealChip();
    world.setLook(lookStage()); layout(); tints(); refreshRibbons(); dirty();
    return;
  }
  if (st === 'spot') spotHud();
  if (st === 'score') scorePanel();
  if (st === 'route') routePanel();
  if (st === 'triage' || st === 'done') triagePanel();
  world.setLook(lookStage());
  layout(); tints(); refreshRibbons();
  dirty();
}

// ---------------------------------------------------------------- SPOT (adaptive rounds)
/**
 * THE SEAM for the adaptive Spot round. HD never decides what a round asks
 * for: the shared sim (game.roundConfig(), planned by apps/brace/src/adapt.js
 * from the persisted skill) answers, and HD renders it. Shape:
 * { classes: number[], news: number[], level? }.
 */
export function spotRoundConfig() {
  if (game && game.round) return game.roundConfig();
  // between rounds: the types the player has been taught (soft storey first)
  const taught = INTRO_ORDER.filter((k) => skill.intro & (1 << k));
  return { classes: taught.length ? taught.sort((a, b) => a - b) : [INTRO_ORDER[0]], news: [] };
}
const pips = (L) => `<span class="pips" role="img" aria-label="Level ${L} of 5">${[1, 2, 3, 4, 5].map((k) => `<i class="${k <= L ? 'on' : ''}"></i>`).join('')}</span>`;
function startRound() {
  if (!game || game.stage !== 'spot' || game.inRound) return;
  const cfg = nextRoundConfig(skill, roundSeed(game.seed, game.rounds.length));
  const R = game.apply([EV.ROUND, tds(), ...roundBytes(cfg, skill)]);
  if (!R) { surveyed(); return; }
  const cats = listOf(cfg.cats), news = listOf(cfg.news);
  tool = news.length ? news[0] : cats[0];
  rs = { at: clockMs, last: clockMs, wrong: 0, auto: 0, end: clockMs + cfg.timer * 1000, mode: 0, hold: false, showing: -1 };
  pulses = [];
  buildTools(); spotHud();
  // soft storeys are a ground-floor cue: look from lower so the open floor reads
  const low = R.targets.some((x) => game.d.features[x].cls === 2);
  const c = clampCam(frameCam(R.focus, area().aspect, low ? 0.74 : 0.95));
  if (R.i === 0 || reduced.matches) { cam = c; goal = null; } else goal = c;
  coach(news.length ? `New: ${Wd().feature[news[0]]}. ${Wd().coach[news[0]]}.` : `Round ${R.i + 1}. Find ${R.targets.length}: ${cats.map((k) => Wd().feature[k].toLowerCase()).join(', ')}.`, !!news.length);
  for (const k of news) { const fid = R.targets.find((x) => game.d.features[x].cls === k); if (fid != null) giveHint(fid, 0); }
  dirty();
}
let coachT = 0;
function coach(msg, isNew) {
  const el = $('coach');
  el.innerHTML = `${isNew ? '<span class="new">New</span>' : ''}<span>${msg.replace(/^New: /, '')}</span>`;
  el.hidden = false; clearTimeout(coachT);
  coachT = setTimeout(() => { el.hidden = true; }, 4200);
  ann(msg);
}
/** Flash one example: a DOM ring over the feature and a burst in the 3D world. */
function giveHint(fid, why) {
  if (!game.apply([EV.HINT, tds(), fid, why])) return;
  flash = { fid, until: 0 };          // the 1.2 s starts once the camera has settled
  if (why) { rs.auto++; toast(`Hint: one ${Wd().feature[game.d.features[fid].cls].toLowerCase()} is flashing`); }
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

// ---------------------------------------------------------------- SPOT to 100% (P032; same events and skill weights as the MVP)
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
  sound.miss();
  ann(`${why === 1 ? "Time's up" : 'Round paused'}: ${st.found} of ${st.total} found.`);
  spotHud(); dirty();
}
function timeupHide() { const el = document.getElementById('timeup'); if (el && !el.hidden) { el.hidden = true; el.innerHTML = ''; layout(); } }
function extend(mode) {
  if (!game.apply([EV.EXTEND, tds(), mode])) return;
  timeupHide(); sound.tap();
  rs.hold = false; rs.last = clockMs; rs.wrong = 0;
  if (mode === 1) { rs.end = clockMs + 30000; rs.mode = Math.max(rs.mode, 1); toast('+30 s', 'good'); }
  else rs.mode = mode;
  if (mode === 2) toast('Practice: no clock', 'good');
  if (mode === 3) showNext();
  spotHud(); dirty();
}
/** Show me: fly to the next unfound target, sparkle it in 3D, point at it, wait for the tap. */
function showNext() {
  if (!game.inRound || !rs) return;
  const R = game.round, fid = R.targets.find((x) => !game.found.has(x));
  if (fid == null) return;
  game.apply([EV.HINT, tds(), fid, 3]);
  rs.showing = fid;
  const f = game.d.features[fid];
  if (tool !== f.cls) { tool = f.cls; buildTools(); }
  goal = clampCam(showCam(game.d, fid, area().aspect));
  if (reduced.matches) { cam = goal; goal = null; }
  world.burst(f.x, f.y, f.z, CLS_COLOR[f.cls], 22);
  ann(`Here: a ${Wd().feature[f.cls].toLowerCase()}. Tap it.`);
  dirty();
}
/** Show me: the hand on the feature to tap, with its icon (DOM, so testable). */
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
  const [x, y, z] = P(f.x, f.y, f.z);
  el.hidden = !(z > 0);
  el.style.transform = `translate(${x}px,${y}px)`;
  if (z > 0) markers.push({ kind: 'show', fid, x, y });
}
function roundOver() {
  const rep = game.roundReport(), before = skill;
  skill = updateSkill(skill, rep);
  store.set('brace.skill', saveSkill(skill));
  rs = null; flash = null; $('coach').hidden = true;
  spotHud(); buildTools(); dirty();
  $('lvl').innerHTML = pips(skill.level);
  const n = rep.targets.length, found = rep.targets.filter((x) => x.at >= 0).length, done = rep.why === 'complete';
  const L = skill.level;
  const nextCfg = nextRoundConfig(skill, roundSeed(game.seed, game.rounds.length));
  const canNext = !!planRound(game.d, nextCfg, game.found, roundSeed(game.seed, game.rounds.length));
  const newNext = canNext ? listOf(nextCfg.news) : [];
  const ext = rep.ext || [], helped = ext.some((m) => m >= 2);
  const stars = done && !ext.length && !rep.autoHints && !rep.wrong.length ? 3 : done && !helped ? 2 : found ? 1 : 0;
  const how = ext.includes(3) ? 'with help' : ext.includes(2) ? 'in practice' : ext.includes(1) ? 'with extra time' : '';
  if (done) sound.done();
  const lvl = L > before.level ? `<div class="lvlup">Level up! ${pips(L)} <b>Level ${L}</b></div>` : `<div class="lvl">${pips(L)} Level ${L} of 5</div>`;
  const next = newNext.length ? `<p>Next round adds <b>${newNext.map((k) => Wd().feature[k].toLowerCase()).join(' and ')}</b>.</p>`
    : !canNext ? '<p>Nothing left here at your level. Time to score the block.</p>'
    : found < n ? '<p>Missed ones show as dashed rings. Next round gives more help.</p>' : '';
  const toBlock = canNext && (game.rounds.length >= 3 || skill.intro === 31) ? '<button class="btn alt wide" id="toblock" type="button">Continue to the block</button>' : '';
  showResult(`<div class="rres">${deckRing(found, n, 72)}${done ? '<div class="burst" aria-hidden="true">✓</div>' : ''}</div><div class="kicker">Round ${rep.i + 1} ${done ? 'complete' : rep.why === 'timeout' ? '· time is up' : 'over'}</div>
    <h2>${done ? (rep.i === 0 && !how ? 'You spotted them all!' : `100%: all ${n} found${how ? ' ' + how : ''}`) : `${found} of ${n} found`}</h2>
    <div class="stars" aria-label="${stars} of 3 stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
    <p class="secs">Time ${(rep.dur / 10).toFixed(1)} s${rep.autoHints ? ` · ${rep.autoHints} hint${rep.autoHints > 1 ? 's' : ''}` : ''}</p>
    ${lvl}${next}${toBlock}`, canNext ? 'Next round' : 'Continue to the block', () => { if (canNext) startRound(); else endSpot(); });
  const tb = document.getElementById('toblock');
  if (tb) tb.onclick = () => { $('result').hidden = true; resultNext = null; endSpot(); };
}
function surveyed() {
  showResult(`<div class="kicker">${Wd().stage[0]}</div><h2>District surveyed</h2><p>Nothing left to find here at your level.</p>`, 'Continue to the block', () => endSpot());
}
function buildTools() {
  const row = $('toolrow');
  row.innerHTML = '';
  const round = spotRoundConfig();
  const shown = round.classes;
  if (!shown.includes(tool)) tool = shown[0];
  row.style.gridTemplateColumns = `repeat(${shown.length},1fr)`;
  row.classList.toggle('one', shown.length === 1);
  const R = game && game.round;
  const locked = 5 - INTRO_ORDER.filter((k) => skill.intro & (1 << k) || (R && R.cfg.news & (1 << k))).length;
  $('locks').hidden = !locked;
  $('locks').innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg> ${locked} more risk type${locked === 1 ? '' : 's'} unlock as you play`;
  Wd().feature.forEach((name, k) => {
    if (!shown.includes(k)) return;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'tool'; b.id = 'tool' + k;
    b.style.setProperty('--c', CLS_COLOR[k]);
    b.setAttribute('aria-pressed', String(k === tool));
    b.innerHTML = `<span class="ic">${icon(k, 24)}</span><span>${name}</span>`;
    b.addEventListener('click', () => { tool = k; sound.tap(); buildTools(); });
    row.appendChild(b);
  });
  $('hint').innerHTML = `<span class="hdot" style="background:${CLS_COLOR[tool]}"></span><span><b>${Wd().feature[tool]}:</b> ${Wd().coach[tool]}. Tap one.</span>`;
}
function spotHud() {
  const R = game.round;
  $('finish').textContent = game.inRound ? 'End round' : 'Finish';
  if (!R) { $('status').textContent = 'Get ready'; $('clock').textContent = ''; $('prog').style.width = '0'; return; }
  const st = game.roundStats();
  $('status').textContent = `Round ${R.i + 1} · ${st.found} of ${st.total} found`;
  $('prog').style.width = Math.round((st.found / Math.max(1, st.total)) * 100) + '%';
  $('clock').removeAttribute('aria-label');
  if (!game.inRound || !rs) { $('clock').textContent = ''; $('clock').className = ''; return; }
  // the HD header is narrower (sound button): a symbol, with the word for screen readers
  if (rs.mode >= 2) { $('clock').textContent = rs.mode === 2 ? '∞' : '☝'; $('clock').setAttribute('aria-label', rs.mode === 2 ? 'Practice, no clock' : 'Show me'); $('clock').className = 'prac'; return; }
  const left = rs.hold ? 0 : Math.max(0, Math.ceil((rs.end - clockMs) / 1000));
  $('clock').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  $('clock').className = left <= 10 ? 'low' : '';
}
function spotTap(px, py) {
  if (!game.inRound || (rs && rs.hold)) return;
  const A = area();
  const u = (px - A.x) / A.w, v = (py - A.y) / A.h;
  if (u < 0 || u > 1 || v < 0 || v > 1) return;
  const q = quantCam(cam, A.aspect), [su, sv] = quantTap(u, v);
  const r = game.apply([EV.LABEL, tds(), tool, su, sv, ...q]);
  if (!r) return;
  const nm = Wd().feature[tool];
  pulses.push({ px, py, at: performance.now(), r: r.result, fid: r.fid });
  if (r.result === 'hit') {
    const f = game.d.features[r.fid], st = game.roundStats(), more = st.total - st.found;
    world.burst(f.x, f.y, f.z, CLS_COLOR[f.cls], 22); sound.hit();
    toast(more > 0 ? `${nm}: found! ${more} to go` : `${nm}: found!`, 'good');
    rs.last = clockMs; rs.wrong = 0;
    if (flash && flash.fid === r.fid) flash = null;
    if (rs.mode === 3 && !r.done) setTimeout(showNext, reduced.matches || autoplaying ? 0 : 500);
  } else if (r.result === 'repeat') { toast('Already labelled'); sound.tap(); }
  else {
    sound.miss();
    if (r.result === 'wrong') toast(`Something is there, but not a ${nm.toLowerCase()}`, 'bad');
    else toast(r.bid >= 0 ? `No ${nm.toLowerCase()} on that ${Wd().building}` : 'Nothing there', 'bad');
    if (++rs.wrong >= game.round.cfg.wrong && rs.mode < 3) autoHint(2);
  }
  spotHud();
  if (r.done) { if (autoplaying || reduced.matches) roundOver(); else setTimeout(roundOver, 450); }   // let the hit burst land first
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
  sound.done();
  showResult(`<div class="kicker">${Wd().stage[0]} complete</div><h2>You spotted ${s.found} of ${s.total} in this district</h2>
    <dl class="stat"><div><dt>Rounds</dt><dd>${game.rounds.length}</dd></div><div><dt>Accurate (precision)</dt><dd>${s.precision}%</dd></div></dl>
    <p>Dashed rings: not found yet. Every tap is a label, kept on this device.</p>`,
  'Next: score the blocks', () => {
    renderStage();
    const f = fitCam(game.d, area().aspect, 0.86, cam.yaw, 0);
    goal = clampCam({ ...f, dist: f.dist * 0.8 });
    if (reduced.matches) { cam = goal; goal = null; }
    dirty();
  });
}
/** The hint ring sits over the feature (DOM: crisp and testable); static under reduced motion. */
function placeFlash(now) {
  const el = $('flash');
  if (flash && !flash.until && !goal) {
    flash.until = now + 1200;
    const f = game.d.features[flash.fid];
    world.burst(f.x, f.y, f.z, CLS_COLOR[f.cls], 26);     // and a sparkle in the 3D world
    flashes++;
  }
  // 1.2 s and at least 10 drawn frames: a slow first frame (shader compile) must not eat the hint
  if (flash && flash.until && now > flash.until && (flash.frames || 0) >= 10) flash = null;
  if (!flash || !flash.until || !game || game.stage !== 'spot') { if (!el.hidden) el.hidden = true; return; }
  flash.frames = (flash.frames || 0) + 1;
  const f = game.d.features[flash.fid], [x, y, z] = P(f.x, f.y, f.z);
  if (z <= 0) { el.hidden = true; return; }
  el.style.left = x + 'px'; el.style.top = y + 'px';
  el.style.setProperty('--c', CLS_COLOR[f.cls]);
  if (el.hidden) el.hidden = false;
}

// ---------------------------------------------------------------- SCORE
function tints() {
  if (!game) return;
  const st = game.stage;
  if (st === 'route' && rv) {
    // the heat map of true risk (after) or of what the player knew (before)
    const sc = rv.mode === 'before' ? rv.m.known : rv.m.risk, m = new Map();
    for (const b of game.d.buildings) m.set(b.id, [heatColor(skin, sc[b.id]), 0.62]);
    world.setTint(m); return;
  }
  if (st !== 'score' || !game.changed) { world.setTint(sel >= 0 && st === 'score' ? new Map([[sel, [skin.ui['--accent'], 0.35]]]) : null); return; }
  const sc = game.scores(), m = new Map();
  for (const b of game.d.buildings) m.set(b.id, [b.id === sel ? skin.ui['--accent'] : heatColor(skin, sc[b.id].score), b.id === sel ? 0.55 : 0.62]);
  world.setTint(m);
}
function scorePanel() {
  const P_ = $('panel');
  const ag = aggregate(game.d, game.scores());
  const legend = `<div class="legend"><span><i style="background:${skin.world.heat[0]}"></i>Low</span><span><i style="background:${skin.world.heat[1]}"></i>Moderate</span><span><i style="background:${skin.world.heat[2]}"></i>High: look closer</span></div>`;
  const hoods = `<div class="kv">${ag.hoods.map((h) => `<span class="tag ${h.mean >= FLAG_AT ? 'hi' : ''}">${Wd().hoods[h.id]} ${h.mean}${h.high ? ` · ${h.high} flagged` : ''}</span>`).join('')}</div>`;
  if (!game.changed) {
    const c = game.change, b = game.d.buildings[c.bid];
    $('status').textContent = 'New imagery arrived';
    const kn = game.scores()[b.id], parts = kn.parts.map(([cls, pts]) => ({ cls, pts }));
    P_.innerHTML = `<div class="grab"></div><h2>New imagery: ${Wd().building} ${b.id} changed</h2><div class="card">
      <div class="chg"><span class="chgk">Before</span>${riskBar(base(b), parts, kn.score)}</div>
      <div class="chg"><span class="chgk" style="color:${CLS_COLOR[0]}">${icon(0, 18)} +${WEIGHTS[0]}</span>${riskBar(base(b), [...parts, { cls: 0, pts: WEIGHTS[0] }], Math.min(100, kn.score + WEIGHTS[0]))}</div></div>
      ${legend}<div class="row"><button class="btn" id="ack" type="button">Update the map</button></div>`;
    $('ack').onclick = () => {
      const r = game.apply([EV.ACK, tds()]);
      if (!r) return;
      sel = r.bid; focusBuilding(r.bid);
      const ch = game.change;
      rebuild();                                  // the new roof tank appears in the world
      world.burst(ch.x, ch.y, ch.z, CLS_COLOR[0], 26); sound.hit();
      toast(`${cap(Wd().building)} ${r.bid}: ${r.before} → ${r.after}`);
      scorePanel(); tints(); dirty();
    };
    requestAnimationFrame(layout);
    return;
  }
  $('status').textContent = `${BRACES - game.braced.size} of ${BRACES} braces left`;
  let selHtml = `<p>Tap a ${Wd().building} to see why it scores. Brace up to ${BRACES}.</p>`;
  if (sel >= 0) {
    const b = game.d.buildings[sel], s = game.scores()[sel];
    const on = game.braced.has(sel), hosp = b.use === 'hospital';
    selHtml = `<div class="card"><div class="row" style="justify-content:space-between"><b>${hosp ? Wd().origin : cap(Wd().building) + ' ' + b.id}</b><span class="tag">${b.storeys + (b.added ? 1 : 0)} storeys</span></div>
      <div class="exrow">${s.parts.length ? s.parts.map(([c]) => featChip({ cls: c, spotted: true }, Wd())).join('') : '<span class="tag">Nothing spotted</span>'}</div>
      ${riskBar(base(b), s.parts.map(([cls, pts]) => ({ cls, pts })), s.score)}
      <div class="sub">${screening(s.score)}</div>
      ${hosp ? '<div class="sub">The hospital is already on the retrofit list.</div>' :
      `<button class="btn ${on ? 'alt' : ''} wide" id="brace" type="button" aria-pressed="${on}">${on ? 'Remove brace' : `${Wd().brace} this ${Wd().building}`}</button>`}</div>`;
  }
  P_.innerHTML = `<div class="grab"></div>${selHtml}${hoods}${legend}
    <div class="row"><button class="btn alt" id="how" type="button" style="flex:none">Scoring</button><button class="btn danger" id="quake" type="button">${hazard === 'flood' ? 'Bring the flood' : 'Trigger the quake'}</button></div>`;
  $('how').onclick = howCard;
  $('quake').onclick = quake;
  const br = document.getElementById('brace');
  if (br) br.onclick = () => {
    const r = game.apply([EV.BRACE, tds(), sel]);
    if (!r) { toast(`All ${BRACES} braces used. Remove one first.`, 'bad'); return; }
    if (r.on) { const b = game.d.buildings[sel]; world.burst((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.h + 2, skin.world.braced, 24); sound.brace(); }
    toast(r.on ? `${Wd().braced}: ${Wd().building} ${sel}` : 'Brace removed', r.on ? 'good' : '');
    scorePanel(); dirty();
  };
  requestAnimationFrame(layout);
}
function focusBuilding(bid) {
  const b = game.d.buildings[bid];
  const f = fitCam(game.d, area().aspect, cam.pitch, cam.yaw, 0);
  goal = clampCam({ ...cam, tx: (b.x0 + b.x1) / 2, ty: (b.y0 + b.y1) / 2, dist: f.dist * 0.5 });
  if (reduced.matches) { cam = goal; goal = null; }
}
function howCard() {
  const ex = { base: 23, parts: [{ cls: 2, pts: WEIGHTS[2] }, { cls: 4, pts: WEIGHTS[4] }] };
  showResult(`<h2>How a ${Wd().building} scores</h2>
    <div class="honest">A game score, not an engineering assessment. It can only suggest a closer look. It never says a ${Wd().building} is safe.</div>
    ${weightsDiagram(Wd())}
    <h3>Example</h3>
    <div class="exrow">${featChip({ cls: 2, spotted: true }, Wd())}${featChip({ cls: 4, spotted: true }, Wd())}<span class="tag">5 storeys</span></div>
    ${riskBar(ex.base, ex.parts, ex.base + ex.parts.reduce((a, p) => a + p.pts, 0))}
    <p class="fine2">Line at ${FLAG_AT}: closer look suggested. Only features you spot count.</p>
    <p class="fine2"><b style="color:var(--good)">⛨ ${Wd().brace}</b>: 60% less likely to fail.</p>`, 'Got it', () => {});
}
function quake() {
  const o = game.apply([EV.QUAKE, tds()]);
  if (!o) return;
  sel = -1; draftHood = 0; draft = [game.d.hoods[0].node];
  world.setTint(null);
  world.setPost(postManifest());
  world.setLook('route');
  // pull back to see the whole district, then play the event
  const c = fitCam(game.d, (W / Math.max(50, H - 64 - Math.round(H * 0.3))), 0.85, cam.yaw, 0.02, 14);
  goal = reduced.matches ? null : c; if (reduced.matches) cam = c;
  hazardAt = performance.now();
  world.playHazard(o.collapsed, game.hazard, { instant: reduced.matches });
  if (game.hazard === 'quake') sound.quake(); else sound.noise(2.5, 260, 0.5);
  $('tools').hidden = true; $('panel').hidden = true; $('camctl').hidden = true;
  $('status').textContent = game.hazard === 'quake' ? 'Shaking…' : 'Water rising…';
  setTimeout(() => {
    hazardAt = -1;
    startReveal();
  }, reduced.matches ? 50 : 4200);
  dirty();
}

// ---------------------------------------------------------------- QUAKE REVEAL (P031: show, don't tell)
// Same model and card deck as the MVP (apps/brace/src/reveal.js, deck.js). The
// 3D collapse has already played; the reveal adds the risk heat map, pins,
// dashed silhouettes over the rubble, and feature callouts anchored in 3D.
const deck = new Deck($('app'), {
  words: () => Wd(),
  heat: () => skin.world.heat,
  announce: (m) => ann(m),
  store,
  onKey: () => showLegend(true),
  onCell: (bid) => { ann(`${Wd().building} ${bid}: risk ${rv ? rv.m.risk[bid] : ''}`); sound.tap(); },
  onLinks: (on) => { ann(on ? 'Links shown' : 'Links hidden'); sound.tap(); },
  onBefore: (bid) => showBefore(bid),
  onCelebrate: (bids) => { sound.done(); for (const bid of bids) { const b = game.d.buildings[bid]; world.burst((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.h + 4, '#f5b301', 26); } },
  onFocus: (card, i, first) => {
    if (!rv) return;
    rv.card = card;
    if (first) game.apply([EV.REVEAL, tds(), card.bid]);
    revealFocus(card); sound.tap(); dirty();
  },
  onCompare: (mode) => { if (rv) { rv.mode = mode; tints(); ann(mode === 'before' ? 'Before: risk as you knew it' : 'After: true risk and what failed'); dirty(); } },
  onDone: () => endReveal()
});
function startReveal() {
  const m = revealModel(game);
  rv = { m, card: m.cards[0], mode: 'after' };
  // P033: types that caused a failure before they were taught are taught next
  if (m.teach) { skill = queueTeach(skill, m.teach); store.set('brace.skill', saveSkill(skill)); }
  saveLocal();
  legendSoon();
  clearTimeout(toastT); $('toast').className = 'off';
  renderStage();
  deck.show(m);
  layout();
  goal = clampCam(overviewCam());
  if (reduced.matches) { cam = goal; goal = null; }
  ann(`${cap(Wd().hazard[hazard])}: ${m.failed.length} ${Wd().building}${m.failed.length === 1 ? '' : 's'} failed${m.held.length ? `, ${m.held.length} braced held` : ''}${m.blocked.length ? `, ${m.blocked.length} street${m.blocked.length === 1 ? '' : 's'} closed` : ''}.`);
  dirty();
}
function endReveal() {
  if (!rv) return;
  rv = null; deck.close(); $('calls').innerHTML = ''; closeLegend(); document.getElementById('bsheet')?.remove();
  renderStage();
  frameTop(reduced.matches);
  ann('Plan an escape route for each neighbourhood.');
}
function overviewCam() {
  const T = Math.PI / 2, yaw = T * Math.round(cam.yaw / T);
  const f = fitCam(game.d, area().aspect, 1.0, yaw, 0, 8);
  return { ...f, dist: f.dist * 0.94 };
}
function revealFocus(card) {
  const d = game.d, bids = card.kind === 'failed' ? [card.bid] : card.kind === 'held' ? card.list.map((b) => b.bid) : [];
  if (!bids.length) goal = clampCam(overviewCam());
  else {
    const bs = bids.map((i) => d.buildings[i]);
    const x0 = Math.min(...bs.map((b) => b.x0)), x1 = Math.max(...bs.map((b) => b.x1));
    const y0 = Math.min(...bs.map((b) => b.y0)), y1 = Math.max(...bs.map((b) => b.y1));
    const y = bs[0].front === 'n' ? Math.PI : 0, T = Math.PI * 2, yaw = y + T * Math.round((cam.yaw - y) / T);
    const R = Math.max(44, Math.hypot(x1 - x0, y1 - y0) / 2 + 14);
    goal = clampCam(frameAround((x0 + x1) / 2, (y0 + y1) / 2, yaw, R, 0.9));
  }
  if (reduced.matches) { cam = goal; goal = null; }
}
/** Distance that fits a circle of radius R (0..18 m high) in the view area. */
function frameAround(tx, ty, yaw, R, pitch) {
  const A = area(), pts = [];
  for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; pts.push([tx + R * Math.cos(a), ty + R * Math.sin(a), 0], [tx + R * Math.cos(a), ty + R * Math.sin(a), 18]); }
  let lo = 40, hi = 1600;
  for (let k = 0; k < 36; k++) {
    const mid = (lo + hi) / 2, B = basis({ tx, ty, yaw, pitch, dist: mid });
    const ok = pts.every(([x, y, z]) => { const [u, v, Z] = project(B, A.aspect, x, y, z); return Z > NEAR && u > 0.06 && u < 0.94 && v > 0.06 && v < 0.94; });
    if (ok) hi = mid; else lo = mid;
  }
  return { tx, ty, yaw, pitch, dist: hi };
}
// ---- the marker legend (P033 "what does everything mean?"): once per marker kind, then on "?"
const legendSeen = () => new Set((store.get('brace.pref.legend') || '').split(',').filter(Boolean));
let legendT = 0;
function legendSoon() { clearTimeout(legendT); legendT = setTimeout(() => { if (rv && !goal) showLegend(false); else if (rv) legendSoon(); }, 700); }
function closeLegend() { clearTimeout(legendT); document.getElementById('rlegend')?.remove(); }
function showLegend(all) {
  if (!rv) return;
  overlay(performance.now());
  const seen = legendSeen(), mk = markers.filter((m) => all || !seen.has(m.kind));
  if (!mk.length) return;
  const el = deckLegend($('app'), mk, () => {}, area().y + 56);
  if (!el) return;
  for (const m of mk) seen.add(m.kind);
  store.set('brace.pref.legend', [...seen].join(','));
  ann('Marks: ' + [...el.querySelectorAll('.lt')].map((t) => t.textContent).join(', '));
}
// ---- "what it looked like before" (P033): the building standing, rendered by three.js from 2-3 views
function showBefore(bid) {
  if (!rv) return;
  const b = revealBuilding(game, bid), d = game.d;
  const feats = b.feats.filter((f) => !f.spotted).map((f) => ({ cls: f.cls, fid: f.fid, fresh: !f.taught }));
  closeLegend();
  deckBefore($('app'), {
    title: `${cap(Wd().building)} ${bid} · before`, feats, words: Wd(), views: 3,
    draw: (c, k) => {
      const r = c.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
      c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
      const cm = beforeCams(d, bid, W / H)[k];
      const crop = world.snapshot(cm, c, W, H);
      const B = basis(cm);
      return feats.map((f) => { const F = d.features[f.fid], [u, v, z] = project(B, W / H, F.x, F.y, F.z); return { fid: f.fid, u: z > NEAR ? (u - crop.x) / crop.w : -1, v: (v - crop.y) / crop.h }; });
    },
    onClose: () => { ann('Back to the card'); sound.tap(); }
  });
  sound.tap();
  ann(`${cap(Wd().building)} ${bid} before the ${Wd().hazard[hazard]}: ${feats.map((f) => Wd().feature[f.cls]).join(', ')}.`);
}
function revealChip() {
  const m = rv.m, bits = [];
  if (m.failed.length) bits.push(`<span style="color:var(--bad);font-weight:800">✕</span> ${m.failed.length} failed`);
  if (m.held.length) bits.push(`<span style="color:var(--good);font-weight:800">⛨</span> ${m.held.length} held`);
  return bits.join(' · ') || 'Nothing failed';
}
/** 2D marks for the reveal, each recorded in the rendered-state manifest. */
function revealOverlay(now) {
  const c = octx, d = game.d, m = rv.m, A = area();
  const on = (x, y, z) => z > 0 && x >= 0 && x <= W && y >= A.y && y <= A.y + A.h;
  const focus = new Set(rv.card.kind === 'failed' ? [rv.card.bid] : (rv.card.list || []).map((b) => b.bid));
  const t = reduced.matches ? null : now / 1000, ovw = rv.card.kind === 'overview';
  // closed streets: a striped road barrier, never the failed building's ✕ (P033)
  for (const eid of m.blocked) {
    const e = d.edges[eid], a = d.nodes[e.a], b = d.nodes[e.b], [x, y, z] = P((a.x + b.x) / 2, (a.y + b.y) / 2, 3);
    if (z > 0) drawBarrier(c, x, y, 0.95, skin.ui['--bad']);
    if (on(x, y, z)) markers.push({ kind: 'closed', icon: 'barrier', edge: eid, x, y });
  }
  if (rv.mode === 'before') {
    for (const b of d.buildings) {
      const br = game.braced.has(b.id), flag = m.known[b.id] >= FLAG_AT;
      if (!br && !flag) continue;
      const [x, y, z] = P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.h + 8);
      if (z <= 0) continue;
      pin(x, y, br ? skin.world.braced : skin.ui['--bad'], br ? '⛨' : '!');
      if (on(x, y, z)) markers.push({ kind: br ? 'braced' : 'flag', bid: b.id, x, y });
    }
    return;
  }
  // heat rings on the ground around moderate and high true risk
  for (const b of d.buildings) {
    if (m.risk[b.id] < 35) continue;
    const q = [[b.x0 - 2.6, b.y0 - 2.6], [b.x1 + 2.6, b.y0 - 2.6], [b.x1 + 2.6, b.y1 + 2.6], [b.x0 - 2.6, b.y1 + 2.6]].map(([x, y]) => P(x, y, 0.1));
    if (q.some((p) => p[2] <= 0)) continue;
    c.strokeStyle = heatColor(skin, m.risk[b.id]); c.lineWidth = 3.5; c.globalAlpha = 0.9;
    c.beginPath(); q.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.stroke(); c.globalAlpha = 1;
  }
  // the building picked on the overview (a cell or a map tap): a dark dashed ring and its score
  if (ovw && deck.sel >= 0) {
    const b = d.buildings[deck.sel], [x, y, z] = P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.h + 8);
    if (z > 0) { c.save(); c.strokeStyle = '#1d232b'; c.lineWidth = 3; c.setLineDash([4, 3]); c.beginPath(); c.arc(x, y, 18, 0, 7); c.stroke(); c.restore();
      if (!m.failed.includes(deck.sel) && !m.held.includes(deck.sel)) pin(x, y, heatColor(skin, m.risk[deck.sel]), String(m.risk[deck.sel]));
      markers.push({ kind: 'picked', bid: deck.sel, x, y }); }
  }
  // failed: a large red ring and ✕; the focused one pulses slowly, red and white trading places (P033)
  for (const bid of m.failed) {
    const b = d.buildings[bid], f = focus.has(bid);
    ghostBox(b, f);
    const [x, y, z] = P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.h + 12);
    if (z <= 0) continue;
    if (ovw) drawPulse(c, x, y, skin.ui['--bad'], t, 17);
    drawFailMark(c, x, y, f, t, skin.ui['--bad'], skin.font);
    if (on(x, y, z)) markers.push({ kind: 'failed', style: 'ring', focus: f, bid, x, y });
  }
  for (const bid of m.held) {
    const b = d.buildings[bid], [x, y, z] = P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.h + 8);
    if (z <= 0) continue;
    if (ovw) drawPulse(c, x, y, skin.world.braced, t, 13);
    if (focus.has(bid)) { c.strokeStyle = skin.world.braced; c.lineWidth = 3; c.beginPath(); c.arc(x, y, 17, 0, 7); c.stroke(); }
    pin(x, y, skin.world.braced, '⛨');
    if (on(x, y, z)) markers.push({ kind: 'held', bid, x, y });
  }
}
/** Where a building's reveal marker sits on screen (leader lines start there), or null. */
function revealAt(bid) {
  const b = game.d.buildings[bid], fl = rv && rv.m.failed.includes(bid);
  const [x, y, z] = P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.h + (fl ? 12 : 8)), A = area();
  return z > 0 && x > 0 && x < W && y > A.y && y < A.y + A.h ? [x, y] : null;
}
/** A dashed red silhouette of the building that stood here, over its rubble. */
function ghostBox(b, strong) {
  const c = octx, k = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]];
  const lo = k.map(([x, y]) => P(x, y, 0)), hi = k.map(([x, y]) => P(x, y, b.h));
  if ([...lo, ...hi].some((q) => q[2] <= 0)) return;
  c.save(); c.setLineDash(strong ? [6, 4] : [4, 4]); c.strokeStyle = skin.ui['--bad']; c.lineWidth = strong ? 2.4 : 1.5; c.globalAlpha = strong ? 0.95 : 0.75;
  if (strong) { c.fillStyle = 'rgba(180,35,24,.10)'; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; c.beginPath(); c.moveTo(lo[i][0], lo[i][1]); c.lineTo(lo[j][0], lo[j][1]); c.lineTo(hi[j][0], hi[j][1]); c.lineTo(hi[i][0], hi[i][1]); c.closePath(); c.fill(); } }
  c.beginPath();
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; c.moveTo(lo[i][0], lo[i][1]); c.lineTo(lo[j][0], lo[j][1]); c.moveTo(hi[i][0], hi[i][1]); c.lineTo(hi[j][0], hi[j][1]); c.moveTo(lo[i][0], lo[i][1]); c.lineTo(hi[i][0], hi[i][1]); }
  c.stroke(); c.restore();
}
/** The focused card's risk features as DOM callouts anchored at their 3D positions. */
function placeCalls() {
  const el = $('calls');
  // leader lines between the overview's cells and the buildings on the map (P033)
  if (rv && rv.mode === 'after' && game.stage === 'route' && hazardAt < 0) for (const l of deck.links(revealAt)) markers.push({ kind: 'link', bid: l.bid, on: l.on, x: l.x, y: l.y });
  else deck.links(() => null);
  if (!rv || rv.mode !== 'after' || game.stage !== 'route') { if (el.childElementCount) { el.innerHTML = ''; el.dataset.k = ''; } return; }
  const cd = rv.card, feats = (cd.kind === 'failed' ? [cd.b] : cd.list || []).flatMap((b) => b.feats);
  const key = cd.bid + ':' + feats.length;
  if (el.dataset.k !== key) {
    el.dataset.k = key;
    el.innerHTML = feats.map((f) => deckCall(f)).join('');
  }
  const A = area();
  [...el.children].forEach((n) => {
    const f = game.d.features[+n.getAttribute('data-fid')], [x, y, z] = P(f.x, f.y, f.z);
    const vis = z > 0 && x > 0 && x < W && y > A.y && y < A.y + A.h;
    n.style.left = x + 'px'; n.style.top = y + 'px'; n.style.display = vis ? '' : 'none';
    if (vis) markers.push({ kind: 'feature', fid: f.id, cls: f.cls, bid: f.bid, x, y });
  });
}

// ---------------------------------------------------------------- ROUTE
function nodePts(nodes) { return nodes.map((id) => [game.d.nodes[id].x, game.d.nodes[id].y]); }
function refreshRibbons() {
  if (!game) return;
  const st = game.stage, list = [];
  if (rd) {
    // the player's routes (dimmed off-focus; the latest try replaces the original) and the ideal as a glowing ghost on top
    const focus = rd.card && rd.card.kind === 'rhood' ? rd.card.hood : -1;
    for (const x of rd.m.hoods) {
      const last = game.tries.filter((t) => t.hood === x.hood).pop(), rt = last ? last.rt : x.mine;
      if (rt) list.push({ pts: nodePts(rt.nodes), col: HOOD_COL[x.hood], dash: focus >= 0 && focus !== x.hood });
    }
    for (const x of rd.m.hoods) if (x.best && (focus === x.hood || (focus < 0 && !rdOk(rdCue(x))))) list.push({ pts: nodePts(x.best.nodes), col: '#5fe3a1', ghost: true, w: 7 });
    if (rd.drawing >= 0 && rd.draft.length > 1) list.push({ pts: nodePts(rd.draft), col: HOOD_COL[rd.drawing], dash: true });
    world.setRibbons(list);
    return;
  }
  if (st === 'route' || (st === 'triage' && flow)) {
    game.routes.forEach((rt, h) => { if (rt) list.push({ pts: nodePts(rt.nodes), col: HOOD_COL[h] }); });
    if (st === 'route' && !game.routes[draftHood] && draft.length > 1) list.push({ pts: nodePts(draft), col: HOOD_COL[draftHood], dash: true });
  }
  world.setRibbons(list);
}
function routePanel() {
  const d = game.d, P_ = $('panel');
  const done = game.routes.filter(Boolean).length;
  $('status').textContent = `${done} of ${d.hoods.length} routes drawn`;
  const chips = d.hoods.map((h) => {
    const rt = game.routes[h.id];
    return `<button type="button" class="tok ${h.id === draftHood ? 'sel' : ''}" data-hood="${h.id}" style="--c:${HOOD_COL[h.id]}"><span class="dot">${rt ? '✓' : h.id + 1}</span>${Wd().hoods[h.id]}<small>${h.pop}</small></button>`;
  }).join(' ');
  const h = d.hoods[draftHood];
  P_.innerHTML = `<div class="grab"></div><div class="howto">${routeExample(HOOD_COL[draftHood])}<p>Tap corners from <b style="color:${HOOD_COL[draftHood]}">${Wd().hoods[draftHood]}</b> to open space. Avoid <span class="barr" role="img" aria-label="closed streets"></span>.</p></div>
    <div class="kv" role="group" aria-label="Neighbourhoods">${chips}</div>
    <div class="row"><button class="btn alt" id="undo" type="button">Undo</button><button class="btn alt" id="clear" type="button">Clear</button><button class="btn" id="run" type="button" ${done ? '' : 'disabled'}>Evacuate</button></div>`;
  P_.querySelectorAll('[data-hood]').forEach((b) => b.addEventListener('click', () => {
    draftHood = +b.getAttribute('data-hood');
    const rt = game.routes[draftHood];
    draft = rt ? rt.nodes.slice() : [d.hoods[draftHood].node];
    routePanel(); refreshRibbons(); dirty();
  }));
  $('undo').onclick = () => {
    if (game.routes[draftHood]) { game.apply([EV.CLEAR, tds(), draftHood]); draft = draft.slice(0, -1); }
    else if (draft.length > 1) draft.pop();
    routePanel(); refreshRibbons(); dirty();
  };
  $('clear').onclick = () => { game.apply([EV.CLEAR, tds(), draftHood]); draft = [h.node]; routePanel(); refreshRibbons(); dirty(); };
  $('run').onclick = runEvac;
  requestAnimationFrame(layout);
}
/** A tiny animated example of drawing a route (same drawing as the MVP's): meeting point -> corners -> open space, around a closed street. */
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
    const [x, y, z] = P(n.x, n.y, 0);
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
  if (i >= 0) { draft = draft.slice(0, i + 1); refreshRibbons(); dirty(); return; }
  const end = draft[draft.length - 1];
  const e = d.edges.findIndex((ed) => (ed.a === end && ed.b === n) || (ed.b === end && ed.a === n));
  if (e < 0) { toast('Pick a corner next to the end of your route'); sound.miss(); return; }
  if (stepEdge(d, game.outcome.blocked, end, n) < 0) { toast('That street is blocked', 'bad'); sound.miss(); return; }
  draft.push(n); sound.tap();
  const sp = d.spaces.findIndex((s) => s.entry.includes(n));
  if (sp >= 0) {
    const r = game.apply([EV.ROUTE, tds(), draftHood, sp, draft.length, ...draft]);
    if (r) {
      sound.hit();
      toast(`${Wd().hoods[draftHood]} → ${Wd().space[d.spaces[sp].kind]}: ${(draft.length - 1) * d.P} m`, 'good');
      const next = d.hoods.findIndex((hh) => !game.routes[hh.id]);
      if (next >= 0) { draftHood = next; draft = [d.hoods[next].node]; }
    }
  }
  routePanel(); refreshRibbons(); dirty();
}
function runEvac() {
  const routes = game.routes.filter(Boolean);
  const r = game.apply([EV.EVAC, tds()]);
  if (!r) return;
  flow = new Flow(game.d, game.outcome.blocked, routes);
  flowAcc = 0;
  $('panel').innerHTML = `<div class="grab"></div><h2>Evacuating…</h2><p id="flowtxt" aria-live="off">0 of ${flow.total} ${Wd().residents} safe</p><div class="bar"><i id="flowbar" style="width:0"></i></div>
    <div class="row" style="margin-top:10px"><button class="btn alt" id="skip" type="button">Skip to result</button></div>`;
  $('skip').onclick = () => { while (!flow.done) flow.step(); };
  if (reduced.matches && !autoplaying) while (!flow.done) flow.step();
  dirty();
}
function flowTick(dt) {
  if (!flow) return;
  if (!flow.done) {
    flowAcc += dt * 60;
    while (flowAcc >= 1 && !flow.done) { flow.step(); flowAcc--; }
    const res = flow.result();
    const t = document.getElementById('flowtxt');
    if (t) t.textContent = `${res.evac} of ${res.total} ${Wd().residents} safe · ${Math.floor(flow.t / 60)}:${String(flow.t % 60).padStart(2, '0')} of 10:00`;
    const b = document.getElementById('flowbar'); if (b) b.style.width = res.pct + '%';
    $('clock').textContent = `${Math.floor(flow.t / 60)}:${String(flow.t % 60).padStart(2, '0')}`;
  }
  world.setCrowd(flow.packs.map((p) => {
    const [x, y] = flow.pos(p), rt = flow.routes[p.r], a = game.d.nodes[rt.nodes[p.e]], b = game.d.nodes[rt.nodes[p.e + 1]];
    return { x, y, col: HOOD_COL[rt.hood], dir: Math.atan2(b.y - a.y, b.x - a.x) };
  }));
  if (flow.done && !flow.shown) {
    flow.shown = true;
    sound.done();
    flow = null; world.setCrowd([]);
    startRouteDebrief();
  }
}

// ---------------------------------------------------------------- ROUTE DEBRIEF (P032: the ideal as a 3D ghost, a hand at the first wrong corner)
const rdeck = new Deck($('app'), {
  id: 'rdeck', cls: 'rdeck', label: 'Your routes and the ideal ones', compare: false,
  words: () => Wd(), announce: (m) => ann(m),
  render: (c, i, n) => rdCard(c, i, n),
  say: (c) => (c.kind === 'rtotal' ? `You got ${rd.m.you} out. Ideal: ${rd.m.ideal}.` : rdSay(rd.m.hoods[c.hood])),
  goText: (all) => (all ? 'Move the patients →' : 'Skip'),
  bind: (el) => {
    el.querySelectorAll('[data-try]').forEach((b) => b.addEventListener('click', () => rdTry(+b.getAttribute('data-try'))));
    el.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', () => { rd.drawing = -1; rdRender(); refreshRibbons(); }));
  },
  onFocus: (c, i, first) => {
    if (!rd) return;
    rd.card = c;
    if (first) game.apply([EV.DEBRIEF, tds(), c.kind === 'rtotal' ? 0 : 1, c.kind === 'rtotal' ? 0 : c.hood]);
    if (rd.drawing >= 0 && (c.kind !== 'rhood' || c.hood !== rd.drawing)) rd.drawing = -1;
    rdFocus(c); refreshRibbons(); sound.tap(); dirty();
  },
  onDone: () => endRouteDebrief()
});
const rdCue = (x) => (x.tries && x.tryCue ? (x.tryIdeal ? (x.trySame ? 'same' : 'good') : x.tryCue.cue) : x.cue);
const rdOk = (cue) => cue === 'ideal' || cue === 'good' || cue === 'same';
/** The cue as the player reads it: a full space is named (P033: "Space full" pointed at the wrong space). */
const rdCueText = (x) => { const cue = rdCue(x), dv = x.tries && x.tryCue ? x.tryCue : x; return cue === 'full' && dv.full >= 0 ? `${Wd().space[game.d.spaces[dv.full].kind]} full` : CUE[cue]; };
const RD_SAY = { ideal: 'Your route is the ideal one.', good: 'Different, but just as fast.', start: 'No route drawn: nobody left.',
  turn: 'Turn here: the glowing path is faster.', narrow: 'Narrow street is slow. Take the wide one.', full: 'Full: the glow goes where there is room.',
  same: 'Your new route is the ideal one.' };
const rdSay = (x) => RD_SAY[rdCue(x)];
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
  const x = m.hoods[c.hood], col = HOOD_COL[x.hood], drawing = rd.drawing === x.hood, playing = rd.replay && rd.replay.hood === x.hood;
  // while the new route replays, the card still shows the previous result; then the bar grows to the new one (P033)
  const cue = playing ? rd.replay.prevCue : rdCue(x);
  const you = playing ? rd.replay.from : x.tries && x.tryEvac >= 0 ? x.tryEvac : x.you;
  const ok = rdOk(cue) && !playing;
  return `<div class="rh"><span class="ro" style="background:${col}" aria-hidden="true">${x.hood + 1}</span><b>${Wd().hoods[x.hood]}</b><span class="cue ${ok ? 'ok' : ''}">${ok ? '✓ ' : ''}${playing ? '▶ Replay' : rdCueText(x)}</span>${k}</div>
    ${deckVs(you, x.ideal, m.total, { you: playing ? (x.tries > 1 ? `Try ${x.tries - 1}` : 'You') : x.tries ? `Try ${x.tries}` : 'You', col, unit: 'people safe' })}
    <div class="rrow"><div class="say">${drawing ? 'Tap corners along the glow.' : playing ? 'Watch your new route.' : rdSay(x)}</div>${drawing
      ? '<button class="btn alt" type="button" data-cancel="1">Cancel</button>'
      : playing || cue === 'ideal' || cue === 'same' ? '' : `<button class="btn alt" type="button" data-try="${x.hood}">Try again</button>`}</div>`;
}
function rdTry(h) {
  if (!rd) return;
  rd.drawing = h; rd.draft = [game.d.hoods[h].node];
  rdRender(); refreshRibbons();
  ann(`Redraw ${Wd().hoods[h]}: tap corners along the glowing path.`);
  dirty();
}
/** Camera on a card: the whole district for the overview, else both routes of one neighbourhood; a sparkle at the corner. */
function rdFocus(c) {
  if (c.kind !== 'rhood') { frameTop(reduced.matches); return; }
  const x = rd.m.hoods[c.hood], d = game.d;
  const ns = [...(x.mine ? x.mine.nodes : []), ...(x.best ? x.best.nodes : [])].map((n) => d.nodes[n]);
  const x0 = Math.min(...ns.map((n) => n.x)), x1 = Math.max(...ns.map((n) => n.x)), y0 = Math.min(...ns.map((n) => n.y)), y1 = Math.max(...ns.map((n) => n.y));
  goal = clampCam(frameAround((x0 + x1) / 2, (y0 + y1) / 2, 0.18, Math.max(70, Math.hypot(x1 - x0, y1 - y0) / 2 + 30), 1.1));
  if (reduced.matches) { cam = goal; goal = null; }
  const at = rdAt(x);
  if (at >= 0) { const n = d.nodes[at]; world.burst(n.x, n.y, 2, rdOk(rdCue(x)) ? '#5fe3a1' : '#f59e0b', 18); }
}
/** Where the hand points for a neighbourhood: the divergence corner, or the end of an ideal route. */
function rdAt(x) {
  const cue = rdCue(x), tc = x.tries && x.tryCue ? x.tryCue : null;
  if (rd.drawing >= 0) return x.at >= 0 ? x.at : x.best.nodes[0];
  return rdOk(cue) ? x.best.nodes[x.best.nodes.length - 1] : tc ? tc.at : x.at;
}
function rdTap(px, py) {
  const d = game.d, n = nodeAt(px, py), h = rd.drawing;
  if (n < 0 || h < 0) return;
  const i = rd.draft.indexOf(n);
  if (i >= 0) { rd.draft = rd.draft.slice(0, i + 1); refreshRibbons(); dirty(); return; }
  const end = rd.draft[rd.draft.length - 1];
  if (edgeBetween(d, end, n) < 0) { toast('Pick a corner next to the end of your route'); sound.miss(); return; }
  if (stepEdge(d, game.outcome.blocked, end, n) < 0) { toast('That street is blocked', 'bad'); sound.miss(); return; }
  rd.draft.push(n); sound.tap();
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
  refreshRibbons(); dirty();
}
/** Try again feedback (P033: "it just snaps"): the new route's people flow for a few
 *  seconds, then the You bar grows to its new value and the result is named. */
function rdReplay(h, from, prevCue, r) {
  const plan = game.ideal().routes.slice(); plan[h] = r.rt;
  rd.replay = { hood: h, from, to: r.evac, prevCue, flow: new Flow(game.d, game.outcome.blocked, plan.filter(Boolean)), acc: 0 };
  rdRender();
  if (reduced.matches) { while (!rd.replay.flow.done) rd.replay.flow.step(); rdReplayDone(); }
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
  if (x.tryIdeal) sound.done(); else sound.hit();
  toast(x.trySame ? '✓ Same as ideal' : x.tryIdeal ? '✓ As good as ideal' : `${R.to} safe · ideal ${x.ideal}`, x.tryIdeal ? 'good' : '');
  refreshRibbons();
}
function endRouteDebrief() {
  if (!rd) return;
  rd = null; rdeck.close();
  const el = document.getElementById('rpoint'); if (el) el.remove();
  renderStage();
  ann('Move the patients.');
}
/** 2D layer of the debrief: open-space counts, the flowing dashes on the ghost, meeting points, next corners while redrawing. */
function rdOverlay(now) {
  const c = octx, d = game.d, card = rd.card || { kind: 'rtotal' }, focus = card.kind === 'rhood' ? card.hood : -1, A = area();
  const on = (x, y, z) => z > 0 && x >= 0 && x <= W && y >= A.y && y <= A.y + A.h;
  for (const eid of game.outcome.blocked) {
    const e = d.edges[eid], a = d.nodes[e.a], b = d.nodes[e.b], [x, y, z] = P((a.x + b.x) / 2, (a.y + b.y) / 2, 3);
    if (z > 0) drawBarrier(c, x, y, 0.95, skin.ui['--bad']);
  }
  // space labels say whose plan each number is (P033): your fill, the ideal's as a ghost value;
  // on a "full" card the full space is red and the ideal's space shows it had room
  const fx = focus >= 0 ? rd.m.hoods[focus] : null, fdv = fx && fx.tries && fx.tryCue ? fx.tryCue : fx;
  const fullSp = fdv && rdCue(fx) === 'full' ? fdv.full : -1, roomSp = fullSp >= 0 ? fdv.room : -1;
  // label anchors, pushed apart when two spaces sit close on screen (narrow phones, tilted views)
  const lp = d.spaces.map((s2) => { const [x0, y] = P((s2.x0 + s2.x1) / 2, (s2.y0 + s2.y1) / 2, 0); return [Math.max(62, Math.min(W - 62, x0)), y]; });
  for (let i = 0; i < lp.length; i++) for (let j = i + 1; j < lp.length; j++) {
    const dx = lp[j][0] - lp[i][0], need = 124 - Math.abs(dx);
    if (need > 0 && Math.abs(lp[j][1] - lp[i][1]) < 50) { const sg = dx >= 0 ? 1 : -1; lp[i][0] -= sg * need / 2; lp[j][0] += sg * need / 2; }
  }
  for (const s2 of d.spaces) {
    const [x, y] = lp[s2.id];
    const mine = rd.m.fill[s2.id], full = s2.id === fullSp, room = s2.id === roomSp;
    if (full || room) { c.save(); c.strokeStyle = full ? skin.ui['--bad'] : skin.ui['--good']; c.lineWidth = 3; c.setLineDash(full ? [] : [6, 4]);
      c.beginPath(); c.ellipse(x, y + 4, 56, 30, 0, 0, 7); c.stroke(); c.restore(); }
    label(Wd().space[s2.kind], x, y - 14, full ? skin.ui['--bad'] : skin.ui['--good'], 13);
    label(`You ${mine}/${s2.cap}${full ? ' full' : ''}`, x, y + 3, full ? skin.ui['--bad'] : '#1d232b', 11.5, 750);
    label(room ? `Ideal ${rd.m.idealFill[s2.id]} · room` : `Ideal ${rd.m.idealFill[s2.id]}`, x, y + 18, skin.ui['--good'], 10.5, 700);
    if (full) markers.push({ kind: 'full', space: s2.id, x, y });
    if (room) markers.push({ kind: 'room', space: s2.id, x, y });
  }
  if (fullSp >= 0 && fdv.at >= 0) {
    const at = d.nodes[fdv.at], sp = d.spaces[fullSp];
    const [ax, ay] = P(at.x, at.y, 0.5), [bx, by] = P((sp.x0 + sp.x1) / 2, (sp.y0 + sp.y1) / 2, 0);
    const an = Math.atan2(by - ay, bx - ax), ex = bx - 62 * Math.cos(an), ey = by - 33 * Math.sin(an);
    c.save(); c.strokeStyle = skin.ui['--bad']; c.lineWidth = 3; c.setLineDash([7, 6]);
    c.beginPath(); c.moveTo(ax + 26 * Math.cos(an), ay + 26 * Math.sin(an)); c.lineTo(ex, ey); c.stroke(); c.setLineDash([]);
    c.fillStyle = skin.ui['--bad']; c.beginPath(); c.moveTo(ex + 6 * Math.cos(an), ey + 6 * Math.sin(an));
    c.lineTo(ex - 10 * Math.cos(an - 0.5), ey - 10 * Math.sin(an - 0.5)); c.lineTo(ex - 10 * Math.cos(an + 0.5), ey - 10 * Math.sin(an + 0.5)); c.closePath(); c.fill(); c.restore();
  }
  // the Try again replay: people flowing along the new plan, the redrawn neighbourhood in front
  if (rd.replay) for (const pk of rd.replay.flow.packs) {
    const fl = rd.replay.flow, hd = fl.routes[pk.r].hood, [wx, wy] = fl.pos(pk), [x, y, z] = P(wx, wy, 1);
    if (z <= 0) continue;
    c.globalAlpha = hd === rd.replay.hood ? 1 : 0.3;
    c.fillStyle = HOOD_COL[hd]; c.strokeStyle = '#fff'; c.lineWidth = 1.5;
    c.beginPath(); c.arc(x, y, hd === rd.replay.hood ? 5 : 3.5, 0, 7); c.fill(); c.stroke();
    c.globalAlpha = 1;
  }
  for (const x of rd.m.hoods) {
    if (!x.best || !(focus === x.hood || (focus < 0 && !rdOk(rdCue(x))))) continue;
    const pts = x.best.nodes.map((id) => P(d.nodes[id].x, d.nodes[id].y, 1.2));
    if (pts.some((p) => p[2] <= 0)) continue;
    c.save(); c.lineCap = 'round'; c.lineJoin = 'round'; c.setLineDash([10, 9]); c.lineDashOffset = reduced.matches ? 0 : -((now / 35) % 19);
    const path = () => { c.beginPath(); pts.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py))); };
    c.save(); c.setLineDash([]); c.strokeStyle = 'rgba(95,227,161,.55)'; c.lineWidth = 13; c.shadowColor = skin.ui['--good']; c.shadowBlur = 14; path(); c.stroke(); c.restore();
    c.strokeStyle = 'rgba(255,255,255,.97)'; c.lineWidth = 5; path(); c.stroke(); c.restore();
    const [ax, ay] = pts[pts.length - 2], [bx, by] = pts[pts.length - 1], an = Math.atan2(by - ay, bx - ax);
    c.fillStyle = skin.ui['--good']; c.strokeStyle = '#fff'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(bx + 4 * Math.cos(an), by + 4 * Math.sin(an)); c.lineTo(bx - 14 * Math.cos(an - 0.5), by - 14 * Math.sin(an - 0.5)); c.lineTo(bx - 14 * Math.cos(an + 0.5), by - 14 * Math.sin(an + 0.5)); c.closePath(); c.fill(); c.stroke();
    if (on(bx, by, 1)) markers.push({ kind: 'ghost', hood: x.hood, x: bx, y: by });
  }
  if (rd.drawing >= 0 && rd.draft.length) {
    const end = rd.draft[rd.draft.length - 1];
    for (const n of d.nodes) {
      if (!(stepEdge(d, game.outcome.blocked, end, n.id) >= 0 && !rd.draft.includes(n.id))) continue;
      const [x, y] = P(n.x, n.y, 0);
      c.fillStyle = skin.ui['--accent']; c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(x, y, 10, 0, 7); c.fill(); c.stroke();
    }
  }
  for (const h of d.hoods) {
    const n = d.nodes[h.node], [x, y] = P(n.x, n.y, 0), x2 = rd.m.hoods[h.id];
    c.globalAlpha = focus >= 0 && focus !== h.id ? 0.45 : 1;
    c.fillStyle = HOOD_COL[h.id]; c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.arc(x, y, 14, 0, 7); c.fill(); c.stroke();
    c.fillStyle = '#fff'; c.font = `800 13px ${skin.font}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(rdOk(rdCue(x2)) ? '✓' : String(h.id + 1), x, y + 0.5);
    c.globalAlpha = 1;
  }
}
/** The pointing hand (DOM, so testable), anchored at the corner in 3D. */
function placePoint() {
  let el = document.getElementById('rpoint');
  const c = rd && rd.card;
  if (!rd || !c || c.kind !== 'rhood') { if (el) el.remove(); return; }
  const x = rd.m.hoods[c.hood], cue = rdCue(x), ok = rdOk(cue), at = rdAt(x);
  if (at < 0 || rd.replay) { if (el) el.remove(); return; }     // the result is named after the replay, not before
  const key = `${c.hood}:${cue}:${at}:${x.tries}`;
  if (!el || el.dataset.k !== key) {
    if (el) el.remove();
    const wrap = document.createElement('div');
    wrap.innerHTML = deckHand(ok ? '✓ ' + CUE[cue] : rdCueText(x), { ok, id: 'rpoint' });
    el = /** @type {HTMLElement} */ (wrap.firstElementChild); el.dataset.k = key;
    $('app').appendChild(el);
  }
  const n = game.d.nodes[at], [px, py, pz] = P(n.x, n.y, 0.5), A = area();
  const vis = pz > 0 && py > A.y && py < A.y + A.h;
  el.style.transform = `translate(${px}px,${py}px)`; el.style.display = vis ? '' : 'none';
  if (vis) markers.push({ kind: 'pointer', hood: c.hood, node: at, cue, x: px, y: py });
}

// ---------------------------------------------------------------- TRIAGE
function tokLabel(t) { return t.kind === 'truck' ? Wd().truck[t.type] : Wd().patient[t.type]; }
function late(i) {
  const t = game.sc.tokens[i], a = game.assign[i];
  return t.kind === 'patient' && a >= 0 && game.sc.dests[a].etaP > DEADLINE[t.type];
}
const glyph = (t) => (t.kind === 'truck' ? supplyIcon(t.type, 15) : String(POINTS[t.type]));
/** A supply as an icon with its state: ✓ there, ✕ missing (ux-principles: icons, not sentences). */
const needIc = (type, ok, words) => `<span class="need ${ok ? 'met' : ''}" role="img" aria-label="${words} ${ok ? 'supplied' : 'missing'}">${supplyIcon(type, 14)}${ok ? '✓' : '✕'}</span>`;
function yardHtml(hTok = new Set()) {
  const sc = game.sc, seen = new Map();
  sc.tokens.forEach((t, i) => {
    if (game.assign[i] >= 0) return;
    const k = t.kind + t.type;
    if (!seen.has(k)) seen.set(k, { t, i, n: 0, sel: false });
    const g = seen.get(k); g.n++;
    if (selTok === i) g.sel = true;
  });
  return [...seen.values()].map(({ t, i, n, sel: s }) => {
    const id = s ? selTok : i;
    const sub = t.kind === 'truck' ? 'supply' : `≤${DEADLINE[t.type]} min`, req = t.kind === 'patient' && REQUIRES[t.type];
    const hinted = sc.tokens.some((t2, j) => hTok.has(j) && t2.kind + t2.type === t.kind + t.type);
    return `<button type="button" class="tok ${s ? 'sel' : ''} ${hinted ? 'hint' : ''}" data-tok="${id}" style="--c:${TYPE_COL[t.type]}" aria-pressed="${s}" aria-label="${tokLabel(t)}, ${n} waiting, ${req ? 'needs ' + req + ', ' : ''}${sub}"><span class="dot">${glyph(t)}</span><span class="tl"><b>${tokLabel(t)}${req ? ` <span class="nreq">${supplyIcon(req, 12)}</span>` : ''}</b><small>${sub}${n > 1 ? ' · ×' + n : ''}</small></span></button>`;
  }).join('');
}
function triagePanel() {
  if (game.stage === 'done' && td) { dPanel(); return; }
  const sc = game.sc, P_ = $('panel'), done = game.stage === 'done';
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
    const needs = D.needs.map((n) => needIc(n, sup.has(k + ':' + n), Wd().truck[n])).join(' ');
    const acc = D.kind === 'shelter' ? `${Wd().patient.general} only` : 'any group';
    return `<div class="dest ${D.etaP == null ? 'cut' : ''} ${can[k] ? 'can' : ''} ${hDest.has(k) && !can.length ? 'hintdest' : ''}" data-dest="${k}" role="button" tabindex="0" aria-label="Send to ${Wd().dest[k]}">
      <div class="h"><span>${Wd().dest[k]}</span><span class="beds">${used}/${D.beds} beds</span></div>
      <div class="m">${eta} · takes ${acc}</div><div class="needs">${needs}</div>${inn ? `<div class="in">${inn}</div>` : ''}</div>`;
  }).join('');
  const sent = game.assign.filter((a) => a >= 0).length;
  $('status').textContent = done ? 'Dispatched' : `${sent} of ${sc.tokens.length} sent`;
  const yard = yardHtml(hTok);
  const lost = `<span class="lostrow"><b>${Wd().origin}</b>${needIc('power', false, 'power')}${needIc('water', false, 'water')}</span>`;
  P_.innerHTML = `<div class="grab"></div><p class="lead">${selTok >= 0 ? `Now tap where <b>${tokLabel(sc.tokens[selTok])}</b> should go.` : `${lost}Move each group somewhere that can take it in time.`}</p>
    <div class="needkey" aria-hidden="true"><span>${Wd().patient.icu} needs ${supplyIcon('power', 14)}</span><span>${Wd().patient.dialysis} needs ${supplyIcon('water', 14)}</span></div>
    <div id="yard" aria-label="Waiting">${yard || '<span class="empty">Everyone has somewhere to go.</span>'}</div>
    ${dests}
    <div class="row"><button class="btn" id="dispatch" type="button" ${done ? 'disabled' : ''}>Dispatch</button></div>
    <p class="fine">Numbers are priority points. All patients here are synthetic.</p>`;
  P_.querySelectorAll('[data-tok]').forEach((el) => bindTok(el));
  P_.querySelectorAll('[data-dest]').forEach((el) => {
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
      sound.miss();
      toast(c.why === 'cut' ? 'No road gets there' : c.why === 'full' ? 'No beds left there' : `${Wd().dest[dest]} cannot take ${tokLabel(t)}`, 'bad');
      return;
    }
  }
  const r = game.apply([EV.ASSIGN, tds(), selTok, dest + 1]);
  if (!r) return;
  if (r.late) { toast(`${tokLabel(t)} will arrive too late`, 'bad'); sound.miss(); }
  else if (dest >= 0) { toast(`${tokLabel(t)} → ${Wd().dest[dest]}`, 'good'); sound.tap(); }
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
  el.addEventListener('pointercancel', () => { if (ghost) { ghost.remove(); ghost = null; } id = -1; });
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    if (el._dragged) { el._dragged = false; return; }
    selTok = selTok === i ? -1 : i;
    triagePanel();
  });
}
/** Shortest open path between two nodes (presentation only: where the vehicles drive). */
function pathNodes(a, b) {
  const d = game.d, adj = adjacency(d, game.outcome.blocked), prev = d.nodes.map(() => -1), seen = new Set([a]), q = [a];
  while (q.length) { const u = q.shift(); if (u === b) break; for (const [v] of adj[u]) if (!seen.has(v)) { seen.add(v); prev[v] = u; q.push(v); } }
  const out = [b]; let u = b;
  while (u !== a && prev[u] >= 0) { u = prev[u]; out.unshift(u); }
  return out[0] === a ? out : [a];
}
function dispatch() {
  const r = game.apply([EV.DISPATCH, tds()]);
  if (!r) return;
  triagePanel();
  // vehicles leave the hospital (patients) and the depot (supplies) for each destination
  const d = game.d, sc = game.sc, vs = [];
  sc.dests.forEach((D, k) => {
    const pats = sc.tokens.filter((t, i) => t.kind === 'patient' && game.assign[i] === k).length;
    const trucks = sc.tokens.filter((t, i) => t.kind === 'truck' && game.assign[i] === k).length;
    if (pats && D.etaP != null) vs.push({ pts: nodePts(pathNodes(d.hospitals[0].node, D.node)), role: 'ambulance', t0: vs.length * 0.5 });
    if (trucks && D.etaT != null) vs.push({ pts: nodePts(pathNodes(d.depot.node, D.node)), role: 'truck', t0: vs.length * 0.5 });
  });
  world.setConvoy(vs);
  sound.done();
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

// ---------------------------------------------------------------- DISPATCH DEBRIEF (P032: an arrow to where each group should have gone)
const WHY = {
  late: () => '⏱ late', stayed: () => 'waited', 'no-power': () => `${supplyIcon('power', 13)}✕`, 'no-water': () => `${supplyIcon('water', 13)}✕`,
  full: () => 'no bed', cut: () => '✕ road', accepts: () => '✕ type', bed: () => 'bed', better: () => 'needed', unneeded: () => 'not needed'
};
const shortDest = (k) => (k < 0 ? 'Wait' : Wd().dest[k].split(' ')[0]);
function dPanel() {
  const P_ = $('panel'), sc = game.sc, m = td.m, best = td.view === 'best';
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
    return `<div class="dest ${D.etaP == null ? 'cut' : ''}" data-ddest="${k}"><div class="h"><span>${Wd().dest[k]}</span><span class="beds">${used}/${D.beds} beds</span></div>
      <div class="needs">${D.needs.map((n) => needIc(n, sup.has(k + ':' + n), Wd().truck[n])).join(' ')}${D.etaP != null ? `<span class="tag">⏱ ${D.etaP} min</span>` : '<span class="need">✕ cut off</span>'}</div>${inn ? `<div class="in">${inn}</div>` : ''}</div>`;
  }).join('');
  const waiting = sc.tokens.map((t, i) => (asg[i] < 0 ? pinOf(t, i) : '')).join('') + slots(-1);
  const left = m.moves.filter((_, k) => !td.fixed.has(k)).length, youNow = td.fixed.size ? evaluate(sc, asg).score : m.you;
  const mvx = left || best ? m.moves[td.k] : null, mt = mvx && sc.tokens[mvx.tok];
  const step = mvx ? `<div class="dstep"><button class="ibtn" id="dprev" type="button" aria-label="Previous" ${td.k ? '' : 'disabled'}>‹</button>
      <span class="dchip on" data-mk="${td.k}" style="--c:${TYPE_COL[mvx.type]}"><span class="dot">${glyph(mt)}</span><span class="dl">${shortDest(mvx.from)} → <b>${shortDest(mvx.to)}</b></span>${best ? '' : `<span class="why">${WHY[mvx.why] ? WHY[mvx.why]() : mvx.why}</span>`}</span>
      <span class="dn">${td.k + 1}/${m.moves.length}</span><button class="ibtn" id="dnext" type="button" aria-label="Next" ${td.k < m.moves.length - 1 ? '' : 'disabled'}>›</button></div>` : '';
  $('status').textContent = `You ${best ? m.you : youNow} → Best ${m.best}`;
  P_.innerHTML = `<div class="grab"></div>${deckVs(best ? m.you : youNow, m.best, Math.max(1, m.best), { best: 'Best', unit: 'points' })}
    ${m.moves.length ? `<div class="drow"><div class="seg" role="group" aria-label="Show">${['you', 'best'].map((v2) => `<button type="button" data-dv="${v2}" aria-pressed="${td.view === v2}">${v2 === 'you' ? 'You' : '▶ Best'}</button>`).join('')}</div><button class="lchip" type="button" data-links aria-pressed="${linksPref()}"><i aria-hidden="true"></i>Show links</button></div>${step || (!best && !left ? '<div class="dok"><i aria-hidden="true">✓</i>All moved: the best plan</div>' : '')}`
    : '<div class="dok"><i aria-hidden="true">✓</i>Best possible dispatch!</div>'}
    <div id="dyard" class="dest ${waiting ? '' : 'emp'}" data-ddest="-1"><div class="h"><span>Waiting</span></div>${waiting ? `<div class="in">${waiting}</div>` : ''}</div>
    ${dests}
    <div class="row"><button class="btn alt" id="dretry" type="button" ${m.moves.length ? '' : 'hidden'}>Try again</button><button class="btn" id="dsum" type="button">Summary →</button></div>`;
  const focusMove = (k) => {
    td.k = Math.max(0, Math.min(m.moves.length - 1, k));
    game.apply([EV.DEBRIEF, tds(), 3, td.k]);
    const top = P_.scrollTop; dPanel(); P_.scrollTop = top;
    requestAnimationFrame(() => dArrows(true));
  };
  const pv = document.getElementById('dprev'), nx = document.getElementById('dnext');
  if (pv) pv.onclick = () => focusMove(td.k - 1);
  if (nx) nx.onclick = () => focusMove(td.k + 1);
  P_.querySelectorAll('[data-dv]').forEach((b) => b.addEventListener('click', () => dView(b.getAttribute('data-dv'))));
  $('dretry').onclick = () => {
    if (!game.apply([EV.REDO, tds()])) return;
    hintMoves = td.m.moves; td = null; selTok = -1;
    world.setConvoy([]);
    renderStage(); toast('Move the pulsing ones', 'good');
  };
  $('dsum').onclick = () => finalCard();
  // learn by doing: tap the misplaced pin, its dashed slot or the hand to move it there
  P_.querySelectorAll('.pin[data-move]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); if (td.view === 'you') fixMove(+b.getAttribute('data-move')); }));
  P_.querySelectorAll('.pin.slot[data-slot]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); fixMove(+b.getAttribute('data-slot')); }));
  P_.querySelectorAll('[data-links]').forEach((b) => b.addEventListener('click', () => { const on = !linksPref(); store.set('brace.pref.links', on ? '1' : '0'); b.setAttribute('aria-pressed', String(on)); dArrows(false); }));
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
  ann(`${tokLabel(game.sc.tokens[x.tok])} moved to ${x.to < 0 ? 'wait' : Wd().dest[x.to]}. ${now} of ${td.m.best} points.`);
  if (td.fixed.size === n) toast('✓ Same as the best plan', 'good');
  if (reduced.matches) return;
  const e = P_.querySelector(`.pin[data-tok="${x.tok}"]`), a = before.get(String(x.tok));
  if (e && a) { const b = e.getBoundingClientRect(); e.style.transition = 'none'; e.style.transform = `translate(${a.left - b.left}px,${a.top - b.top}px)`; e.style.zIndex = '3';
    requestAnimationFrame(() => requestAnimationFrame(() => { e.style.transition = 'transform .6s cubic-bezier(.3,.9,.3,1)'; e.style.transform = ''; })); }
  const bar = P_.querySelector('.vs .vb:not(.best) i');
  if (bar) { const to = bar.style.width; bar.style.transition = 'none'; bar.style.width = Math.round((was / Math.max(1, td.m.best)) * 100) + '%';
    requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transition = 'width .7s ease-out'; bar.style.width = to; })); }
}
/** You / Best: pins fly to their places in the best plan (the replay of the ideal). */
function dView(v2) {
  if (!td || td.view === v2) return;
  const P_ = $('panel'), before = new Map([...P_.querySelectorAll('.pin[data-tok]')].map((e) => [e.getAttribute('data-tok'), e.getBoundingClientRect()]));
  td.view = v2;
  if (v2 === 'best') game.apply([EV.DEBRIEF, tds(), 4, 0]);
  dPanel(); sound.tap();
  if (reduced.matches) return;
  for (const e of P_.querySelectorAll('.pin[data-tok]')) {
    const a = before.get(e.getAttribute('data-tok')), b = e.getBoundingClientRect();
    if (!a || (Math.abs(a.left - b.left) < 1 && Math.abs(a.top - b.top) < 1)) continue;
    e.style.transition = 'none'; e.style.transform = `translate(${a.left - b.left}px,${a.top - b.top}px)`; e.style.zIndex = '3';
    requestAnimationFrame(() => requestAnimationFrame(() => { e.style.transition = 'transform .7s cubic-bezier(.3,.9,.3,1)'; e.style.transform = ''; }));
  }
}
/** One arrow per misplaced token, from where it went to where it should have gone; the hand at the focused one. */
function dArrows(scroll) {
  const P_ = $('panel');
  if (!td || game.stage !== 'done') return;
  P_.querySelectorAll('.darrows, #dpoint').forEach((e) => e.remove());
  if (td.view !== 'you' || !td.m.moves.length) return;
  const pr = P_.getBoundingClientRect(), W2 = P_.scrollWidth, H2 = P_.scrollHeight;
  const at = (e) => { const r = e.getBoundingClientRect(); return [r.left - pr.left + r.width / 2 + P_.scrollLeft, r.top - pr.top + r.height / 2 + P_.scrollTop]; };
  const svgNS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', 'darrows'); svg.setAttribute('width', String(W2)); svg.setAttribute('height', String(H2)); svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<defs><marker id="dah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${skin.ui['--bad']}"/></marker></defs>`;
  let focus = null;
  const all = linksPref();
  td.m.moves.forEach((x, k) => {
    const a = P_.querySelector(`.pin[data-move="${k}"]`), b = P_.querySelector(`.pin.slot[data-slot="${k}"]`);
    if (!a || !b || (!all && k !== td.k)) return;
    const [x0, y0] = at(a), [x1, y1] = at(b), bend = Math.min(W2 - Math.max(x0, x1) - 8, 70 + 10 * k);
    const pth = document.createElementNS(svgNS, 'path');
    pth.setAttribute('d', `M${x0 + 18} ${y0}C${Math.max(x0, x1) + bend} ${y0} ${Math.max(x0, x1) + bend} ${y1} ${x1 + 20} ${y1}`);
    pth.setAttribute('class', 'darrow' + (k === td.k ? ' on' : '')); pth.setAttribute('marker-end', 'url(#dah)'); pth.setAttribute('data-move', String(k));
    if (k === td.k) focus = [x1, y1, b];
    svg.appendChild(pth);
  });
  const onP = svg.querySelector('.darrow.on'); if (onP) svg.appendChild(onP);
  P_.appendChild(svg);
  if (focus) {
    const x = td.m.moves[td.k], wrap = document.createElement('div');
    wrap.innerHTML = deckHand(x.to < 0 ? 'Tap: wait here' : 'Tap: move here', { id: 'dpoint', ok: true });
    const h = /** @type {HTMLElement} */ (wrap.firstElementChild);
    h.classList.add('act');
    h.addEventListener('click', () => fixMove(td.k));
    requestAnimationFrame(() => {     // keep the label inside the panel
      const lb = h.querySelector('b'); if (!lb) return;
      const r = lb.getBoundingClientRect(), pr2 = P_.getBoundingClientRect(), dx = Math.max(0, pr2.left + 6 - r.left) - Math.max(0, r.right - (pr2.right - 6));
      if (dx) lb.style.transform = `translateX(calc(-50% + ${dx}px))`;
    });
    h.style.transform = `translate(${focus[0]}px,${focus[1]}px)`;
    P_.appendChild(h);
    if (scroll) focus[2].scrollIntoView({ block: 'center', behavior: reduced.matches ? 'auto' : 'smooth' });
  }
}
function shareLink() {
  const base = /^https?:/.test(location.href) ? location.origin + location.pathname : 'https://brace.game/';
  return `${base}?seed=${game.seed}${dailyN ? '&daily=1' : ''}`;
}
function finalCard() {
  const s = game.spotStats(), e = game.evac, t = game.triage;
  const bytes = game.bytes();
  world.render();
  let img = '';
  try { img = shareCard(cv, game, Wd(), dailyN).toDataURL('image/png'); } catch { img = ''; }
  showResult(`<div class="kicker">${dailyN ? `Daily #${dailyN}` : game.d.name} · district #${game.seed.toString(16)}</div><h2>Your ${Wd().hazard[hazard]} plan</h2>
    ${img ? `<img class="card-img" src="${img}" alt="Share card with your results">` : ''}
    <table class="w"><tr><td>Features spotted</td><td>${s.found}/${s.total}</td></tr><tr><td>Label accuracy</td><td>${s.precision}%</td></tr>
    <tr><td>${Wd().braced} ${Wd().building}s</td><td>${game.braced.size}</td></tr><tr><td>${cap(Wd().building)}s failed</td><td>${game.outcome.collapsed.size}</td></tr>
    <tr><td>Evacuated in 10 min</td><td>${e.pct}%</td></tr><tr><td>Triage points</td><td>${t.score}/${game.best.score}</td></tr></table>
    <p>Your ${game.labels.length} labels (${bytes.length} bytes of events) are stored on this device only. They are synthetic demo labels for a generated district.</p>
    <div class="row"><button class="btn alt" id="fshare" type="button">Copy result</button><button class="btn alt" id="flink" type="button">Copy link</button></div>
    <div class="row" style="margin-top:8px"><button class="btn alt" id="fexport" type="button">Copy labels JSON</button><button class="btn alt" id="fsame" type="button">Replay</button></div>`,
  'Play a new district', () => newGame(rndSeed()));
  $('fshare').onclick = () => copyText(shareText(game, dailyN, shareLink()), 'Result copied');
  $('flink').onclick = () => copyText(shareLink(), 'Link copied');
  $('fexport').onclick = () => { $('result').hidden = true; exportLabels(); };
  $('fsame').onclick = () => { $('result').hidden = true; newGame(game.seed, !!dailyN); };
}
async function copyText(txt, ok) {
  try { await navigator.clipboard.writeText(txt); toast(ok, 'good'); }
  catch { $('exporttext').value = txt; $('exportsheet').hidden = false; toast('Select all and copy'); }
}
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
  $('exporttext').value = JSON.stringify(game ? cocoExport(game) : JSON.parse(store.get('brace.labels') || '{}'), null, 1);
  $('exportsheet').hidden = false;
}
$('copy').onclick = () => copyText($('exporttext').value, 'Copied');
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => { b.closest('.sheet').hidden = true; if (b.closest('#settings')) setPaused(false); }));
function segs() {
  const s = $('skinseg'), h = $('hazseg');
  s.innerHTML = SKINS.map((k) => `<button type="button" data-skin="${k.id}" aria-pressed="${k === skin}">${k.name}</button>`).join('');
  h.innerHTML = [['quake', 'Earthquake'], ['flood', 'Flood']].map(([id, n]) => `<button type="button" data-haz="${id}" aria-pressed="${id === hazard}">${n}</button>`).join('');
  s.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => setSkin(b.getAttribute('data-skin'))));
  h.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { hazard = b.getAttribute('data-haz') === 'flood' ? 'flood' : 'quake'; store.set('brace.hazard', hazard); segs(); toast('Applies to the next district'); }));
  $('skillinfo').innerHTML = `${pips(skill.level)} Level ${skill.level} of 5 · ${INTRO_ORDER.filter((k) => skill.intro & (1 << k)).length} of 5 risk types learned`;
  $('buildv').textContent = BUILD;
  $('skipblock').hidden = !game || game.stage !== 'spot';
  $('labelinfo').textContent = game ? `${game.labels.length} labels in this district, on this device only.` : 'No labels yet.';
  $('sndseg').innerHTML = [['off', 'Off'], ['on', 'On']].map(([id, n]) => `<button type="button" data-snd="${id}" aria-pressed="${(id === 'on') === sound.on}">${n}</button>`).join('');
  $('sndseg').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => setSound(b.getAttribute('data-snd') === 'on')));
}
function setSound(v) {
  sound.set(v); store.set('brace.sound', v ? '1' : '0');
  $('sbtn').setAttribute('aria-pressed', String(v)); $('sbtn').setAttribute('aria-label', v ? 'Sound on' : 'Sound off');
  $('sbtn').classList.toggle('on', v);
  segs();
  if (v) sound.tap();
}
$('sbtn').onclick = () => setSound(!sound.on);
$('mbtn').onclick = () => { segs(); $('settings').hidden = false; setPaused(true, true); };
$('export').onclick = () => { $('settings').hidden = true; exportLabels(); };
/** The export sheet's heading and line (it serves labels, results and the game log). */
let exportDefault = null;
function exportHead(h, p) {
  const sh = $('exportsheet'), H2 = sh.querySelector('h2'), P0 = sh.querySelector('p');
  if (!exportDefault) exportDefault = [H2.textContent, P0.textContent];
  H2.textContent = h ?? exportDefault[0]; P0.textContent = p ?? exportDefault[1];
}
/** "Copy my last game" (P033): the log, the skill and what each round taught, as JSON on the clipboard (textarea fallback: the artifact sandbox blocks downloads). */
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
$('dailybtn').onclick = () => { $('intro').hidden = true; running = true; lastNow = 0; newGame(daily().seed, true); };   // newGame starts the first round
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
addEventListener('keydown', (e) => { if ((e.key === 'p' || e.key === 'P') && running) { e.preventDefault(); setPaused(!paused); } });
let pinned = Number.parseInt(Q.get('seed') || '', 10);
function rndSeed() {
  if (Number.isFinite(pinned) && pinned >= 0) { const s = pinned >>> 0; pinned = NaN; return s; }
  return (Math.random() * 0xffffffff) >>> 0;           // seed choice only; the sim never calls it
}

// ---------------------------------------------------------------- camera controls
const clampCam = (c) => {
  c.pitch = Math.max(LIMITS.P0 + 0.25, Math.min(LIMITS.P1 - 0.05, c.pitch));
  c.dist = Math.max(LIMITS.D0 + 10, Math.min(LIMITS.D1 - 50, c.dist));
  c.tx = Math.max(LIMITS.X0 + 5, Math.min(LIMITS.X0 + LIMITS.XS - 5, c.tx));
  c.ty = Math.max(LIMITS.X0 + 5, Math.min(LIMITS.X0 + LIMITS.XS - 5, c.ty));
  return c;
};
const nudge = (f) => { const g = { ...(goal || cam) }; f(g); goal = clampCam(g); if (reduced.matches) { cam = goal; goal = null; } dirty(); };
$('rotl').onclick = () => nudge((g) => { g.yaw -= Math.PI / 4; });
$('rotr').onclick = () => nudge((g) => { g.yaw += Math.PI / 4; });
$('zin').onclick = () => nudge((g) => { g.dist /= 1.35; });
$('zout').onclick = () => nudge((g) => { g.dist *= 1.35; });

// ---------------------------------------------------------------- pointer input
const ptrs = new Map();
let gesture = null;
const tgt = $('ov');
tgt.addEventListener('pointerdown', (e) => {
  if (!game || paused) return;
  if (document.getElementById('rlegend') && ptrs.size === 0) closeLegend();
  try { tgt.setPointerCapture(e.pointerId); } catch {}
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
  if (ptrs.size === 2) gesture = { kind: 'two', ...twoState(), cam: { ...cam } };
  else if (ptrs.size === 1) gesture = { kind: 'one', moved: false, cam: { ...cam } };
  goal = null;
});
function twoState() {
  const [a, b] = [...ptrs.values()];
  return { d: Math.hypot(a.x - b.x, a.y - b.y), ang: Math.atan2(b.y - a.y, b.x - a.x) };
}
tgt.addEventListener('pointermove', (e) => {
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
    const mpp = gesture.cam.dist / (1.15 * area().h);
    const c = gesture.cam, cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
    const k = 1 / Math.max(0.35, Math.sin(c.pitch));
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
tgt.addEventListener('pointerup', up);
tgt.addEventListener('pointercancel', (e) => { ptrs.delete(e.pointerId); gesture = null; });
tgt.addEventListener('wheel', (e) => { e.preventDefault(); if (game && (game.stage === 'spot' || game.stage === 'score' || rv || rd)) nudge((g) => { g.dist *= e.deltaY > 0 ? 1.12 : 1 / 1.12; }); }, { passive: false });

/** Building under a canvas point: ray against the true building boxes (nearest hit). */
function pickBuilding(px, py) {
  const A = area(), B = basis(cam);
  const u = (px - A.x) / A.w - 0.5, v = 0.5 - (py - A.y) / A.h;
  const k = 1 / 1.15;
  const dx = B.fx + (B.rx * u * A.aspect + B.ux * v) * k, dy = B.fy + (B.ry * u * A.aspect + B.uy * v) * k, dz = B.fz + B.uz * v * k;
  let best = -1, bt = Infinity;
  for (const b of game.d.buildings) {
    if (game.outcome && game.outcome.collapsed.has(b.id)) continue;
    let t0 = 0, t1 = Infinity;
    for (const [o, dd, lo, hi] of [[B.ex, dx, b.x0, b.x1], [B.ey, dy, b.y0, b.y1], [B.ez, dz, 0, b.h]]) {
      if (Math.abs(dd) < 1e-9) { if (o < lo || o > hi) { t0 = Infinity; break; } continue; }
      let a = (lo - o) / dd, c = (hi - o) / dd; if (a > c) [a, c] = [c, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, c);
    }
    if (t0 <= t1 && t0 < bt) { bt = t0; best = b.id; }
  }
  return best;
}
function tapAt(x, y) {
  if (paused || !game || hazardAt >= 0) return;
  const r = ov.getBoundingClientRect();
  const px = x - r.left, py = y - r.top;
  if (rd) { if (rd.drawing >= 0) rdTap(px, py); return; }
  if (game.stage === 'spot') spotTap(px, py);
  else if (game.stage === 'score' && game.changed) {
    const b = pickBuilding(px, py);
    sel = b; scorePanel(); tints(); dirty(); if (b >= 0) sound.tap();
    if (b >= 0) ann(`${Wd().building} ${b} selected, score ${game.scores()[b].score}`);
  } else if (game.stage === 'route' && rv) {
    closeLegend();
    // on the overview a first tap links the building to its cell (P033); a second opens its card, if it has one
    if (rv.card.kind === 'overview') {
      const b = pickBuilding(px, py);
      let nb = -1, nd = 30;
      for (const bid of [...rv.m.failed, ...rv.m.held]) { const p = revealAt(bid); if (p) { const dd = Math.hypot(p[0] - px, p[1] - py); if (dd < nd) { nd = dd; nb = bid; } } }
      const pick = nb >= 0 ? nb : b;
      if (pick >= 0 && pick !== deck.sel && game.d.buildings[pick].use !== 'hospital') { deck.select(pick); sound.tap(); ann(`${Wd().building} ${pick}: risk ${rv.m.risk[pick]}`); return; }
    }
    // tap near a building's pin or body: open its card
    let best = -1, bd = 34;
    for (const bid of [...rv.m.failed, ...rv.m.held]) {
      const b = game.d.buildings[bid];
      for (const z of [b.h + 12, b.h / 2, 1]) { const [x, y, dz] = P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, z); const dd = Math.hypot(x - px, y - py); if (dz > 0 && dd < bd) { bd = dd; best = bid; } }
    }
    const i = rv.m.cards.findIndex((cd) => (cd.kind === 'failed' ? cd.bid === best : (cd.list || []).some((x) => x.bid === best)));
    if (best >= 0 && i >= 0) deck.go(i, true);
  } else if (game.stage === 'route' && !flow) routeTap(px, py);
}

// ---------------------------------------------------------------- frame loop
let needDraw = true;
function dirty() { needDraw = true; if (!raf) raf = requestAnimationFrame(frame); }
let fpsT = 0, fpsN = 0, fps = 0;
function frame(now) {
  raf = 0;
  const dt = Math.min(0.1, (now - (lastNow || now)) / 1000); lastNow = now;
  fpsN++; fpsT += dt; if (fpsT >= 1) { fps = fpsN / fpsT; fpsN = 0; fpsT = 0; }
  if (game && running && !paused) {
    if (game.stage === 'spot' && game.inRound && rs) {
      const before = Math.floor(clockMs / 1000), cfg = game.round.cfg;
      clockMs += dt * 1000;
      if (Math.floor(clockMs / 1000) !== before) spotHud();
      if (!rs.hold && rs.mode < 2 && clockMs >= rs.end) timeUp(1);
      else if (!rs.hold && rs.mode < 3 && !flash && rs.auto < cfg.hints && clockMs - rs.last >= cfg.idle * 1000) autoHint(1);
    } else clockMs += dt * 1000;
    if (flow) flowTick(dt);
    if (rd && rd.replay) rdReplayTick(dt);
  }
  if (goal) {
    const k = 1 - Math.pow(0.002, dt);
    const dyaw = goal.yaw - cam.yaw;
    cam = { tx: cam.tx + (goal.tx - cam.tx) * k, ty: cam.ty + (goal.ty - cam.ty) * k, yaw: cam.yaw + dyaw * k,
      pitch: cam.pitch + (goal.pitch - cam.pitch) * k, dist: cam.dist + (goal.dist - cam.dist) * k };
    if (Math.abs(goal.dist - cam.dist) < 0.5 && Math.abs(dyaw) < 0.002 && Math.abs(goal.tx - cam.tx) < 0.2 && Math.abs(goal.pitch - cam.pitch) < 0.002) { cam = goal; goal = null; }
  }
  pulses = pulses.filter((p) => now - p.at < 900);
  if (game) {
    world.quiet = reduced.matches;
    world.frame(paused ? 0 : dt);
    world.setCam(cam, area(), W, H, world.shake * 0.9);
    world.render();
    overlay(now);
    placeFlash(now);
    placePoint();
    placeShow();
  }
  needDraw = false;
  // keep animating: ambient life is part of the look (the loop pauses with the tab)
  if (!document.hidden) raf = requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- 2D overlay (crisp UI marks over the 3D view)
function label(txt, x, y, col = '#1d232b', size = 12.5, weight = 700) {
  const c = octx;
  c.font = `${weight} ${size}px ${skin.font}`;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.lineWidth = 4; c.strokeStyle = 'rgba(255,255,255,.94)'; c.lineJoin = 'round'; c.strokeText(txt, x, y);
  c.fillStyle = col; c.fillText(txt, x, y);
}
function pin(x, y, col, ch, r = 11) {
  const c = octx;
  c.fillStyle = 'rgba(0,0,0,.18)'; c.beginPath(); c.arc(x, y + 2, r + 1, 0, 7); c.fill();
  c.fillStyle = col; c.strokeStyle = '#fff'; c.lineWidth = 2.5;
  c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.stroke();
  c.fillStyle = '#fff'; c.font = `800 12px ${skin.font}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(ch, x, y + 0.5);
}
function overlay(now) {
  const c = octx, d = game.d, st = game.stage;
  c.clearRect(0, 0, W, H);
  markers = [];
  if (hazardAt >= 0) { placeCalls(); return; }
  if (st === 'route' && rv) { revealOverlay(now); placeCalls(); return; }
  if (rd) { rdOverlay(now); return; }
  placeCalls();
  if (st === 'spot' || st === 'score') {
    for (const f of d.features) {
      if (f.change && !game.changed) continue;
      const [x, y, z] = P(f.x, f.y, f.z);
      if (z <= 0) continue;
      const col = CLS_COLOR[f.cls];
      if (game.found.has(f.id)) {
        c.strokeStyle = '#fff'; c.lineWidth = 5; c.beginPath(); c.arc(x, y, 12, 0, 7); c.stroke();
        c.strokeStyle = col; c.lineWidth = 3; c.beginPath(); c.arc(x, y, 12, 0, 7); c.stroke();
        c.fillStyle = col; c.beginPath(); c.arc(x + 9, y - 9, 5, 0, 7); c.fill();
      } else if (st === 'score' || (game.round && game.round.targets.includes(f.id) &&
          (!game.inRound || game.round.hints.some((h) => h.fid === f.id && h.why > 0)))) {
        // missed round targets, and auto-hinted ones until found
        c.setLineDash([4, 3]); c.strokeStyle = col; c.lineWidth = 2;
        c.beginPath(); c.arc(x, y, 11, 0, 7); c.stroke(); c.setLineDash([]);
      } else if (skin.world.glow && (!game.round || game.round.cfg.cats & (1 << f.cls))) {
        const k = reduced.matches ? 0.5 : 0.5 + 0.5 * Math.sin(now / 380 + f.id);
        const r = 10 + 6 * k;
        const g = c.createRadialGradient(x, y, 1, x, y, r);
        g.addColorStop(0, 'rgba(255,248,200,.9)'); g.addColorStop(0.45, 'rgba(255,214,102,.45)'); g.addColorStop(1, 'rgba(255,214,102,0)');
        c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
      }
    }
    for (const p of pulses) {
      const k = (now - p.at) / 900;
      c.globalAlpha = 1 - k;
      if (p.r === 'hit') { c.strokeStyle = skin.ui['--good']; c.lineWidth = 3; c.beginPath(); c.arc(p.px, p.py, 12 + 26 * k, 0, 7); c.stroke(); }
      else if (p.r !== 'repeat') {
        c.strokeStyle = skin.ui['--bad']; c.lineWidth = 3; const s = 8;
        c.beginPath(); c.moveTo(p.px - s, p.py - s); c.lineTo(p.px + s, p.py + s); c.moveTo(p.px + s, p.py - s); c.lineTo(p.px - s, p.py + s); c.stroke();
      }
      c.globalAlpha = 1;
    }
  }
  if (st === 'score' && game.changed) {
    const sc = game.scores();
    for (const b of d.buildings) {
      const flag = sc[b.id].score >= FLAG_AT, br = game.braced.has(b.id);
      if (!flag && !br) continue;
      const [x, y, z] = P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.h + 8);
      if (z <= 0) continue;
      if (br) pin(x, y, skin.world.braced, '⛨'); else pin(x, y, skin.ui['--bad'], '!');
    }
  }
  if (st === 'route' || st === 'triage' || st === 'done') {
    const tri = st !== 'route' && !flow;
    // closed streets
    if (!tri && game.outcome) for (const eid of game.outcome.blocked) {
      const e = d.edges[eid], a = d.nodes[e.a], b = d.nodes[e.b];
      const [x, y, z] = P((a.x + b.x) / 2, (a.y + b.y) / 2, 3);
      if (z > 0) drawBarrier(c, x, y, 0.95, skin.ui['--bad']);
    }
    for (const s of d.spaces) {
      if (tri) continue;
      const [x, y] = P((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, 0);
      const fill = flow ? flow.fill[s.id] : 0;
      label(Wd().space[s.kind], x, y - 8, skin.ui['--good'], 13);
      label(`${flow ? fill + ' / ' : 'room for '}${s.cap}`, x, y + 9, skin.ui['--good'], 11.5, 650);
    }
    if (st === 'route' && !flow && !game.routes[draftHood]) {
      const end = draft[draft.length - 1];
      for (const n of d.nodes) {
        const [x, y] = P(n.x, n.y, 0);
        const next = stepEdge(d, game.outcome.blocked, end, n.id) >= 0 && !draft.includes(n.id);
        if (next) {
          const k = reduced.matches ? 0 : 0.5 + 0.5 * Math.sin(now / 260);
          c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.arc(x, y, 14 + 4 * k, 0, 7); c.fill();
        }
        c.fillStyle = next ? skin.ui['--accent'] : 'rgba(255,255,255,.92)';
        c.strokeStyle = next ? '#fff' : 'rgba(29,35,43,.55)'; c.lineWidth = 2;
        c.beginPath(); c.arc(x, y, next ? 10 : 5, 0, 7); c.fill(); c.stroke();
      }
    }
    for (const h of tri ? [] : d.hoods) {
      const n = d.nodes[h.node], [x, y] = P(n.x, n.y, 0);
      c.fillStyle = HOOD_COL[h.id]; c.strokeStyle = '#fff'; c.lineWidth = 3;
      c.beginPath(); c.arc(x, y, 14, 0, 7); c.fill(); c.stroke();
      c.fillStyle = '#fff'; c.font = `800 13px ${skin.font}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(game.routes[h.id] ? '✓' : String(h.id + 1), x, y + 0.5);
      label(flow ? `${flow.evac[h.id]}/${h.pop}` : Wd().hoods[h.id], x, y + 26, HOOD_COL[h.id], 12.5);
    }
    // evacuees as crisp dots too: the 3D figures are 1.7 m tall, too small to read from the overview
    if (flow) for (const p of flow.packs) {
      const [wx, wy] = flow.pos(p), [x, y, z] = P(wx, wy, 1);
      if (z <= 0) continue;
      c.fillStyle = HOOD_COL[flow.routes[p.r].hood]; c.strokeStyle = '#fff'; c.lineWidth = 1.5;
      c.beginPath(); c.arc(x, y, 4, 0, 7); c.fill(); c.stroke();
    }
    if (tri) {
      const marks = [[d.hospitals[0].node, Wd().origin, '+'], [d.hospitals[1].node, Wd().dest[0], '1'], [d.hospitals[2].node, Wd().dest[1], '2'], [d.depot.node, 'Depot', '▣']];
      const cx = (d.extent.x0 + d.extent.x1) / 2, cy = (d.extent.y0 + d.extent.y1) / 2;
      for (const [nid, txt, ch] of marks) {
        const n = d.nodes[nid], [x, y] = P(n.x, n.y, 0);
        pin(x, y, skin.ui['--accent'], ch);
        const [lx, ly] = P(n.x + Math.sign(cx - n.x) * 30 * (n.x !== cx ? 1 : 0), n.y + Math.sign(cy - n.y) * 14, 0);
        label(txt, lx, ly, '#1d232b', 12);
      }
    }
  }
}

// ---------------------------------------------------------------- boot
document.title = TITLE;
$('title').textContent = TITLE;
const d0 = daily();
$('dailybtn').textContent = `Play daily #${d0.n}`;
if (store.get('brace.sound') === '1') setSound(true);
deckStyles();
applySkin();
resize();
(async () => {
  try {
    await newGame(rndSeed());
    $('loading').hidden = true;
    $('begin').disabled = false; $('dailybtn').disabled = false;
    dirty();
  } catch (e) { console.error(e); $('loading').textContent = 'Could not load the 3D world on this device.'; }
})();

// test hooks: read-only views of state; tests drive the game through taps
window.__brace = {
  game: () => game, cam: () => ({ ...cam }), paused: () => paused, skin: () => skin.id,
  featureXY: (fid) => { const f = game.d.features[fid]; const [x, y] = P(f.x, f.y, f.z); const r = ov.getBoundingClientRect(); return [x + r.left, y + r.top]; },
  nodeXY: (id) => { const n = game.d.nodes[id]; const [x, y] = P(n.x, n.y, 0); const r = ov.getBoundingClientRect(); return [x + r.left, y + r.top]; },
  buildingXY: (bid) => { const b = game.d.buildings[bid]; const [x, y] = P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.h); const r = ov.getBoundingClientRect(); return [x + r.left, y + r.top]; },
  solve: () => solve(game.sc),
  markers: () => markers.map((m) => ({ ...m })),
  build: BUILD,
  /** screenshot helper: put the camera on a building at once */
  focus: (bid) => { focusBuilding(bid); if (goal) { cam = goal; goal = null; } },
  reveal: () => (rv ? { failed: rv.m.failed.slice(), held: rv.m.held.slice(), blocked: rv.m.blocked.slice(), cards: rv.m.cards.length,
    i: deck.i, bid: rv.card.bid, mode: rv.mode, shown: true, deckTop: $('reveal')?.getBoundingClientRect().top ?? 0 } : null),
  settled: () => !goal,
  skill: () => ({ ...skill }), flash: () => (flash ? { ...flash } : null), flashes: () => flashes, clock: () => clockMs,
  /** v0.4.0 debriefs and Spot options (P032), same shapes as the MVP's hooks */
  routeDebrief: () => (rd ? { you: rd.m.you, ideal: rd.m.ideal, card: rd.card, i: rdeck.i, cards: rdeck.cards.length, drawing: rd.drawing,
    hoods: rd.m.hoods.map((x) => ({ hood: x.hood, cue: x.cue, at: x.at, you: x.you, ideal: x.ideal, tries: x.tries, tryIdeal: x.tryIdeal, mine: x.mine && x.mine.nodes, best: x.best && x.best.nodes })) } : null),
  dispatchDebrief: () => (td ? { you: td.m.you, best: td.m.best, moves: td.m.moves.map((x) => ({ ...x })), view: td.view, k: td.k, fixed: [...td.fixed] } : null),
  spot: () => (rs ? { hold: rs.hold, mode: rs.mode, showing: rs.showing, end: rs.end } : null),
  /** test/screenshot hook: run the round's clock out now (the timer path itself is unchanged) */
  expire: () => { if (rs && !rs.hold && rs.mode < 2) rs.end = clockMs; dirty(); },
  name: NAME
};
window.__braceHD = {
  ready: () => !!(game && man && $('loading').hidden),
  manifest: () => man,
  postManifest: () => (game && game.outcome ? postManifest() : null),
  scene: () => world.sceneManifest(),
  fps: () => fps, dpr: () => world.dpr, world: () => world,
  /** Pose the camera for screenshots: {tx,ty,yaw,pitch,dist} or 'overview'. */
  pose: (p) => { goal = null; cam = p === 'overview' ? fitCam(game.d, area().aspect, 1.0, 0.5, 0.02, 14) : { ...cam, ...p }; dirty(); },
  skin: (id) => setSkin(id),
  look: (st) => world.setLook(st, true),
  settle: () => { world.frame(0.016); world.setCam(cam, area(), W, H, 0); world.render(); overlay(performance.now()); },
  kitMeta,
  /** Screenshots: keep the current hint flash on screen (headless frames are slower than a screenshot). */
  holdFlash: () => { if (flash) flash.until = Infinity; },
  /** Play forward to a stage through the same event paths the UI uses (screenshots, demos). */
  autoplay: async (until) => {
    autoplaying = true;
    const closeSheets = () => { const n = resultNext; $('result').hidden = true; resultNext = null; if (n) n(); };
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    $('intro').hidden = true; running = true;
    if (game.stage === 'spot' && until !== 'spot') {
      // play up to three rounds by tapping each target, as a player would
      for (let r = 0; r < 3 && game.stage === 'spot'; r++) {
        if (!game.inRound) startRound();
        if (!game.inRound) break;
        if (goal) { cam = goal; goal = null; }
        for (const fid of game.round.targets) {
          if (game.found.has(fid)) continue;
          const f = game.d.features[fid], [x, y, z] = P(f.x, f.y, f.z);
          if (z <= 0) continue;
          tool = f.cls; spotTap(x, y);
        }
        if (game.inRound) endRound(2);
        $('result').hidden = true; resultNext = null;
      }
      buildTools();
      if (game.stage === 'spot') endSpot();
      closeSheets();
    }
    if (game.stage === 'score' && until !== 'score-change') {
      if (!game.changed) { $('ack').click(); await wait(300); }
      const sc = game.scores();
      const top = game.d.buildings.filter((b) => b.use !== 'hospital').sort((a, b) => sc[b.id].score - sc[a.id].score).slice(0, 3);
      for (const b of top) game.apply([EV.BRACE, tds(), b.id]);
      sel = top[0].id; scorePanel(); tints();
      if (until === 'score') { goal = null; frameTop(true); return; }
      quake(); await wait(reduced.matches ? 200 : 4500); closeSheets();
      if (until === 'reveal') return;
      if (rv) endReveal();
    }
    if (game.stage === 'route' && until !== 'route-empty') {
      const d = game.d, bl = game.outcome.blocked;
      const adj = d.nodes.map(() => []); for (const e of d.edges) if (!bl.has(e.id)) { adj[e.a].push(e.b); adj[e.b].push(e.a); }
      d.hoods.forEach((h) => {
        const prev = { [h.node]: -1 }, q = [h.node];
        while (q.length) { const u = q.shift();
          const sp = d.spaces.findIndex((s) => s.entry.includes(u));
          if (sp >= 0) { const p = []; for (let x = u; x !== -1; x = prev[x]) p.unshift(x); game.apply([EV.ROUTE, tds(), h.id, sp, p.length, ...p]); return; }
          for (const v of adj[u]) if (!(v in prev)) { prev[v] = u; q.push(v); } }
      });
      routePanel(); refreshRibbons();
      if (until === 'route') return;
      runEvac();
      if (until === 'evac') { for (let k = 0; k < 150 && !flow.done; k++) flow.step(); flowTick(0); return; }
      while (!flow.done) flow.step();
      flowTick(0); closeSheets();
      if (until === 'route-debrief') return;
      if (rd) endRouteDebrief();
    }
    if (game.stage === 'triage') {
      const plan = solve(game.sc).assign;
      plan.forEach((a, i) => { if (a >= 0) game.apply([EV.ASSIGN, tds(), i, a + 1]); });
      triagePanel();
      if (until === 'triage') return;
      dispatch();
      if (until === 'dispatch-debrief') return;
      await wait(2600); finalCard();
    }
  }
};

if ('serviceWorker' in navigator && import.meta.env.MODE !== 'single' && import.meta.env.PROD && /^https?:/.test(location.protocol)) {
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
