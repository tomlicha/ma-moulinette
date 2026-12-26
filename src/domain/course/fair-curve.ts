/**
 * Fait tourner un tracé d'un seul mouvement. La courbe qui passe par les points d'une carte tourne fort à chaque point et
 * presque pas entre deux : un virage se prend en plusieurs fois, le cycliste se relève au milieu. Ici le tracé est
 * rééchantillonné régulièrement puis ajusté pour que sa courbure varie le moins possible, sans s'écarter de plus de
 * `toleranceM` du tracé d'origine ni bouger ses deux bouts (place et cap : les carrefours ne changent pas).
 */
type Pt = readonly [number, number];

/** Pas du tracé rendu, en m. */
const STEP_M = 2;
/**
 * Poids de la courbure face à la fidélité au tracé : (90 m / (2π × `STEP_M`))⁶, qui efface les ondulations de courbure de
 * moins de 90 m (tant que la tolérance le permet).
 */
const LAMBDA = 1.35e5;
/** Poids d'un point tenu en place (les bouts). */
const PINNED = 1e9;
/** Raffermissement d'un point trop écarté, à chaque passe : il finit par revenir dans la tolérance. */
const STIFFEN = 2.5;

/** La distance parcourue le long de `pts`, à chacun d'eux. */
export function cumulative(pts: readonly Pt[]): number[] {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  return cum;
}

/**
 * La suite `x` la plus proche de `x0` (chaque point pesant `w`) dont les différences troisièmes, la variation de la
 * courbure, sont les plus petites : système bande symétrique `(W + LAMBDA DᵀD) x = W x0`, résolu par Cholesky.
 */
function solve(x0: readonly number[], w: readonly number[]): number[] {
  const n = x0.length;
  const d3 = [-1, 3, -3, 1];
  // `a[d][i]` : le terme (i + d, i) de la matrice, puis de son facteur.
  const a = d3.map(() => new Float64Array(n));
  a[0]!.set(w);
  for (let r = 0; r + 3 < n; r++) {
    for (let p = 0; p < 4; p++) for (let q = 0; q <= p; q++) a[p - q]![r + q]! += LAMBDA * d3[p]! * d3[q]!;
  }
  for (let j = 0; j < n; j++) {
    for (let k = Math.max(0, j - 3); k < j; k++) a[0]![j]! -= a[j - k]![k]! ** 2;
    a[0]![j] = Math.sqrt(a[0]![j]!);
    for (let i = j + 1; i <= Math.min(n - 1, j + 3); i++) {
      for (let k = Math.max(0, i - 3); k < j; k++) a[i - j]![j]! -= a[i - k]![k]! * a[j - k]![k]!;
      a[i - j]![j]! /= a[0]![j]!;
    }
  }
  const x = x0.map((v, i) => v * w[i]!);
  for (let i = 0; i < n; i++) {
    for (let k = Math.max(0, i - 3); k < i; k++) x[i]! -= a[i - k]![k]! * x[k]!;
    x[i]! /= a[0]![i]!;
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let k = i + 1; k <= Math.min(n - 1, i + 3); k++) x[i]! -= a[k - i]![i]! * x[k]!;
    x[i]! /= a[0]![i]!;
  }
  return x;
}

export function fairCurve(pts: readonly Pt[], toleranceM: number): Pt[] {
  // Le tracé rééchantillonné tous les `STEP_M` environ, les deux bouts compris.
  const cum = cumulative(pts);
  const length = cum.at(-1)!;
  const n = Math.round(length / STEP_M);
  let k = 0;
  const base = Array.from({ length: n + 1 }, (_, i): Pt => {
    const s = (i / n) * length;
    while (cum[k + 1]! < s) k++;
    const t = (s - cum[k]!) / (cum[k + 1]! - cum[k]! || 1);
    return [pts[k]![0] + (pts[k + 1]![0] - pts[k]![0]) * t, pts[k]![1] + (pts[k + 1]![1] - pts[k]![1]) * t];
  });
  // Les bouts tenus : les deux premiers points fixent la place et le cap.
  const held = (i: number) => i < 2 || i > n - 2;
  const w = base.map((_, i) => (held(i) ? PINNED : 1));
  for (;;) {
    const x = solve(base.map((p) => p[0]), w);
    const z = solve(base.map((p) => p[1]), w);
    let strayed = false;
    const out = base.map((p, i): Pt => {
      if (held(i)) return p;
      if (Math.hypot(x[i]! - p[0], z[i]! - p[1]) > toleranceM) {
        strayed = true;
        for (let j = i - 2; j <= i + 2; j++) w[j]! *= STIFFEN;
      }
      return [x[i]!, z[i]!];
    });
    if (!strayed) return out;
  }
}
