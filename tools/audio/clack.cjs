'use strict';
// Le clic des chaussures sur les pédales (`tools/audio/garage.sh`) : un claquement libre (CC0) amené à la couleur et à
// l'extinction d'un vrai clip, un « clac » franc dans les médiums qui meurt en un quart de seconde. Lit et écrit du PCM
// flottant mono à 32 kHz.
//   node tools/audio/clack.cjs entrée.f32 sortie.f32
const fs = require('node:fs');

const RATE = 32000;
const LENGTH = 0.3 * RATE;
/** Énergie visée par octave (dB, relative), de 60 Hz à 16 kHz, et le milieu de chaque octave. */
const TARGET = [-13, -16, -8, -1, 2, -1, -9, -15];
const EDGES = [60, 125, 250, 500, 1000, 2000, 4000, 8000, 15900];
const CENTRES = [88, 177, 354, 707, 1414, 2828, 5657, 11300];
/** Extinction visée : instants (s) et niveaux (dB sous la crête). */
const FALL_T = [0, 0.012, 0.03, 0.1, 0.15, 0.2, 0.26];
const FALL_DB = [0, -7, -10, -13, -17, -21, -27];

const at = (s) => Math.floor(s * RATE);
const peak = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

/** `y` interpolé de `x` sur la courbe (`xs`, `ys`), tenue aux deux bouts. */
function interp(x, xs, ys) {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + ((ys[i] - ys[i - 1]) * (x - xs[i - 1])) / (xs[i] - xs[i - 1]);
  return ys.at(-1);
}

/** Transformée de Fourier en place (`re`, `im` : une puissance de deux) ; `sign` : -1 à l'aller, 1 au retour. */
function fft(re, im, sign) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j], im[i], im[j]] = [re[j], re[i], im[j], im[i]];
  }
  for (let len = 2; len <= n; len <<= 1) {
    for (let i = 0; i < n; i += len) {
      for (let j = 0; j < len / 2; j++) {
        const w = (sign * 2 * Math.PI * j) / len;
        const [c, s, u, v] = [Math.cos(w), Math.sin(w), i + j, i + j + len / 2];
        const [tr, ti] = [re[v] * c - im[v] * s, re[v] * s + im[v] * c];
        [re[v], im[v], re[u], im[u]] = [re[u] - tr, im[u] - ti, re[u] + tr, im[u] + ti];
      }
    }
  }
}

function spectrum(y, size) {
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  re.set(y.subarray(0, size));
  fft(re, im, -1);
  return [re, im];
}

/** Trois passes d'égalisation vers `TARGET`. */
function equalize(y) {
  const size = 32768;
  for (let pass = 0; pass < 3; pass++) {
    const [re, im] = spectrum(y, size);
    const bands = TARGET.map((_, b) => {
      let e = 0;
      for (let k = Math.ceil((EDGES[b] * size) / RATE); k < (EDGES[b + 1] * size) / RATE; k++) e += re[k] ** 2 + im[k] ** 2;
      return 10 * Math.log10(e + 1e-12);
    });
    const diff = TARGET.map((t, b) => t - bands[b]);
    const mean = diff.reduce((a, v) => a + v, 0) / diff.length;
    const gains = diff.map((d) => Math.max(-15, Math.min(15, d - mean)));
    const logs = CENTRES.map((f) => Math.log2(f + 1));
    for (let k = 0; k < size; k++) {
      const f = (Math.min(k, size - k) * RATE) / size;
      const g = 10 ** ((f < 60 ? -30 : interp(Math.log2(f + 1), logs, gains)) / 20);
      re[k] *= g;
      im[k] *= g;
    }
    fft(re, im, 1);
    y = Float64Array.from({ length: y.length }, (_, i) => re[i] / size);
  }
  return y;
}

/** Amène l'enveloppe (12 ms) de `y` sur l'extinction visée, au plus ±12 dB. */
function decay(y) {
  const w = at(0.012);
  const env = new Float64Array(y.length);
  for (let i = 0, sum = 0; i < y.length; i++) {
    sum += y[i] ** 2 - (i >= w ? y[i - w] ** 2 : 0);
    env[i] = Math.sqrt(Math.max(0, sum) / w + 1e-12);
  }
  const top = env.reduce((m, v) => Math.max(m, v), 0);
  const gain = env.map((e, i) => Math.max(0.25, Math.min(4, (top * 10 ** (interp(i / RATE, FALL_T, FALL_DB) / 20)) / e)));
  const hann = Float64Array.from({ length: 161 }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / 160));
  const total = hann.reduce((a, v) => a + v, 0);
  return y.map((v, i) => {
    let g = 0;
    for (let j = 0; j < 161; j++) g += (gain[i - 80 + j] ?? 0) * hann[j];
    return (v * g) / total;
  });
}

/** Une courte queue, comme la résonance du cadre et de la pièce : du hasard semé, qui meurt vite. */
function ring(x) {
  let seed = 3;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const noise = () => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
  const tail = Float64Array.from({ length: at(0.25) }, (_, i) => noise() * Math.exp(-i / RATE / 0.07));
  tail.fill(0, 0, at(0.004));
  const norm = Math.sqrt(tail.reduce((a, v) => a + v * v, 0));
  return x.map((v, i) => {
    let s = 0;
    for (let j = 0; j <= i && j < tail.length; j++) s += x[i - j] * tail[j];
    return v + (0.35 * s) / norm;
  });
}

const [input, output] = process.argv.slice(2);
const bytes = fs.readFileSync(input);
const source = Float64Array.from(new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)));
const start = Math.max(0, source.findIndex((v) => Math.abs(v) > 0.25 * peak(source)) - at(0.002));
const hit = new Float64Array(LENGTH);
hit.set(source.subarray(start, start + LENGTH));
let y = equalize(decay(ring(hit)));
const [rise, fall] = [at(0.002), at(0.05)];
y = y.map((v, i) => v * Math.min(1, i / (rise - 1), (y.length - 1 - i) / (fall - 1)));
const top = peak(y);
// 4 ms de silence devant : le fondu d'entrée de garage.sh ne doit pas manger l'attaque du clac.
const out = new Float32Array(at(0.004) + y.length);
out.set(y.map((v) => (0.5 * v) / top), at(0.004));
fs.writeFileSync(output, Buffer.from(out.buffer));
