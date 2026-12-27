/** Les matières premières du son de la route : des bruits en boucle, sans raccord audible. Fonctions pures. */

/** Hasard rejouable : la même boucle à chaque visite. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ramène un signal à une valeur efficace de `rms`, crête bornée à 1. */
function levelled(x: Float32Array, rms: number): Float32Array {
  let sum = 0;
  for (const v of x) sum += v * v;
  const k = sum > 0 ? rms / Math.sqrt(sum / x.length) : 0;
  for (let i = 0; i < x.length; i++) x[i] = Math.min(1, Math.max(-1, x[i]! * k));
  return x;
}

/** Bruit rose de `n` échantillons (filtre de Paul Kellet), dont la fin se fond dans le début. */
export function pinkLoop(n: number, rand: () => number): Float32Array {
  const fade = Math.floor(n / 8);
  const raw = new Float32Array(n + fade);
  let [b0, b1, b2] = [0, 0, 0];
  for (let i = -2000; i < raw.length; i++) {
    const w = rand() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    if (i >= 0) raw[i] = b0 + b1 + b2 + w * 0.1848;
  }
  const out = raw.slice(0, n);
  for (let i = 0; i < fade; i++) {
    // Fondu à puissance constante : les deux bouts sont sans rapport.
    const t = ((i / fade) * Math.PI) / 2;
    out[i] = raw[i]! * Math.sin(t) + raw[n + i]! * Math.cos(t);
  }
  return levelled(out, 0.2);
}

/** L'équilibre du pneu, choisi à l'écoute (Tom, 27 décembre 2026) : [Hz, dB]. Autour de 1 kHz, peu de graves, peu d'aigus. */
const TYRE_BALANCE: readonly (readonly [number, number])[] = [
  [100, -21.3], [141, -18.7], [200, -15.8], [283, -14.4], [317, -8.9], [400, -8.1], [504, -6], [635, -5.1], [800, -6.2],
  [1008, -3.6], [1131, -5.8], [1425, -7.2], [1796, -11.7], [2263, -15.9], [3200, -19.1], [4032, -21.8], [5080, -23.1],
  [6400, -29.5], [8063, -26.3], [10159, -29.2], [12800, -30.9], [14368, -42],
];
const TYRE_TOP_HZ = 16_000;
/** Le grain : le niveau frémit au hasard, entre 20 et 200 fois par seconde. */
const GRAIN = { fromHz: 20, toHz: 200, depth: 0.236 };

/** L'amplitude voulue à `hz`, entre deux points de l'équilibre (en octaves). */
function tyreAt(hz: number): number {
  if (hz > TYRE_TOP_HZ) return 0;
  const above = TYRE_BALANCE.findIndex(([f]) => f >= hz);
  const [f1, d1] = TYRE_BALANCE.at(above)!;
  const [f0, d0] = TYRE_BALANCE[above > 0 ? above - 1 : above < 0 ? TYRE_BALANCE.length - 1 : 0]!;
  const t = above > 0 ? Math.log(hz / f0) / Math.log(f1 / f0) : 0;
  const db = above === 0 ? d1 : above < 0 ? d0 : d0 + t * (d1 - d0);
  return 10 ** (db / 20) * Math.min(1, Math.max(0, (hz - 60) / 60)); // rien sous 60 Hz : ce serait du vent
}

/** Transformée de Fourier inverse en place (sans le facteur 1/n), `n` puissance de 2. */
function inverseFft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    for (let k = 0; k < half; k++) {
      const c = Math.cos((2 * Math.PI * k) / len);
      const s = Math.sin((2 * Math.PI * k) / len);
      for (let p = k; p < n; p += len) {
        const q = p + half;
        const tr = re[q]! * c - im[q]! * s;
        const ti = re[q]! * s + im[q]! * c;
        re[q] = re[p]! - tr;
        im[q] = im[p]! - ti;
        re[p] = re[p]! + tr;
        im[p] = im[p]! + ti;
      }
    }
  }
}

/**
 * Deux bruits à phases au hasard, de spectres `a(hz)` et `b(hz)`, qui se répètent exactement au bout de `n` échantillons.
 * Une seule transformée pour les deux : l'un sort en partie réelle, l'autre en partie imaginaire.
 */
function shapedPair(n: number, rate: number, a: (hz: number) => number, b: (hz: number) => number, rand: () => number): [Float64Array, Float64Array] {
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let k = 1; k < n / 2; k++) {
    const hz = (k * rate) / n;
    const [u, v] = [a(hz), b(hz)];
    const p = u ? 2 * Math.PI * rand() : 0;
    const q = v ? 2 * Math.PI * rand() : 0;
    const [ur, ui, vr, vi] = [u * Math.cos(p), u * Math.sin(p), v * Math.cos(q), v * Math.sin(q)];
    re[k] = ur - vi;
    im[k] = ui + vr;
    re[n - k] = ur + vi;
    im[n - k] = vr - ui;
  }
  inverseFft(re, im);
  return [re, im];
}

/** Le pneu sur la route : une boucle calculée d'au moins `atLeast` échantillons (puissance de 2), sans raccord. */
export function tyreLoop(atLeast: number, rate: number, rand: () => number): Float32Array {
  const n = 2 ** Math.ceil(Math.log2(atLeast));
  const [tone, grain] = shapedPair(n, rate, tyreAt, (hz) => (hz >= GRAIN.fromHz && hz <= GRAIN.toHz ? 1 : 0), rand);
  const spread = Math.sqrt(grain.reduce((a, v) => a + v * v, 0) / n) || 1;
  return levelled(Float32Array.from(tone, (v, i) => v * Math.exp((GRAIN.depth * grain[i]!) / spread)), 0.1);
}

/**
 * Des chocs semés le long d'une boucle : `everyS` en moyenne, à `jitter` près (0 : réguliers, 1 : n'importe où), chacun un
 * éclat de bruit qui s'éteint en `decayS`. Un choc qui dépasse la fin continue au début.
 */
export function knockLoop(n: number, rate: number, o: { everyS: number; jitter: number; decayS: number }, rand: () => number): Float32Array {
  const out = new Float32Array(n);
  const count = Math.max(1, Math.round(n / rate / o.everyS));
  const span = Math.min(n, Math.ceil(o.decayS * rate * 6));
  for (let k = 0; k < count; k++) {
    const at = Math.floor(((k + (rand() - 0.5) * o.jitter + 1) / count) * n);
    const force = 0.25 + 0.75 * rand() ** 2;
    for (let i = 0; i < span; i++) {
      const j = (at + i) % n;
      out[j] = out[j]! + (rand() * 2 - 1) * force * Math.exp(-i / (o.decayS * rate));
    }
  }
  return levelled(out, 0.12);
}
