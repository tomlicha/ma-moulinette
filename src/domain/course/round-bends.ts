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

/** Rayon du virage au point `i`, mesuré sur les points à `SPAN_M` de part et d'autre (`Infinity` en ligne droite). */
export function bendRadius(pts: readonly Pt[], i: number): number {
  let a = i;
  let b = i;
  let back = 0;
  let ahead = 0;
  while (a > 0 && back < SPAN_M) back += dist(pts[a]!, pts[--a]!);
  while (b < pts.length - 1 && ahead < SPAN_M) ahead += dist(pts[b]!, pts[++b]!);
  if (a === i || b === i) return Infinity;
  const [p, q, r] = [pts[a]!, pts[i]!, pts[b]!];
  const turn = Math.atan2(r[1] - q[1], r[0] - q[0]) - Math.atan2(q[1] - p[1], q[0] - p[0]);
  // Sans rotation, la division par zéro donne bien `Infinity`.
  return (back + ahead) / 2 / Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
}

export function roundBends(pts: readonly Pt[], minRadiusM: number): Pt[] {
  const out = [...pts];
  const last = out.length - 1;
  if (last < 2) return out;
  // Les coordonnées et la longueur de chaque segment en tableaux à plat : `bendRadius` se remesure des milliers de fois
  // par route (l'épingle de l'Alpe en demande ~100 000) et ne doit ni allouer ni rappeler `Math.hypot` sur des segments
  // qui n'ont pas bougé. Mêmes opérations, dans le même ordre, que `bendRadius` : le résultat est identique au bit près.
  const xs = Float64Array.from(out, (p) => p[0]);
  const zs = Float64Array.from(out, (p) => p[1]);
  const seg = new Float64Array(last);
  for (let k = 0; k < last; k++) seg[k] = Math.hypot(xs[k + 1]! - xs[k]!, zs[k + 1]! - zs[k]!);
  const radiusAt = (i: number): number => {
    let a = i;
    let b = i;
    let back = 0;
    let ahead = 0;
    while (a > 0 && back < SPAN_M) back += seg[--a]!;
    while (b < last && ahead < SPAN_M) ahead += seg[b++]!;
    if (a === i || b === i) return Infinity;
    const turn = Math.atan2(zs[b]! - zs[i]!, xs[b]! - xs[i]!) - Math.atan2(zs[i]! - zs[a]!, xs[i]! - xs[a]!);
    // Sans rotation, la division par zéro donne bien `Infinity`.
    return (back + ahead) / 2 / Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
  };
  // Seuls les points qui peuvent avoir changé sont remesurés : le tracé s'arrondit en jeu, à la première utilisation de la route.
  let check: number[] = Array.from({ length: out.length }, (_, i) => i);
  const moving: number[] = [];
  const isMoving = new Uint8Array(out.length);
  // Les points à remesurer après une passe : l'union des fenêtres de `REACH_POINTS` rangs autour de chaque point déplacé,
  // comptée par différences (un passage sur le tableau, au lieu de 33 marques par point déplacé).
  const cover = new Int32Array(out.length + 1);
  const nextX = new Float64Array(out.length);
  const nextZ = new Float64Array(out.length);
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    moving.length = 0;
    for (const i of check) {
      if (i <= 0 || i >= last || radiusAt(i) >= minRadiusM) continue;
      // Les voisins immédiats bougent aussi, sans quoi la cassure se reporte à côté.
      for (let j = Math.max(1, i - 2); j <= Math.min(last - 1, i + 2); j++) {
        if (!isMoving[j]) {
          isMoving[j] = 1;
          moving.push(j);
        }
      }
    }
    if (!moving.length) break;
    // Tous les nouveaux points se calculent d'après les anciens, puis se posent d'un coup.
    for (const i of moving) {
      nextX[i] = xs[i]! / 2 + (xs[i - 1]! + xs[i + 1]!) / 4;
      nextZ[i] = zs[i]! / 2 + (zs[i - 1]! + zs[i + 1]!) / 4;
    }
    let from = last;
    let to = 0;
    for (const i of moving) {
      isMoving[i] = 0;
      xs[i] = nextX[i]!;
      zs[i] = nextZ[i]!;
      const lo = Math.max(0, i - REACH_POINTS);
      const hi = Math.min(last, i + REACH_POINTS);
      cover[lo]!++;
      cover[hi + 1]!--;
      if (lo < from) from = lo;
      if (hi > to) to = hi;
    }
    for (const i of moving) {
      seg[i - 1] = Math.hypot(xs[i]! - xs[i - 1]!, zs[i]! - zs[i - 1]!);
      seg[i] = Math.hypot(xs[i + 1]! - xs[i]!, zs[i + 1]! - zs[i]!);
    }
    check = [];
    for (let j = from, open = 0; j <= to + 1; j++) {
      open += cover[j]!;
      cover[j] = 0;
      if (open > 0 && j <= to) check.push(j);
    }
  }
  for (let i = 1; i < last; i++) out[i] = [xs[i]!, zs[i]!];
  return out;
}
