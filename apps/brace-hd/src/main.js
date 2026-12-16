// Brace HD: bootstrap, input, UI and the 2D overlay. The game is the MVP's
// pure sim (apps/brace/src), imported unchanged: same seed + same events =
// same score in either version (ADR-010, ADR-011). This file only turns
// touches into the same quantised events and shows the result in 3D.
import { Game, BRACES } from '../../brace/src/game.js';
import { fitCam, heatColor } from '../../brace/src/view.js';
import { quantCam, quantTap, basis, project, NEAR, LIMITS } from '../../brace/src/cam.js';
import { EV, cocoExport, toB64 } from '../../brace/src/tele.js';
import { SKINS, skinById, CLS_COLOR, icon } from '../../brace/src/skins.js';
import { WEIGHTS, base, aggregate, screening, FLAG_AT } from '../../brace/src/risk.js';
import { Flow, stepEdge } from '../../brace/src/evac.js';
import { DEADLINE, POINTS, solve } from '../../brace/src/triage.js';
import { adjacency } from '../../brace/src/district.js';
import { NAME, TITLE } from '../../brace/src/config.js';
import { revealModel } from '../../brace/src/reveal.js';
import { nextRoundConfig, updateSkill, planRound, frameCam, roundBytes, roundSeed, tutorialSeed,
  loadSkill, saveSkill, newSkill, listOf, INTRO_ORDER } from '../../brace/src/adapt.js';
import { Deck, riskBar, weightsDiagram, featChip, deckStyles } from '../../brace/src/deck.js';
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
  rs = { at: clockMs, last: clockMs, wrong: 0, auto: 0 };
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
  game.apply([EV.END_ROUND, tds(), why]);
  roundOver();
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
  const stars = done && !rep.autoHints && !rep.wrong.length ? 3 : done ? 2 : found ? 1 : 0;
  if (done) sound.done();
  const lvl = L > before.level ? `<div class="lvlup">Level up! ${pips(L)} <b>Level ${L}</b></div>` : `<div class="lvl">${pips(L)} Level ${L} of 5</div>`;
  const next = newNext.length ? `<p>Next round adds <b>${newNext.map((k) => Wd().feature[k].toLowerCase()).join(' and ')}</b>.</p>`
    : !canNext ? '<p>Nothing left here at your level. Time to score the block.</p>'
    : found < n ? '<p>Missed ones show as dashed rings. Next round gives more help.</p>' : '';
  const toBlock = canNext && (game.rounds.length >= 3 || skill.intro === 31) ? '<button class="btn alt wide" id="toblock" type="button">Continue to the block</button>' : '';
  showResult(`${done ? '<div class="burst" aria-hidden="true">✓</div>' : ''}<div class="kicker">Round ${rep.i + 1} ${done ? 'complete' : rep.why === 'timeout' ? '· time is up' : 'over'}</div>
    <h2>${done ? (rep.i === 0 ? 'You spotted them all!' : `All ${n} found`) : `${found} of ${n} found`}</h2>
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
  if (!game.inRound || !rs) { $('clock').textContent = ''; return; }
  const left = Math.max(0, R.cfg.timer - Math.floor((clockMs - rs.at) / 1000));
  $('clock').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  $('clock').className = left <= 10 ? 'low' : '';
}
function spotTap(px, py) {
  if (!game.inRound) return;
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
  } else if (r.result === 'repeat') { toast('Already labelled'); sound.tap(); }
  else {
    sound.miss();
    if (r.result === 'wrong') toast(`Something is there, but not a ${nm.toLowerCase()}`, 'bad');
    else toast(r.bid >= 0 ? `No ${nm.toLowerCase()} on that ${Wd().building}` : 'Nothing there', 'bad');
    if (++rs.wrong >= game.round.cfg.wrong) autoHint(2);
  }
  spotHud();
  if (r.done) { if (autoplaying || reduced.matches) roundOver(); else setTimeout(roundOver, 450); }   // let the hit burst land first
  dirty();
}
function endSpot() {
  if (game.stage !== 'spot') return;
  const open = game.inRound;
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
  rv = null; deck.close(); $('calls').innerHTML = '';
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
  for (const eid of m.blocked) {
    const e = d.edges[eid], a = d.nodes[e.a], b = d.nodes[e.b], [x, y, z] = P((a.x + b.x) / 2, (a.y + b.y) / 2, 3);
    if (z > 0) pin(x, y, skin.ui['--bad'], '✕', 10);
    if (on(x, y, z)) markers.push({ kind: 'closed', edge: eid, x, y });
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
  for (const bid of m.failed) {
    const b = d.buildings[bid], f = focus.has(bid);
    ghostBox(b, f);
    const [x, y, z] = P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.h + 12);
    if (z <= 0) continue;
    if (f) { c.strokeStyle = skin.ui['--bad']; c.lineWidth = 3; c.beginPath(); c.arc(x, y, 17, 0, 7); c.stroke(); }
    pin(x, y, skin.ui['--bad'], '✕');
    if (on(x, y, z)) markers.push({ kind: 'failed', bid, x, y });
  }
  for (const bid of m.held) {
    const b = d.buildings[bid], [x, y, z] = P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.h + 8);
    if (z <= 0) continue;
    if (focus.has(bid)) { c.strokeStyle = skin.world.braced; c.lineWidth = 3; c.beginPath(); c.arc(x, y, 17, 0, 7); c.stroke(); }
    pin(x, y, skin.world.braced, '⛨');
    if (on(x, y, z)) markers.push({ kind: 'held', bid, x, y });
  }
  void now;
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
  if (!rv || rv.mode !== 'after' || game.stage !== 'route') { if (el.childElementCount) { el.innerHTML = ''; el.dataset.k = ''; } return; }
  const cd = rv.card, feats = (cd.kind === 'failed' ? [cd.b] : cd.list || []).flatMap((b) => b.feats);
  const key = cd.bid + ':' + feats.length;
  if (el.dataset.k !== key) {
    el.dataset.k = key;
    el.innerHTML = feats.map((f) => `<span class="call ${f.spotted ? '' : 'miss'}" data-fid="${f.fid}" style="--c:${CLS_COLOR[f.cls]}">${icon(f.cls, 20)}<i class="${f.spotted ? 'ok' : 'no'}">${f.spotted ? '✓' : '?'}</i></span>`).join('');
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
  P_.innerHTML = `<div class="grab"></div><p style="margin-bottom:8px">Tap street corners one by one, from <b style="color:${HOOD_COL[draftHood]}">${Wd().hoods[draftHood]}</b>'s meeting point to a green open space. Avoid streets marked ✕; narrow streets are slow.</p>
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
    const e = game.evac;
    const stars = e.pct >= 85 ? 3 : e.pct >= 55 ? 2 : 1;
    sound.done();
    const per = game.d.hoods.map((h) => `<tr><td>${Wd().hoods[h.id]}${game.routes[h.id] ? '' : ' (no route)'}</td><td>${e.perHood[h.id]} / ${h.pop}</td></tr>`).join('');
    showResult(`<div class="kicker">${Wd().stage[2]} complete</div><h2>${e.evac} of ${e.total} reached safety in 10 minutes</h2>
      <div class="stars" aria-label="${stars} of 3 stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
      <table class="w">${per}</table>${e.turned ? `<p>${e.turned} were turned away from a full open space.</p>` : ''}
      <p>Shorter routes on wide streets, spread across both open spaces, get more people out.</p>`,
    'Next: move the patients', () => { flow = null; world.setCrowd([]); renderStage(); });
  }
}

// ---------------------------------------------------------------- TRIAGE
function tokLabel(t) { return t.kind === 'truck' ? Wd().truck[t.type] : Wd().patient[t.type]; }
function late(i) {
  const t = game.sc.tokens[i], a = game.assign[i];
  return t.kind === 'patient' && a >= 0 && game.sc.dests[a].etaP > DEADLINE[t.type];
}
const glyph = (t) => (t.kind === 'truck' ? '▣' : String(POINTS[t.type]));
function yardHtml() {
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
    const sub = t.kind === 'truck' ? 'supply' : `≤${DEADLINE[t.type]} min`;
    return `<button type="button" class="tok ${s ? 'sel' : ''}" data-tok="${id}" style="--c:${TYPE_COL[t.type]}" aria-pressed="${s}" aria-label="${tokLabel(t)}, ${n} waiting, ${sub}"><span class="dot">${glyph(t)}</span><span class="tl"><b>${tokLabel(t)}</b><small>${sub}${n > 1 ? ' · ×' + n : ''}</small></span></button>`;
  }).join('');
}
function triagePanel() {
  const sc = game.sc, P_ = $('panel'), done = game.stage === 'done';
  const sup = new Set();
  sc.tokens.forEach((t, i) => { const a = game.assign[i]; if (t.kind === 'truck' && a >= 0 && sc.dests[a].etaT != null) sup.add(a + ':' + t.type); });
  const can = selTok >= 0 ? sc.dests.map((_, k) => game.check(selTok, k).ok) : [];
  const dests = sc.dests.map((D, k) => {
    const used = sc.tokens.filter((t, i) => t.kind === 'patient' && game.assign[i] === k).length;
    const inn = sc.tokens.map((t, i) => (game.assign[i] === k
      ? `<button type="button" class="pin ${selTok === i ? 'sel' : ''} ${late(i) ? 'late' : ''}" data-tok="${i}" style="--c:${TYPE_COL[t.type]}" aria-label="${tokLabel(t)}${late(i) ? ', arrives late' : ''}. Tap to move.">${glyph(t)}</button>` : '')).join('');
    const eta = D.etaP == null ? '<b style="color:var(--bad)">Cut off by closed roads</b>'
      : `Patients ${D.etaP} min · trucks ${D.etaT == null ? 'cut off' : D.etaT + ' min'}`;
    const needs = D.needs.map((n) => `<span class="need ${sup.has(k + ':' + n) ? 'met' : ''}">${sup.has(k + ':' + n) ? '✓' : 'needs'} ${Wd().truck[n].toLowerCase()}</span>`).join(' ');
    const acc = D.kind === 'shelter' ? `${Wd().patient.general} only` : 'any group';
    return `<div class="dest ${D.etaP == null ? 'cut' : ''} ${can[k] ? 'can' : ''}" data-dest="${k}" role="button" tabindex="0" aria-label="Send to ${Wd().dest[k]}">
      <div class="h"><span>${Wd().dest[k]}</span><span class="beds">${used}/${D.beds} beds</span></div>
      <div class="m">${eta} · takes ${acc}</div><div class="needs">${needs}</div>${inn ? `<div class="in">${inn}</div>` : ''}</div>`;
  }).join('');
  const sent = game.assign.filter((a) => a >= 0).length;
  $('status').textContent = done ? 'Dispatched' : `${sent} of ${sc.tokens.length} sent`;
  const yard = yardHtml();
  P_.innerHTML = `<div class="grab"></div><p class="lead">${selTok >= 0 ? `Now tap where <b>${tokLabel(sc.tokens[selTok])}</b> should go.` : `<b>${Wd().origin}</b> lost power and water. Tap or drag each group to a place that can take it in time. ICU needs power, dialysis needs water.`}</p>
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
  const best = game.best.score, pct = best ? Math.round((r.score / best) * 100) : 100;
  const stars = pct >= 95 ? 3 : pct >= 75 ? 2 : 1;
  const lost = r.rows.filter((x) => game.sc.tokens[x.tok].kind === 'patient' && x.pts === 0);
  const why = { late: 'arrived too late', stayed: 'stayed behind', 'no-power': 'no power on arrival', 'no-water': 'no water on arrival', full: 'no bed', cut: 'cut off', accepts: 'wrong place' };
  const lostHtml = lost.length ? `<p>${lost.map((x) => `${tokLabel(game.sc.tokens[x.tok])}: ${why[x.why] || x.why}`).join(' · ')}</p>` : '<p>Every group arrived in time with what it needed.</p>';
  sound.done();
  saveLocal();
  setTimeout(() => showResult(`<div class="kicker">${Wd().stage[3]} complete</div><h2>${r.score} of a possible ${best} points</h2>
    <div class="stars" aria-label="${stars} of 3 stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>${lostHtml}`, 'See your summary', finalCard), reduced.matches ? 0 : 1600);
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
  store.set('brace.last', JSON.stringify({ summary: game.summary(), log: toB64(game.bytes()) }));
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
$('aboutbtn').onclick = () => { $('about').hidden = false; };
$('aboutbtn2').onclick = () => { $('settings').hidden = true; $('about').hidden = false; };
$('newgame').onclick = () => { $('settings').hidden = true; $('intro').hidden = true; newGame(rndSeed()); };
$('dailybtn').onclick = () => { $('intro').hidden = true; running = true; lastNow = 0; newGame(daily().seed, true); };   // newGame starts the first round
$('begin').onclick = () => { $('intro').hidden = true; running = true; lastNow = 0; startRound(); dirty(); };
$('resetskill').onclick = () => { skill = newSkill(); store.set('brace.skill', saveSkill(skill)); $('settings').hidden = true; setPaused(false); toast('Training reset. It starts again in the next district.'); };
$('skipblock').onclick = () => { $('settings').hidden = true; setPaused(false); if (game && game.stage === 'spot') endSpot(); };
$('resume').onclick = () => setPaused(false);
$('pbtn').onclick = () => setPaused(!paused);
$('finish').onclick = () => { if (!game || game.stage !== 'spot') return; if (game.inRound) endRound(2); else endSpot(); };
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
  if (!(st === 'spot' || st === 'score' || (st === 'route' && rv))) { if (Math.hypot(p.x - p.x0, p.y - p.y0) > 10) gesture.moved = true; return; }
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
tgt.addEventListener('wheel', (e) => { e.preventDefault(); if (game && (game.stage === 'spot' || game.stage === 'score' || rv)) nudge((g) => { g.dist *= e.deltaY > 0 ? 1.12 : 1 / 1.12; }); }, { passive: false });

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
  if (game.stage === 'spot') spotTap(px, py);
  else if (game.stage === 'score' && game.changed) {
    const b = pickBuilding(px, py);
    sel = b; scorePanel(); tints(); dirty(); if (b >= 0) sound.tap();
    if (b >= 0) ann(`${Wd().building} ${b} selected, score ${game.scores()[b].score}`);
  } else if (game.stage === 'route' && rv) {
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
      if (clockMs - rs.at >= cfg.timer * 1000) endRound(1);
      else if (!flash && rs.auto < cfg.hints && clockMs - rs.last >= cfg.idle * 1000) autoHint(1);
    } else clockMs += dt * 1000;
    if (flow) flowTick(dt);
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
      if (z > 0) pin(x, y, skin.ui['--bad'], '✕', 10);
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
  reveal: () => (rv ? { failed: rv.m.failed.slice(), held: rv.m.held.slice(), blocked: rv.m.blocked.slice(), cards: rv.m.cards.length,
    i: deck.i, bid: rv.card.bid, mode: rv.mode, shown: true, deckTop: $('reveal')?.getBoundingClientRect().top ?? 0 } : null),
  settled: () => !goal,
  skill: () => ({ ...skill }), flash: () => (flash ? { ...flash } : null), flashes: () => flashes, clock: () => clockMs,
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
    }
    if (game.stage === 'triage') {
      const plan = solve(game.sc).assign;
      plan.forEach((a, i) => { if (a >= 0) game.apply([EV.ASSIGN, tds(), i, a + 1]); });
      triagePanel();
      if (until === 'triage') return;
      dispatch(); await wait(2600); closeSheets();
    }
  }
};

if ('serviceWorker' in navigator && import.meta.env.MODE !== 'single' && import.meta.env.PROD && /^https?:/.test(location.protocol)) {
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
