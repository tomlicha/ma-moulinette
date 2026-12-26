'use strict';
// Affine une prise de chaîne : les dents et les à-coups sont rabattus sur le fond (`tools/audio/pedal.sh`). Lit et écrit
// du PCM flottant stéréo à 32 kHz. L'enveloppe courte (4 ms) est ramenée vers l'enveloppe longue (400 ms).
//   node tools/audio/flatten.cjs entrée.f32 sortie.f32
const fs = require('node:fs');

const RATE = 32000;
const AMOUNT = 0.9;
/** Un creux n'est pas remonté de plus que cela : le silence ne devient pas du souffle. */
const MAX_GAIN = 2.5;

/** Fenêtre en cloche de `n` points, de somme 1. */
function hann(n) {
  const k = Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
  const sum = k.reduce((a, v) => a + v, 0);
  return k.map((v) => v / sum);
}

/** `x` lissé par la fenêtre `k` (impaire), centrée ; hors du signal, zéro. */
function smooth(x, k) {
  const half = (k.length - 1) / 2;
  const out = new Float64Array(x.length);
  for (let i = 0; i < x.length; i++) {
    const end = Math.min(k.length, x.length - i + half);
    let s = 0;
    for (let j = Math.max(0, half - i); j < end; j++) s += x[i - half + j] * k[j];
    out[i] = s;
  }
  return out;
}

const [input, output] = process.argv.slice(2);
const bytes = fs.readFileSync(input);
const pcm = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
const power = new Float64Array(pcm.length / 2);
for (let i = 0; i < power.length; i++) power[i] = (pcm[2 * i] ** 2 + pcm[2 * i + 1] ** 2) / 2;
const envelope = (ms) => smooth(power, hann(2 * Math.floor((RATE * ms) / 1000) + 1)).map((v) => Math.sqrt(v + 1e-12));
const fast = envelope(4);
const slow = envelope(400);
const gain = smooth(fast.map((e, i) => Math.min(MAX_GAIN, (slow[i] / e) ** AMOUNT)), hann(65));
const out = new Float32Array(pcm.length);
for (let i = 0; i < pcm.length; i++) out[i] = pcm[i] * gain[i >> 1];
fs.writeFileSync(output, Buffer.from(out.buffer));
