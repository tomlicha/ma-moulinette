/**
 * Fait tourner un tracé d'un seul mouvement. La courbe qui passe par les points d'une carte tourne fort à chaque point et
 * presque pas entre deux : un virage se prend en plusieurs fois, le cycliste se relève au milieu. Ici le tracé est
 * rééchantillonné régulièrement puis ajusté pour que sa courbure varie le moins possible, sans s'écarter de plus de
 * `toleranceM` du tracé d'origine ni bouger ses deux bouts (place et cap : les carrefours ne changent pas).
 */
type Pt = readonly [number, number];

/** Pas du tracé rendu, en m. */
const STEP_M = 2;
/** Ondulations de courbure plus courtes que cela, en m, effacées (tant que la tolérance le permet). */
const WAVE_M = 90;
/** Poids d'un point tenu en place (les bouts). */
const PINNED = 1e9;
/** Passes au plus, et raffermissement d'un point trop écarté à chaque passe. */
const MAX_PASSES = 24;
const STIFFEN = 2.5;

/** `pts` rééchantillonné tous les `stepM` environ, les deux bouts compris. */
function resample(pts: readonly Pt[], stepM: number): Pt[] {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  const length = cum[cum.length - 1]!;
  const n = Math.max(1, Math.round(length / stepM));
  const out: Pt[] = [pts[0]!];
  let k = 0;
  for (let i = 1; i < n; i++) {
    const s = (i / n) * length;
    while (cum[k + 1]! < s) k++;
    const span = cum[k + 1]! - cum[k]!;
    const t = span > 0 ? (s - cum[k]!) / span : 0;
    out.push([pts[k]![0] + (pts[k + 1]![0] - pts[k]![0]) * t, pts[k]![1] + (pts[k + 1]![1] - pts[k]![1]) * t]);
  }
  out.push(pts[pts.length - 1]!);
  return out;
}

/**
 * La suite `x` la plus proche de `x0` (chaque point pesant `w`) dont les différences troisièmes, la variation de la
 * courbure, sont les plus petites : système bande symétrique `(W + λ DᵀD) x = W x0`, résolu par Cholesky.
 */
function solve(x0: readonly number[], w: readonly number[], lambda: number): number[] {
  const n = x0.length;
  // `a[d][i]` : le terme (i + d, i) de la matrice, puis de son facteur.
  const a = [new Float64Array(n), new Float64Array(n), new Float64Array(n), new Float64Array(n)];
  for (let i = 0; i < n; i++) a[0]![i] = w[i]!;
  const d3 = [-1, 3, -3, 1];
  for (let r = 0; r + 3 < n; r++) {
    for (let p = 0; p < 4; p++) for (let q = 0; q <= p; q++) a[p - q]![r + q]! += lambda * d3[p]! * d3[q]!;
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
  const base = resample(pts, STEP_M);
  const n = base.length;
  if (n < 6) return base;
  const lambda = (WAVE_M / (2 * Math.PI * STEP_M)) ** 6;
  // Les bouts tenus : les deux premiers points fixent la place et le cap.
  const w = base.map((_, i) => (i < 2 || i > n - 3 ? PINNED : 1));
  // Résolu en écarts au premier point : les coordonnées d'un monde sont grandes, leurs différences troisièmes petites.
  const [ox, oz] = base[0]!;
  const x0 = base.map((p) => p[0] - ox);
  const z0 = base.map((p) => p[1] - oz);
  let x = x0;
  let z = z0;
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    x = solve(x0, w, lambda);
    z = solve(z0, w, lambda);
    let strayed = false;
    for (let i = 2; i < n - 2; i++) {
      if (Math.hypot(x[i]! - x0[i]!, z[i]! - z0[i]!) <= toleranceM) continue;
      strayed = true;
      for (let j = Math.max(2, i - 2); j <= Math.min(n - 3, i + 2); j++) w[j]! *= j === i ? STIFFEN : Math.sqrt(STIFFEN);
    }
    if (!strayed) break;
  }
  return base.map((_, i): Pt => (i < 2 || i > n - 3 ? base[i]! : [x[i]! + ox, z[i]! + oz]));
}
