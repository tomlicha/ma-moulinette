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
