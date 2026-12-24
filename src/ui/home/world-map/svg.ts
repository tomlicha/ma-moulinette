/** Petits outils d'écriture du SVG de la carte des parcours. */

/** Une décimale suffit à l'écran, et garde le dessin court. */
export const n = (v: number) => Math.round(v * 10) / 10;

export const pathOf = (pts: readonly (readonly [number, number])[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${n(p[0])} ${n(p[1])}`).join(' ');

/** Le point du tracé le plus proche de (x, y). */
export const closest = (pts: readonly [number, number][], x: number, y: number): [number, number] =>
  pts.reduce((m, p) => ((p[0] - x) ** 2 + (p[1] - y) ** 2 < (m[0] - x) ** 2 + (m[1] - y) ** 2 ? p : m));

/** Hasard à graine fixe : le même décor à chaque dessin. */
export function seeded(seed = 11): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
