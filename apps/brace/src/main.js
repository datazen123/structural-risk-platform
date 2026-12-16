// Bootstrap, input and UI. The game itself is game.js (pure); this file turns
// touches into quantised events, feeds them to game.apply(), and draws.
import { Game, BRACES } from './game.js';
import { View, fitCam, heatColor } from './view.js';
import { quantCam, quantTap, LIMITS } from './cam.js';
import { EV, cocoExport, toB64 } from './tele.js';
import { SKINS, skinById, CLS_COLOR, icon } from './skins.js';
import { WEIGHTS, base, aggregate, screening, FLAG_AT } from './risk.js';
import { Flow, stepEdge } from './evac.js';
import { DEADLINE, POINTS, REQUIRES, solve } from './triage.js';
import { NAME, TITLE, VERSION } from './config.js';
import { nextRoundConfig, updateSkill, planRound, frameCam, roundBytes, roundSeed, tutorialSeed,
  loadSkill, saveSkill, newSkill, listOf, INTRO_ORDER } from './adapt.js';
import { revealModel, revealBuilding, HELD_CARD } from './reveal.js';
import { Deck, riskBar, weightsDiagram, featChip, supplyIcon, deckStyles } from './deck.js';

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
  rs = { at: clockMs, last: clockMs, wrong: 0, auto: 0 };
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
  game.apply([EV.END_ROUND, tds(), why]);
  roundOver();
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
  const stars = done && !rep.autoHints && !rep.wrong.length ? 3 : done ? 2 : found ? 1 : 0;
  const lvl = L > before.level ? `<div class="lvlup">Level up! ${pips(L)} <b>Level ${L}</b></div>`
    : `<div class="lvl">${pips(L)} Level ${L} of 5</div>`;
  const next = newNext.length ? `<p>Next round adds <b>${newNext.map((k) => W().feature[k].toLowerCase()).join(' and ')}</b>.</p>`
    : !canNext ? `<p>You have checked everything this district has at your level. Time to score the block.</p>`
    : found < n ? `<p>Missed ones show as dashed rings. Next round gives you more help.</p>` : '';
  const toBlock = canNext && (game.rounds.length >= 3 || skill.intro === 31) ? '<button class="btn alt wide" id="toblock" type="button">Continue to the block</button>' : '';
  showResult(`${done ? '<div class="burst" aria-hidden="true">✓</div>' : ''}<div class="kicker">Round ${rep.i + 1} ${done ? 'complete' : rep.why === 'timeout' ? '· time is up' : 'over'}</div>
    <h2>${done ? (rep.i === 0 ? 'You spotted them all!' : `All ${n} found`) : `${found} of ${n} found`}</h2>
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
  if (!game.inRound || !rs) { $('clock').textContent = ''; return; }
  const left = Math.max(0, R.cfg.timer - Math.floor((clockMs - rs.at) / 1000));
  $('clock').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  $('clock').className = left <= 10 ? 'low' : '';
}
function spotTap(px, py) {
  if (!game.inRound) return;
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
  } else if (r.result === 'repeat') toast(`Already labelled`);
  else {
    toast(r.result === 'wrong' ? `Something is there, but not a ${nm.toLowerCase()}` : r.bid >= 0 ? `No ${nm.toLowerCase()} on that ${W().building}` : 'Nothing there', 'bad');
    if (++rs.wrong >= game.round.cfg.wrong) autoHint(2);
  }
  spotHud();
  if (r.done) setTimeout(roundOver, reduced.matches ? 0 : 450);   // let the hit ring land first
  dirty();
}
function endSpot() {
  if (game.stage !== 'spot') return;
  const open = game.inRound;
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
  dirty();
}
function endReveal() {
  if (!rv) return;
  rv = null; deck.close(); $('calls').innerHTML = '';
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
  P.innerHTML = `<div class="howto">${routeExample(HOOD_COL[draftHood])}<p>Tap corners from <b style="color:${HOOD_COL[draftHood]}">${W().hoods[draftHood]}</b> to open space. Avoid <b style="color:var(--bad)">✕</b>.</p></div>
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
    const e = game.evac;
    const stars = e.pct >= 85 ? 3 : e.pct >= 55 ? 2 : 1;
    const per = game.d.hoods.map((h) => `<tr><td>${W().hoods[h.id]}${game.routes[h.id] ? '' : ' (no route)'}</td><td>${e.perHood[h.id]} / ${h.pop}</td></tr>`).join('');
    showResult(`<div class="kicker">${W().stage[2]} complete</div><h2>${e.evac} of ${e.total} reached safety in 10 minutes</h2>
      <div class="stars" aria-label="${stars} of 3 stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
      <table class="w">${per}</table>${e.turned ? `<p>${e.turned} were turned away from a full open space.</p>` : ''}
      <p>Shorter routes on wide streets, spread across both open spaces, get more people out.</p>`,
      'Next: move the patients', () => { flow = null; renderStage(); });
  }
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
function yardHtml() {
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
    return `<button type="button" class="tok ${sel ? 'sel' : ''}" data-tok="${id}" style="--c:${TYPE_COL[t.type]}" aria-pressed="${sel}" aria-label="${tokLabel(t)}, ${n} waiting, ${t.kind === 'truck' ? 'supply' : `${req ? 'needs ' + req + ', ' : ''}within ${DEADLINE[t.type]} min`}"><span class="dot">${glyph(t)}</span><span class="tl"><b>${tokLabel(t)}${req ? ` <span class="nreq">${supplyIcon(req, 12)}</span>` : ''}</b><small>${sub}${n > 1 ? ' · ×' + n : ''}</small></span></button>`;
  }).join('');
}
function triagePanel() {
  const sc = game.sc, P = $('panel'), done = game.stage === 'done';
  const sup = new Set();
  sc.tokens.forEach((t, i) => { const a = game.assign[i]; if (t.kind === 'truck' && a >= 0 && sc.dests[a].etaT != null) sup.add(a + ':' + t.type); });
  const can = selTok >= 0 ? sc.dests.map((_, k) => game.check(selTok, k).ok) : [];
  const dests = sc.dests.map((D, k) => {
    const used = sc.tokens.filter((t, i) => t.kind === 'patient' && game.assign[i] === k).length;
    const inn = sc.tokens.map((t, i) => (game.assign[i] === k
      ? `<button type="button" class="pin ${selTok === i ? 'sel' : ''} ${late(i) ? 'late' : ''}" data-tok="${i}" style="--c:${TYPE_COL[t.type]}" aria-label="${tokLabel(t)}${late(i) ? ', arrives late' : ''}. Tap to move.">${glyph(t)}</button>` : '')).join('');
    const eta = D.etaP == null ? '<b style="color:var(--bad)">Cut off by closed roads</b>'
      : `Patients ${D.etaP} min · trucks ${D.etaT == null ? 'cut off' : D.etaT + ' min'}`;
    const needs = D.needs.map((n) => needIc(n, sup.has(k + ':' + n), W().truck[n])).join(' ');
    const acc = D.kind === 'shelter' ? `${W().patient.general} only` : 'any group';
    return `<div class="dest ${D.etaP == null ? 'cut' : ''} ${can[k] ? 'can' : ''}" data-dest="${k}" role="button" tabindex="0" aria-label="Send to ${W().dest[k]}">
      <div class="h"><span>${W().dest[k]}</span><span class="beds">${used}/${D.beds} beds</span></div>
      <div class="m">${eta} · takes ${acc}</div><div class="needs">${needs}</div>${inn ? `<div class="in">${inn}</div>` : ''}</div>`;
  }).join('');
  const sent = game.assign.filter((a) => a >= 0).length;
  $('status').textContent = done ? 'Dispatched' : `${sent} of ${sc.tokens.length} sent`;
  const yard = yardHtml();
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
  triagePanel();
  const best = game.best.score, pct = best ? Math.round((r.score / best) * 100) : 100;
  const stars = pct >= 95 ? 3 : pct >= 75 ? 2 : 1;
  const lost = r.rows.filter((x) => game.sc.tokens[x.tok].kind === 'patient' && x.pts === 0);
  const why = { late: '⏱ too late', stayed: 'stayed behind', 'no-power': supplyIcon('power', 13) + ' no power', 'no-water': supplyIcon('water', 13) + ' no water', full: 'no bed', cut: '✕ cut off', accepts: 'wrong place' };
  const lostHtml = lost.length ? `<div class="kv lostkv">${lost.map((x) => `<span class="tag hi">${tokLabel(game.sc.tokens[x.tok])} · ${why[x.why] || x.why}</span>`).join('')}</div>` : '<p>Every group arrived in time with what it needed.</p>';
  showResult(`<div class="kicker">${W().stage[3]} complete</div><h2>${r.score} of a possible ${best} points</h2>
    <div class="stars" aria-label="${stars} of 3 stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>${lostHtml}`, 'See your summary', finalCard);
  saveLocal();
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
  $('skipblock').hidden = !game || game.stage !== 'spot';
}
$('mbtn').onclick = () => { segs(); $('settings').hidden = false; setPaused(true, true); };
$('export').onclick = () => { $('settings').hidden = true; exportLabels(); };
$('aboutbtn').onclick = () => { $('about').hidden = false; };
$('aboutbtn2').onclick = () => { $('settings').hidden = true; $('about').hidden = false; };
$('newgame').onclick = () => { $('settings').hidden = true; $('intro').hidden = true; newGame(rndSeed()); };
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

// ---------------------------------------------------------------- pointer input on the map
const ptrs = new Map();
let gesture = null;
const cv = $('cv');
cv.addEventListener('pointerdown', (e) => {
  if (!game || paused) return;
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
  if (!(st === 'spot' || st === 'score' || (st === 'route' && rv))) { if (Math.hypot(p.x - p.x0, p.y - p.y0) > 10) gesture.moved = true; return; }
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
cv.addEventListener('wheel', (e) => { e.preventDefault(); if (game && (game.stage === 'spot' || game.stage === 'score' || rv)) nudge((g) => { g.dist *= e.deltaY > 0 ? 1.12 : 1 / 1.12; }); }, { passive: false });

function tapAt(x, y) {
  if (paused || !game) return;
  const r = cv.getBoundingClientRect();
  const px = x - r.left, py = y - r.top;
  if (game.stage === 'spot') spotTap(px, py);
  else if (game.stage === 'score' && game.changed) {
    const b = view.pick(px, py);
    sel = b; scorePanel(); dirty();
    if (b >= 0) ann(`${W().building} ${b} selected, score ${game.scores()[b].score}`);
  } else if (game.stage === 'route' && rv) {
    // tap a building on the map: open its card, if it has one
    const b = view.pick(px, py);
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
      if (clockMs - rs.at >= cfg.timer * 1000) endRound(1);
      else if (!flash && rs.auto < cfg.hints && clockMs - rs.last >= cfg.idle * 1000) autoHint(1);
      anim = true;
    } else clockMs += dt * 1000;
    if (flow) { flowTick(dt); anim = anim || !flow.done; }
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
  if (!rv || !rv.shown || rv.mode !== 'after' || game.stage !== 'route') { if (el.childElementCount) el.innerHTML = ''; return; }
  const c = rv.card, bs = c.kind === 'failed' ? [c.b] : c.list || [];
  const feats = bs.flatMap((b) => b.feats);
  const key = c.bid + ':' + feats.length;
  if (el.dataset.k !== key) {
    el.dataset.k = key;
    el.innerHTML = feats.map((f) => `<span class="call ${f.spotted ? '' : 'miss'}" data-fid="${f.fid}" style="--c:${CLS_COLOR[f.cls]}">${icon(f.cls, 20)}<i class="${f.spotted ? 'ok' : 'no'}">${f.spotted ? '✓' : '?'}</i></span>`).join('');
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
  // closed streets: the view draws the red ×; list them
  for (const id of m.blocked) {
    const e = d.edges[id], a = d.nodes[e.a], b = d.nodes[e.b], [x, y, z] = v.P((a.x + b.x) / 2, (a.y + b.y) / 2, 0.5);
    if (on(x, y, z)) markers.push({ kind: 'closed', edge: id, x, y });
  }
  // failed: a red dashed silhouette of what stood there, and a ✕ pin
  for (const bid of m.failed) {
    const b = d.buildings[bid], f = focus.has(bid);
    ghostBox(v, ctx, b, f);
    const [x, y, z] = v.P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.h + 12);
    if (z <= 0) continue;
    if (f) { ctx.strokeStyle = skin.ui['--bad']; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 16, 0, 7); ctx.stroke(); }
    pin(ctx, x, y, skin.ui['--bad'], '✕');
    if (on(x, y, z)) markers.push({ kind: 'failed', bid, x, y });
  }
  // braced and held: a green shield
  for (const bid of m.held) {
    const b = d.buildings[bid], [x, y, z] = v.P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.h + 7);
    if (z <= 0) continue;
    if (focus.has(bid)) { ctx.strokeStyle = skin.world.braced; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 16, 0, 7); ctx.stroke(); }
    pin(ctx, x, y, skin.world.braced, '⛨');
    if (on(x, y, z)) markers.push({ kind: 'held', bid, x, y });
  }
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
  name: NAME
};

if ('serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
