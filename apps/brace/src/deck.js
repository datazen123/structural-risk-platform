// Show-don't-tell building blocks shared by both clients (P031,
// docs/ux-principles.md): the quake-reveal card deck, the stacked risk bar and
// the scoring weight diagram. DOM only; it reads a revealModel() and the skin's
// words, and reports what the player looks at through callbacks. It injects
// its own CSS (from the skin's CSS variables), so the HD client needs no
// stylesheet changes. Every top-level name here starts with `deck`, `risk` or
// `weights`, because scripts/bundle-brace.py concatenates modules into one scope.
import { CLS_COLOR, icon } from './skins.js';
import { FLAG_AT, WEIGHTS } from './risk.js';
import { cardLine } from './reveal.js';

const deckCSS = `
.reveal{position:absolute;left:0;right:0;bottom:0;z-index:4;background:var(--panel,#fff);border-top:1px solid var(--line,#ddd);
  border-radius:18px 18px 0 0;box-shadow:0 -4px 14px rgba(0,0,0,.10);padding:10px 0 calc(env(safe-area-inset-bottom) + 10px);
  overflow:hidden;color:var(--ink,#222);font-family:var(--font,system-ui)}
.reveal .rtrack{display:flex;transition:transform .28s cubic-bezier(.2,.8,.3,1);touch-action:pan-y;user-select:none;-webkit-user-select:none}
.reveal .rcard{flex:0 0 100%;padding:0 12px;outline:none;cursor:pointer}
.reveal .rin{background:var(--panel2,#f3f3f3);border-radius:14px;padding:9px 11px;border:1.5px solid transparent;min-height:124px}
.reveal .rcard.on .rin{border-color:var(--line,#ddd)}
.reveal .rcard:focus-visible .rin{border-color:var(--accent,#c2410c)}
.reveal .rh{display:flex;align-items:center;gap:8px;font-size:15px;margin-bottom:7px}
.reveal .rh b{font-weight:750}
.reveal .ro{width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:14px;flex:none}
.reveal .ro.fail{background:var(--bad,#b42318)} .reveal .ro.held{background:var(--good,#2f7d5b)}
.reveal .rtag{font-size:11.5px;font-weight:700;padding:2px 8px;border-radius:999px}
.reveal .rtag.fail{background:color-mix(in srgb,var(--bad,#b42318) 14%,var(--panel,#fff));color:var(--bad,#b42318)}
.reveal .rtag.held{background:color-mix(in srgb,var(--good,#2f7d5b) 14%,var(--panel,#fff));color:var(--good,#2f7d5b)}
.reveal .rk{margin-left:auto;font-size:12px;color:var(--ink3,#888);font-variant-numeric:tabular-nums}
.reveal .rf{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:7px}
.fi{display:inline-flex;align-items:center;gap:4px;padding:2px 7px 2px 3px;border-radius:999px;background:var(--chip,#fff);
  border:1.5px solid var(--c);font-size:11.5px;font-weight:650;position:relative;line-height:1.1}
.fi.miss{border-style:dashed}
.fi .fic{width:22px;height:22px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:var(--c)}
.fi .st{font-style:normal;width:16px;height:16px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:10.5px;font-weight:800;color:#fff;flex:none}
.fi .st.ok{background:var(--good,#2f7d5b)} .fi .st.no{background:var(--ink3,#888)}
.reveal .say{font-size:13px;font-weight:650;color:var(--ink2,#555);margin-top:6px}
.rbarw{display:flex;align-items:center;gap:8px}
.rbar{position:relative;flex:1;height:14px;border-radius:4px;background:var(--line,#ddd);overflow:hidden;display:flex}
.rbar i{display:block;height:100%;flex:none;border-right:1.5px solid var(--panel,#fff)}
.rbar i.b{background:var(--ink3,#888)}
.rbar i.f{background:var(--c)}
.rbar i.f.miss{background:repeating-linear-gradient(135deg,var(--c) 0 3px,color-mix(in srgb,var(--c) 25%,var(--panel,#fff)) 3px 6px)}
.rbar .flag{position:absolute;top:-2px;bottom:-2px;width:2px;background:var(--ink,#222)}
.rnum{font-weight:800;font-size:15px;font-variant-numeric:tabular-nums;min-width:26px;text-align:right}
.rnum.hi{color:var(--bad,#b42318)}
.rscale{display:flex;justify-content:space-between;font-size:10.5px;color:var(--ink3,#888);margin:2px 34px 0 0;position:relative;height:12px}
.rscale span{position:absolute;transform:translateX(-50%)}
.reveal .rheld{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.reveal .rheld>div{background:var(--chip,#fff);border-radius:10px;padding:5px 6px;font-size:12px}
.reveal .rheld b{display:flex;align-items:center;gap:4px;font-size:13px}
.reveal .rheld .mini{display:flex;gap:2px;margin-top:3px;color:var(--ink2,#555)}
.reveal .ro.ov{background:var(--ink,#222)}
.reveal .rbands{display:grid;grid-template-columns:auto 1fr auto;gap:5px 8px;align-items:center;font-size:12.5px;font-weight:650}
.reveal .rbands .bl{display:flex;align-items:center;gap:5px}
.reveal .rbands .sw{width:14px;height:14px;border-radius:4px;display:block}
.reveal .rbands .cells{display:flex;flex-wrap:wrap;gap:2px}
.reveal .rbands .cells i{width:11px;height:11px;border-radius:2px;display:flex;align-items:center;justify-content:center;font-style:normal;font-size:8px;font-weight:900;color:#fff}
.reveal .rbands .cells i.f{background:var(--bad,#b42318)} .reveal .rbands .cells i.h{background:var(--good,#2f7d5b)}
.reveal .rbands .bn{font-variant-numeric:tabular-nums;color:var(--ink2,#555)}
.reveal .rnav{display:flex;align-items:center;gap:8px;padding:8px 12px 0}
.reveal .rnav .dots{display:flex;gap:5px;flex:1;justify-content:center;flex-wrap:wrap}
.reveal .rnav .dots i{width:8px;height:8px;border-radius:50%;background:var(--line,#ddd)}
.reveal .rnav .dots i.seen{background:var(--ink3,#888)} .reveal .rnav .dots i.on{background:var(--accent,#c2410c);transform:scale(1.25)}
.reveal .rnav .go{flex:none;min-width:116px}
.rcmp{position:absolute;left:8px;top:calc(env(safe-area-inset-top) + 64px);z-index:4;display:flex;background:var(--panel,#fff);
  border-radius:12px;box-shadow:0 1px 2px rgba(0,0,0,.08),0 4px 14px rgba(0,0,0,.10);padding:3px;gap:3px}
.rcmp button{min-height:44px;min-width:64px;padding:0 10px;border-radius:9px;font-weight:700;font-size:13px;color:var(--ink2,#555)}
.rcmp button[aria-pressed=true]{background:var(--ink,#222);color:var(--panel,#fff)}
.calls{position:absolute;left:0;top:0;width:0;height:0;z-index:3;pointer-events:none}
.calls .call{position:absolute;transform:translate(-50%,-50%);width:34px;height:34px;border-radius:50%;background:var(--panel,#fff);
  border:3px solid var(--c);color:var(--c);display:flex;align-items:center;justify-content:center;
  box-shadow:0 0 0 2px #fff,0 0 14px 4px color-mix(in srgb,var(--c) 50%,transparent);animation:callpulse .9s ease-in-out infinite alternate}
.calls .call.miss{border-style:dashed}
.calls .call i{position:absolute;right:-7px;top:-7px;width:17px;height:17px;border-radius:50%;font-style:normal;font-size:10.5px;font-weight:800;
  display:flex;align-items:center;justify-content:center;color:#fff;border:1.5px solid #fff}
.calls .call i.ok{background:var(--good,#2f7d5b)} .calls .call i.no{background:var(--ink3,#888)}
@keyframes callpulse{from{transform:translate(-50%,-50%) scale(.86)}to{transform:translate(-50%,-50%) scale(1.12)}}
.shake{animation:deckshake .6s linear}
@keyframes deckshake{0%,100%{transform:none}15%{transform:translate(-6px,2px)}30%{transform:translate(5px,-3px)}45%{transform:translate(-4px,3px)}60%{transform:translate(4px,-1px)}75%{transform:translate(-2px,1px)}}
.wdiag{display:grid;grid-template-columns:auto 1fr auto;gap:6px 8px;align-items:center;font-size:13px;margin:6px 0 10px}
.wdiag .wb{height:12px;border-radius:3px;background:var(--c)}
.wdiag .wn{display:flex;align-items:center;gap:5px;color:var(--c);font-weight:650}
.wdiag .wn span{color:var(--ink,#222)}
.wdiag .wv{font-weight:750;font-variant-numeric:tabular-nums;text-align:right}
.ex{display:block;margin:2px auto 8px}
.need-ic{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:50%;vertical-align:-4px}
@media (prefers-reduced-motion:reduce){.reveal .rtrack{transition:none}.calls .call{animation:none}.shake{animation:none}}
`;
/** Insert the shared CSS once. */
export function deckStyles(doc = document) {
  if (doc.getElementById('deckcss')) return;
  const s = doc.createElement('style'); s.id = 'deckcss'; s.textContent = deckCSS; doc.head.appendChild(s);
}

const deckCap = (s) => s[0].toUpperCase() + s.slice(1);

/**
 * A stacked risk bar: grey height base, then one segment per feature (solid if
 * spotted, striped if missed), the flag line at 60, the score at the end.
 * @param {number} baseScore @param {{cls:number, pts:number, miss?:boolean}[]} parts @param {number} score
 */
export function riskBar(baseScore, parts, score, o = {}) {
  const seg = parts.map((p) => `<i class="f ${p.miss ? 'miss' : ''}" style="width:${p.pts}%;--c:${CLS_COLOR[p.cls]}"></i>`).join('');
  const lab = o.label || `Risk ${score} of 100${score >= FLAG_AT ? ', flagged' : ''}`;
  return `<div class="rbarw" role="img" aria-label="${lab}"><div class="rbar"><i class="b" style="width:${baseScore}%"></i>${seg}<b class="flag" style="left:${FLAG_AT}%"></b></div><span class="rnum ${score >= FLAG_AT ? 'hi' : ''}">${score}</span></div>`;
}

/** The scoring rule as a picture: one bar per feature, length = points. */
export function weightsDiagram(words) {
  const max = 32;
  const row = (c, ic, name, v, w) => `<span class="wn" style="--c:${c}">${ic}<span>${name}</span></span><i class="wb" style="--c:${c};width:${(w / max) * 100}%"></i><span class="wv">${v}</span>`;
  return `<div class="wdiag" role="img" aria-label="Points: height 8 to 32, ${words.feature.map((f, k) => `${f} ${WEIGHTS[k]}`).join(', ')}. Flag at ${FLAG_AT}.">
    ${row('var(--ink3,#888)', '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="7" y="3.5" width="10" height="17"/><path d="M10 7h4M10 11h4M10 15h4"/></svg>', 'Height', '8–32', 20)}
    ${[2, 1, 4, 3, 0].map((k) => row(CLS_COLOR[k], icon(k, 20), words.feature[k], '+' + WEIGHTS[k], WEIGHTS[k])).join('')}
  </div>`;
}

/** Feature chip: the Spot button's icon, a ✓/? state and its name. */
export function featChip(f, words) {
  return `<span class="fi ${f.spotted ? '' : 'miss'}" style="--c:${CLS_COLOR[f.cls]}"><span class="fic">${icon(f.cls, 18)}</span><i class="st ${f.spotted ? 'ok' : 'no'}" aria-label="${f.spotted ? 'spotted' : 'missed'}">${f.spotted ? '✓' : '?'}</i>${words.feature[f.cls]}</span>`;
}

/**
 * The reveal deck: swipeable cards, one per failed building, then one for the
 * braced buildings that held. Swipe, tap ‹ ›, arrow keys, or tap a card.
 * Options: words() -> skin words; onFocus(card, i); onDone(); onCompare('before'|'after');
 * announce(text); hazardWord.
 */
export class Deck {
  constructor(host, o) {
    this.host = host; this.o = o; this.el = null; this.cmp = null; this.i = 0; this.seen = new Set(); this.cards = [];
    this.onKey = (e) => {
      if (!this.el || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); this.go(this.i + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); this.go(this.i - 1); }
    };
  }
  get open() { return !!this.el; }
  get height() { return this.el ? this.el.offsetHeight : 0; }
  get allSeen() { return this.seen.size >= this.cards.length; }

  /** @param {ReturnType<import('./reveal.js').revealModel>} model */
  show(model) {
    this.close();
    deckStyles(this.host.ownerDocument);
    this.cards = model.cards; this.seen = new Set(); this.i = 0;
    const W = this.o.words(), n = this.cards.length, noun = W.building;
    const el = this.host.ownerDocument.createElement('div');
    el.className = 'reveal'; el.id = 'reveal';
    el.setAttribute('role', 'region'); el.setAttribute('aria-label', 'What happened, building by building');
    const cardHtml = (c, i) => {
      const k = `<span class="rk">${i + 1}/${n}</span>`;
      if (c.kind === 'overview') {
        const heat = this.o.heat ? this.o.heat() : ['#a7cfb0', '#f2cf7a', '#e8794f'];
        const col = { high: heat[2], moderate: heat[1], low: heat[0] }, name = { high: 'High', moderate: 'Moderate', low: 'Low' };
        const rows = c.bands.map((r) => `<span class="bl"><i class="sw" style="background:${col[r.band]}"></i>${name[r.band]}</span>
          <span class="cells" role="img" aria-label="${name[r.band]} risk: ${r.cells.length} ${noun}s, ${r.failed} failed">${r.cells.map((x) => x.failed ? '<i class="f">✕</i>' : x.held ? '<i class="h">⛨</i>' : `<i style="background:${col[r.band]}"></i>`).join('')}</span>
          <span class="bn">✕ ${r.failed}/${r.cells.length}</span>`).join('');
        return `<div class="rh"><span class="ro ov" aria-hidden="true">◎</span><b>Risk before → outcome</b>${k}</div>
          <div class="rbands">${rows}</div><div class="say">${cardLine(c, noun)}</div>`;
      }
      if (c.kind === 'failed') {
        const b = c.b;
        return `<div class="rh"><span class="ro fail" aria-hidden="true">✕</span><b>${deckCap(noun)} ${b.bid}</b><span class="rtag fail">${b.braced ? W.braced + ' · failed' : 'Failed'}</span>${k}</div>
          <div class="rf">${b.feats.map((f) => featChip(f, W)).join('') || `<span class="fi" style="--c:var(--ink3)">No risk features</span>`}</div>
          ${riskBar(b.base, b.feats.map((f) => ({ cls: f.cls, pts: f.pts, miss: !f.spotted })), b.risk, { label: `Risk before: ${b.risk} of 100. Spotted ${b.feats.length - b.missed} of ${b.feats.length} features.` })}
          <div class="say">${cardLine(c, noun)}</div>`;
      }
      const held = c.list.map((b) => `<div><b><span class="ro held" style="width:20px;height:20px;font-size:11px" aria-hidden="true">⛨</span>#${b.bid}<span class="rnum ${b.risk >= FLAG_AT ? 'hi' : ''}" style="font-size:13px;margin-left:auto">${b.risk}</span></b>
        <span class="mini" aria-label="${b.feats.map((f) => W.feature[f.cls]).join(', ') || 'no risk features'}">${b.feats.map((f) => `<span style="color:${CLS_COLOR[f.cls]};${f.spotted ? '' : 'opacity:.45'}">${icon(f.cls, 16)}</span>`).join('') || '–'}</span></div>`).join('');
      return `<div class="rh"><span class="ro ${c.kind === 'held' ? 'held' : 'held'}" aria-hidden="true">${c.kind === 'held' ? '⛨' : '✓'}</span><b>${c.kind === 'held' ? `${W.braced} ${noun}s` : 'Everything stood'}</b>${c.kind === 'held' ? '<span class="rtag held">Held</span>' : ''}${k}</div>
        ${held ? `<div class="rheld">${held}</div>` : ''}<div class="say">${cardLine(c, noun)}</div>`;
    };
    el.innerHTML = `<div class="rtrack">${this.cards.map((c, i) => `<div class="rcard" data-i="${i}" tabindex="-1" role="group" aria-roledescription="card" aria-label="${i + 1} of ${n}"><div class="rin">${cardHtml(c, i)}</div></div>`).join('')}</div>
      <div class="rnav"><button class="ibtn" id="rprev" type="button" aria-label="Previous card">‹</button><div class="dots" aria-hidden="true">${this.cards.map(() => '<i></i>').join('')}</div><button class="ibtn" id="rnext" type="button" aria-label="Next card">›</button><button class="btn go" id="rgo" type="button"></button></div>`;
    this.host.appendChild(el);
    this.el = el;
    const cmp = this.host.ownerDocument.createElement('div');
    cmp.className = 'rcmp'; cmp.id = 'rcmp'; cmp.setAttribute('role', 'group'); cmp.setAttribute('aria-label', 'Risk map');
    cmp.innerHTML = '<button type="button" data-m="before" aria-pressed="false">Before</button><button type="button" data-m="after" aria-pressed="true">After</button>';
    cmp.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => this.compare(b.getAttribute('data-m'))));
    this.host.appendChild(cmp);
    this.cmp = cmp;
    el.querySelector('#rprev').addEventListener('click', () => this.go(this.i - 1));
    el.querySelector('#rnext').addEventListener('click', () => this.go(this.i + 1));
    el.querySelector('#rgo').addEventListener('click', () => { const d = this.o.onDone; this.close(); d && d(); });
    el.querySelectorAll('.rcard').forEach((c) => c.addEventListener('click', () => { if (this.dragged || performance.now() - (this.dragEnd || 0) < 350) return; this.go(+c.getAttribute('data-i'), true); }));
    this.swipe(el.querySelector('.rtrack'));
    this.host.ownerDocument.addEventListener('keydown', this.onKey);
    this.go(0, true);
  }
  /** Pointer swipe on the track (works for touch and mouse; vertical scroll stays native). */
  swipe(tr) {
    let x0 = 0, id = -1, dx = 0;
    tr.addEventListener('pointerdown', (e) => { id = e.pointerId; x0 = e.clientX; dx = 0; this.dragged = false; tr.style.transition = 'none'; });
    tr.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      dx = e.clientX - x0;
      if (Math.abs(dx) > 8) { this.dragged = true; try { tr.setPointerCapture(id); } catch {} }
      if (this.dragged) tr.style.transform = `translateX(calc(${-100 * this.i}% + ${dx}px))`;
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = -1; tr.style.transition = '';
      if (this.dragged) this.dragEnd = performance.now();
      if (this.dragged && Math.abs(dx) > 40) this.go(this.i + (dx < 0 ? 1 : -1));
      else this.go(this.i, false, true);
      this.dragged = false;
    };
    tr.addEventListener('pointerup', end);
    tr.addEventListener('pointercancel', end);
  }
  /** Show card i; refocus re-runs onFocus even if i is current. */
  go(i, refocus = false, quiet = false) {
    if (!this.el) return;
    i = Math.max(0, Math.min(this.cards.length - 1, i));
    const moved = i !== this.i || refocus;
    this.i = i;
    this.el.querySelector('.rtrack').style.transform = `translateX(${-100 * i}%)`;
    this.el.querySelectorAll('.rcard').forEach((c, k) => { c.classList.toggle('on', k === i); c.setAttribute('aria-hidden', String(k !== i)); });
    const first = !this.seen.has(i);
    this.seen.add(i);
    this.el.querySelectorAll('.dots i').forEach((d, k) => { d.className = k === i ? 'on' : this.seen.has(k) ? 'seen' : ''; });
    /** @type {HTMLButtonElement} */ (this.el.querySelector('#rprev')).disabled = i === 0;
    /** @type {HTMLButtonElement} */ (this.el.querySelector('#rnext')).disabled = i === this.cards.length - 1;
    const go = this.el.querySelector('#rgo');
    go.textContent = this.allSeen ? 'Plan the routes →' : 'Skip';
    go.className = 'btn go' + (this.allSeen ? '' : ' alt');
    if (quiet || !moved) return;
    const c = this.cards[i];
    this.o.onFocus && this.o.onFocus(c, i, first);
    const W = this.o.words();
    if (this.o.announce) this.o.announce(c.kind === 'failed'
      ? `${deckCap(W.building)} ${c.b.bid} failed. Risk ${c.b.risk}. ${c.b.missed ? `Missed: ${c.b.feats.filter((f) => !f.spotted).map((f) => W.feature[f.cls].toLowerCase()).join(', ')}.` : 'You spotted every risk.'}`
      : c.kind === 'overview' ? `Risk before, and what happened. ${cardLine(c, W.building)}.` : cardLine(c, W.building) + '.');
  }
  compare(mode) {
    if (!this.cmp) return;
    this.cmp.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.getAttribute('data-m') === mode)));
    this.o.onCompare && this.o.onCompare(mode);
  }
  close() {
    if (this.el) { this.el.remove(); this.el = null; }
    if (this.cmp) { this.cmp.remove(); this.cmp = null; }
    this.host.ownerDocument.removeEventListener('keydown', this.onKey);
  }
}

/** Supply icons (stroke = currentColor): power, water, food. */
const deckSup = {
  power: '<path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z"/>',
  water: '<path d="M12 3.5s6 6.8 6 10.7a6 6 0 0 1-12 0c0-3.9 6-10.7 6-10.7z"/>',
  food: '<path d="M4 11h16a8 8 0 0 1-16 0zM8 7.5c0-1.5 1.5-1.5 1.5-3M12 7.5c0-1.5 1.5-1.5 1.5-3"/>'
};
/** @param {'power'|'water'|'food'} type */
export const supplyIcon = (type, size = 16) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${deckSup[type] || ''}</svg>`;
