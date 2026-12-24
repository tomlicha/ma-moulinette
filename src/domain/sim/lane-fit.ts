/**
 * La place voulue de chacun en travers de sa voie, d'après qui double qui : le doubleur passe à gauche de celui qu'il
 * double, sans jamais franchir la ligne centrale ; faute de place, les doublés serrent à droite, puis tous se resserrent.
 * Calcul pur. Voir docs/design/depassements.md.
 */

/** Écart entre deux coureurs côte à côte, de centre à centre, en m. */
export const PASS_STEP_M = 1.1;
/** Position la plus à gauche, en m depuis l'axe : on ne franchit jamais la ligne centrale. */
export const LEFT_LIMIT_M = -0.4;
/** Position la plus à droite, en m (la chaussée va jusqu'à −3,5 m). */
export const RIGHT_EDGE_M = -2.9;

type Links = ReadonlyMap<number, Iterable<number>>;

/** Longueur de la plus longue chaîne qui part de chaque coureur en suivant `links` (une boucle est coupée). */
function depths(ids: Iterable<number>, links: Links): (id: number) => number {
  const known = new Map<number, number>();
  const open = new Set<number>();
  const of = (id: number): number => {
    let depth = known.get(id);
    if (depth !== undefined) return depth;
    depth = 0;
    open.add(id);
    for (const next of links.get(id) ?? []) if (!open.has(next)) depth = Math.max(depth, of(next) + 1);
    open.delete(id);
    known.set(id, depth);
    return depth;
  };
  for (const id of ids) of(id);
  return of;
}

/** `base` : la place de chacun quand il ne double personne ; `passing` : pour chaque doubleur, ceux qu'il double. */
export function fitLanes(base: ReadonlyMap<number, number>, passing: ReadonlyMap<number, ReadonlySet<number>>): Map<number, number> {
  const passers = new Map<number, number[]>();
  for (const [passer, set] of passing) {
    for (const passed of set) passers.set(passed, [...(passers.get(passed) ?? []), passer]);
  }
  const below = depths(base.keys(), passing);
  const above = depths(base.keys(), passers);

  const out = new Map<number, number>();
  const open = new Set<number>();
  const place = (id: number): number => {
    const known = out.get(id);
    if (known !== undefined) return known;
    const under = below(id);
    const over = above(id);
    const step = under + over ? Math.min(PASS_STEP_M, (LEFT_LIMIT_M - RIGHT_EDGE_M) / (under + over)) : 0;
    let wanted = base.get(id)!;
    open.add(id);
    for (const passed of passing.get(id) ?? []) if (!open.has(passed)) wanted = Math.max(wanted, place(passed) + step);
    open.delete(id);
    const fitted = Math.max(RIGHT_EDGE_M + under * step, Math.min(LEFT_LIMIT_M - over * step, wanted));
    out.set(id, fitted);
    return fitted;
  };
  for (const id of base.keys()) place(id);
  return out;
}
