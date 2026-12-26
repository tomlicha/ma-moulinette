/**
 * Arrondit les coudes d'un tracé. Les points relevés sur une carte (et quelques points de passage posés à la main)
 * donnent des cassures qu'aucune route n'a : ici, tout virage plus serré que `minRadiusM` est élargi, sans toucher au
 * reste du tracé ni à ses deux bouts. `fairCurve` fond ensuite les arcs élargis dans la route.
 */
type Pt = readonly [number, number];

/** Demi-longueur sur laquelle le rayon d'un virage se mesure, en m. */
const SPAN_M = 5;
/** Rangs de part et d'autre d'un point déplacé dont le rayon se remesure. */
const REACH_POINTS = 16;
/** Passes au plus : un coude s'ouvre en quelques dizaines ; une épingle qui résiste reste une épingle. */
const MAX_PASSES = 300;

const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Les rangs des points à `SPAN_M` en amont et en aval du point `i`. */
function span(pts: readonly Pt[], i: number): { a: number; b: number; lengthM: number } {
  let a = i;
  let b = i;
  let back = 0;
  let ahead = 0;
  while (a > 0 && back < SPAN_M) back += dist(pts[a]!, pts[--a]!);
  while (b < pts.length - 1 && ahead < SPAN_M) ahead += dist(pts[b]!, pts[++b]!);
  return { a, b, lengthM: back + ahead };
}

/** Rayon du virage au point `i`, mesuré sur les points à `SPAN_M` de part et d'autre (`Infinity` en ligne droite). */
export function bendRadius(pts: readonly Pt[], i: number): number {
  const { a, b, lengthM } = span(pts, i);
  if (a === i || b === i) return Infinity;
  const [p, q, r] = [pts[a]!, pts[i]!, pts[b]!];
  const turn = Math.atan2(r[1] - q[1], r[0] - q[0]) - Math.atan2(q[1] - p[1], q[0] - p[0]);
  const angle = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
  return angle > 1e-9 ? lengthM / 2 / angle : Infinity;
}

export function roundBends(pts: readonly Pt[], minRadiusM: number): Pt[] {
  const out = [...pts];
  const last = out.length - 1;
  // Seuls les points qui peuvent avoir changé sont remesurés : le tracé s'arrondit au chargement du jeu.
  let check: Iterable<number> = out.keys();
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const moving = new Set<number>();
    for (const i of check) {
      if (i <= 0 || i >= last || bendRadius(out, i) >= minRadiusM) continue;
      // Les voisins immédiats bougent aussi, sans quoi la cassure se reporte à côté.
      for (let j = Math.max(1, i - 2); j <= Math.min(last - 1, i + 2); j++) moving.add(j);
    }
    if (!moving.size) break;
    const next = [...moving].map((i): [number, Pt] => {
      const [p, q, r] = [out[i - 1]!, out[i]!, out[i + 1]!];
      return [i, [q[0] / 2 + (p[0] + r[0]) / 4, q[1] / 2 + (p[1] + r[1]) / 4]];
    });
    const touched = new Set<number>();
    for (const [i, point] of next) {
      out[i] = point;
      for (let j = i - REACH_POINTS; j <= i + REACH_POINTS; j++) touched.add(j);
    }
    check = touched;
  }
  return out;
}
