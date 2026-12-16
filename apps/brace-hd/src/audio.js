// Synthesised sound (WebAudio): no audio files, nothing to download. Muted by
// default; the player turns it on. Every call is a no-op while muted or when
// WebAudio is unavailable.
let ctx = null, master = null, on = false;
function ac() {
  if (!on) return null;
  if (!ctx) {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.35; master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}
export const sound = {
  get on() { return on; },
  set(v) { on = !!v; if (on) ac(); },
  tone(f, dur = 0.12, type = 'sine', gain = 0.5, at = 0, slide = 0) {
    const c = ac(); if (!c) return;
    const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  },
  noise(dur = 1, freq = 300, gain = 0.6, at = 0) {
    const c = ac(); if (!c) return;
    const n = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    let s = 1234567;
    for (let i = 0; i < n; i++) { s = (s * 1103515245 + 12345) >>> 0; d[i] = ((s / 4294967296) * 2 - 1) * (1 - i / n); }
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + at;
    src.buffer = buf; f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = gain;
    src.connect(f); f.connect(g); g.connect(master); src.start(t);
  },
  tap() { this.tone(660, 0.06, 'triangle', 0.25); },
  hit() { this.tone(880, 0.12, 'sine', 0.4); this.tone(1320, 0.18, 'sine', 0.35, 0.07); },
  miss() { this.tone(220, 0.14, 'triangle', 0.35, 0, -80); },
  brace() { this.tone(392, 0.1, 'square', 0.18); this.tone(523, 0.16, 'square', 0.16, 0.08); },
  quake() { this.noise(3.2, 90, 1.0); this.noise(1.6, 400, 0.4, 1.1); },
  done() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.22, 'sine', 0.3, i * 0.09)); }
};
