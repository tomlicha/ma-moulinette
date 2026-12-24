/**
 * Fait une boucle sans raccord d'un enregistrement : sa fin se fond dans son début sur `fade` échantillons, à puissance
 * constante. La boucle est plus courte d'autant. Les silences qu'un MP3 ajoute à ses deux bouts tombent dans `trim`.
 */
export function seamless(samples: Float32Array, fade: number, trim = 0): Float32Array<ArrayBuffer> {
  const n = samples.length - 2 * trim;
  const f = Math.max(0, Math.min(Math.floor(fade), Math.floor(n / 2)));
  const out = new Float32Array(Math.max(0, n - f));
  for (let i = 0; i < out.length; i++) {
    const head = samples[trim + i]!;
    if (i >= f) {
      out[i] = head;
      continue;
    }
    const t = ((i + 0.5) / f) * (Math.PI / 2);
    out[i] = head * Math.sin(t) + samples[trim + n - f + i]! * Math.cos(t);
  }
  return out;
}
