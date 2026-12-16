// Daily seed and the spoiler-free share card (the Wordle loop, research
// R-brace-02 §1b). The seed comes from the calendar date only; the game never
// calls Math.random for anything it scores.
import { hash } from '../../brace/src/district.js';
import { NAME } from '../../brace/src/config.js';

const EPOCH = Date.UTC(2026, 11, 1);           // Daily #1 = 2026-12-01
/** Local calendar date -> { n, seed, iso }. */
export function daily(date = new Date()) {
  const y = date.getFullYear(), m = date.getMonth() + 1, d = date.getDate();
  const n = Math.floor((Date.UTC(y, m - 1, d) - EPOCH) / 86400000) + 1;
  return { n, seed: hash(y * 10000 + m * 100 + d, 0xb4ace) >>> 0, iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` };
}
const sq = (pct) => (pct >= 85 ? '🟩' : pct >= 55 ? '🟨' : '🟥');
/** Spoiler-free result line set. */
export function shareText(g, dailyN, link) {
  const s = g.spotStats(), e = g.evac, t = g.triage, best = g.best ? g.best.score : 0;
  const tri = best ? Math.round((t.score / best) * 100) : 100;
  const head = dailyN ? `${NAME} daily #${dailyN}` : `${NAME} district ${g.seed.toString(16)}`;
  return `${head}\n${sq(s.recall)} spotted ${s.found}/${s.total}\n${sq(100 - g.outcome.collapsed.size * 15)} braced ${g.braced.size}, ${g.outcome.collapsed.size} fell\n${sq(e.pct)} ${e.pct}% safe in 10 min\n${sq(tri)} triage ${t.score}/${best}\n${link}`;
}
/** Draw a 1080x1350 card: a snapshot of the 3D view and the stats. */
export function shareCard(snapshot, g, words, dailyN) {
  const W = 1080, H = 1350, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  const grd = x.createLinearGradient(0, 0, 0, H); grd.addColorStop(0, '#1d2733'); grd.addColorStop(1, '#2d3b4c');
  x.fillStyle = grd; x.fillRect(0, 0, W, H);
  if (snapshot) {
    const sw = snapshot.width, sh = snapshot.height, ar = sw / sh, th = 760, tw = W - 80;
    const cw = Math.min(sw, sh * (tw / th)), ch = cw / (tw / th);
    x.save(); rr(x, 40, 40, tw, th, 36); x.clip();
    x.drawImage(snapshot, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 40, 40, tw, th); x.restore();
    void ar;
  }
  x.fillStyle = '#ffffff'; x.font = '800 64px system-ui,-apple-system,Segoe UI,Roboto,sans-serif';
  x.fillText(dailyN ? `${NAME} · daily #${dailyN}` : `${NAME} · ${g.d.name}`, 60, 900);
  x.font = '600 34px system-ui,-apple-system,Segoe UI,Roboto,sans-serif'; x.fillStyle = '#c9d4e0';
  const s = g.spotStats(), e = g.evac, t = g.triage;
  const rows = [[`Spotted`, `${s.found}/${s.total}`], [`${words.braced} ${words.building}s`, `${g.braced.size}`],
    [`${words.building[0].toUpperCase() + words.building.slice(1)}s that fell`, `${g.outcome.collapsed.size}`],
    [`Safe in 10 minutes`, `${e.pct}%`], [`Triage`, `${t.score}/${g.best.score}`]];
  rows.forEach(([a, b], i) => { const y = 970 + i * 58; x.fillStyle = '#c9d4e0'; x.fillText(a, 60, y); x.fillStyle = '#ffffff'; x.textAlign = 'right'; x.fillText(b, W - 60, y); x.textAlign = 'left'; });
  x.font = '500 26px system-ui,-apple-system,Segoe UI,Roboto,sans-serif'; x.fillStyle = '#8ea0b3';
  x.fillText('A game. Scores are screening prompts, not engineering assessments.', 60, H - 40);
  return c;
}
function rr(x, X, Y, w, h, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); }
