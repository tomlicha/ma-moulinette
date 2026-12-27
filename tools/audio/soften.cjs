'use strict';
// Adoucit une prise sans la brouiller (`tools/audio/pedal.sh`) : le niveau lent est égalisé, puis les à-coups les plus vifs
// sont seulement rabotés. Ni réverbération ni coupure des aigus, là où est la chaîne. Lit et écrit du PCM flottant stéréo
// à 32 kHz ; les calculs tournent en boucle, la fin suivant le début.
//   node tools/audio/soften.cjs entrée.f32 sortie.f32
const fs = require('node:fs');

const RATE = 32000;

/** Fenêtre en cloche de `n` points, de somme 1. */
function hann(n) {
  const k = Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
  const sum = k.reduce((a, v) => a + v, 0);
  return k.map((v) => v / sum);
}

/** `x` lissé par la fenêtre `k` (impaire), centrée, en boucle. */
function smooth(x, k) {
  const half = (k.length - 1) / 2;
  const n = x.length;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j < k.length; j++) s += x[(i - half + j + n) % n] * k[j];
    out[i] = s;
  }
  return out;
}

const [input, output] = process.argv.slice(2);
const bytes = fs.readFileSync(input);
const pcm = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
const n = pcm.length / 2;
const power = () => Float64Array.from({ length: n }, (_, i) => (pcm[2 * i] ** 2 + pcm[2 * i + 1] ** 2) / 2);
const scale = (gain) => {
  for (let i = 0; i < pcm.length; i++) pcm[i] *= gain[i >> 1];
};

// Le niveau sur une demi-seconde ramené à son milieu, au plus ±6 dB : la roue ne tourne pas toujours aussi vite.
const half = Math.floor(RATE / 4);
const raw = power();
const slow = new Float64Array(n);
let sum = 0;
for (let j = -half; j < half; j++) sum += raw[(j + n) % n];
for (let i = 0; i < n; i++) {
  slow[i] = Math.sqrt(sum / (2 * half) + 1e-12);
  sum += raw[(i + half) % n] - raw[(i - half + n) % n];
}
const median = [...slow].sort((a, b) => a - b)[n >> 1];
scale(slow.map((v) => Math.min(2, Math.max(0.5, median / v))));

// Les à-coups : ce qui dépasse 1,6 fois le fond (150 ms) est raboté.
const level = power();
const envelope = (ms) => smooth(level, hann(2 * Math.floor((RATE * ms) / 1000) + 1)).map((v) => Math.sqrt(v + 1e-12));
const fast = envelope(2);
const floor = envelope(150);
scale(smooth(fast.map((e, i) => Math.min(1, (1.6 * floor[i]) / e) ** 0.6), hann(129)));
fs.writeFileSync(output, Buffer.from(pcm.buffer));
