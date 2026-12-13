// 8-1 (FT-ANIM-017): the shared UI button click, deterministically synthesized here (no third-party samples).
// User-selected candidate A (2026-12-13 listening): a hard, crisp mechanical-mouse "click". A broadband contact
// transient (0.45 ms noise burst + impulse, 1.8–12 kHz) excites three short, inharmonic plastic modes (2.65 / 4.3 /
// 6.8 kHz, 1.0–2.2 ms decay) and a small 1.15 kHz body (3 ms). No sustained sine tone, so no beep, bell or metallic
// ring. 0.3 ms attack and a 10 ms cosine fade-out end exactly at zero; 90 Hz high-pass and DC removal. The level was
// matched by loudness during candidate selection; LEVEL fixes that result so this script alone reproduces the asset.
// Writes apps/mobile/assets/audio/ui-click.wav (44.1 kHz mono PCM16, the same format as the other cues) and prints
// duration, size, peak and RMS. The app plays it at gain 0.25 (UI_CLICK_GAIN in src/services/uiSound.ts).
const fs = require('fs'), path = require('path');
const R = 44100, MS = 45, FADE_MS = 10, SEED = 9165;
const LEVEL = 1.6443147540575118; // after normalizing the peak to 0.5 → final peak ≈ 0.822 (−1.7 dBFS)
const out = path.join(__dirname, '../apps/mobile/assets/audio/ui-click.wav');
let seed = SEED;
const noise = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2147483648 - 1; };

function biquad(x, type, f, q) { // RBJ high-/low-pass
  const w = 2 * Math.PI * f / R, c = Math.cos(w), a = Math.sin(w) / (2 * q); let b0, b1, b2, a0 = 1 + a, a1 = -2 * c, a2 = 1 - a;
  if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; } else { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; }
  const y = new Float64Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
  return y;
}
function resonator(x, f, tauMs) { // two-pole damped resonator driven by the excitation, peak-normalized
  const r = Math.exp(-1 / (tauMs / 1000 * R)), w = 2 * Math.PI * f / R, k1 = 2 * r * Math.cos(w), k2 = r * r;
  const y = new Float64Array(x.length); let y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i] + k1 * y1 - k2 * y2; y2 = y1; y1 = v; y[i] = v; }
  let m = 0; for (const v of y) m = Math.max(m, Math.abs(v)); return y.map(v => v / (m || 1));
}

const n = Math.round(R * MS / 1000);
// Excitation: decaying noise burst plus a one-sample impulse pair (the switch contact).
const ex = new Float64Array(n);
for (let i = 0; i < n; i++) ex[i] = noise() * Math.exp(-(i / R) / (0.45 / 1000));
ex[0] += 1.2; ex[1] -= 1.2 * 0.6;
const contact = biquad(biquad(ex, 'hp', 1800, 0.7), 'lp', 12000, 0.7);
let s = new Float64Array(n);
for (let i = 0; i < n; i++) s[i] += 1.0 * contact[i];
for (const [f, tau, g] of [[2650, 2.2, 0.55], [4300, 1.6, 0.45], [6800, 1.0, 0.3], [1150, 3.0, 0.35]]) {
  const m = resonator(ex, f, tau); for (let i = 0; i < n; i++) s[i] += g * m[i];
}
s = biquad(s, 'hp', 90, 0.7);
// Edges: 0.3 ms attack, cosine fade-out, both ends exactly zero, then DC removal tapered at the edges.
const fade = Math.round(R * FADE_MS / 1000), att = Math.round(R * 0.0003);
for (let i = 0; i < n; i++) { let g = 1; if (i < att) g = i / att; if (i >= n - fade) g *= 0.5 * (1 + Math.cos(Math.PI * (i - (n - fade)) / (fade - 1))); s[i] *= g; }
s[0] = 0; s[n - 1] = 0;
let mean = 0; for (const v of s) mean += v / n;
for (let i = 1; i < n - 1; i++) s[i] -= mean * Math.min(1, i / att, (n - 1 - i) / fade);
let peak = 0; for (const v of s) peak = Math.max(peak, Math.abs(v));
s = s.map(v => v * (0.5 / peak)).map(v => v * LEVEL);

const wav = Buffer.alloc(44 + n * 2);
wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(1, 22); wav.writeUInt32LE(R, 24); wav.writeUInt32LE(R * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
wav.write('data', 36); wav.writeUInt32LE(n * 2, 40);
let sum = 0, outPeak = 0;
for (let i = 0; i < n; i++) {
  const v = Math.max(-32768, Math.min(32767, Math.round(s[i] * 32767))); wav.writeInt16LE(v, 44 + i * 2);
  outPeak = Math.max(outPeak, Math.abs(v) / 32768); sum += (v / 32768) ** 2;
}
fs.writeFileSync(out, wav);
const db = v => (20 * Math.log10(v)).toFixed(1);
const rms = Math.sqrt(sum / n);
console.log(`ui-click.wav ${(n / R * 1000).toFixed(0)} ms, ${wav.length} bytes, peak ${outPeak.toFixed(3)} (${db(outPeak)} dBFS), RMS ${rms.toFixed(4)} (${db(rms)} dBFS), first ${wav.readInt16LE(44)} last ${wav.readInt16LE(44 + (n - 1) * 2)}`);
