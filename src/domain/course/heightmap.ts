/**
 * Relief réel d'un monde : une grille régulière d'altitudes mesurées (x vers l'est, z vers le sud, en m, dans les
 * coordonnées du monde). Fonctions pures : le rendu y lit le sol loin des routes.
 */
export interface Heightmap {
  /** Coin nord-ouest de la grille (premier échantillon). */
  x0: number;
  z0: number;
  /** Pas de la grille, en m. */
  cellM: number;
  cols: number;
  rows: number;
  /** Altitudes en m, rangée par rangée du nord au sud, d'ouest en est. */
  alts: ArrayLike<number>;
}

/** Vrai si (x, z) est dans la grille. */
export function covers(h: Heightmap, x: number, z: number): boolean {
  const fx = (x - h.x0) / h.cellM;
  const fz = (z - h.z0) / h.cellM;
  return fx >= 0 && fz >= 0 && fx <= h.cols - 1 && fz <= h.rows - 1;
}

/** Altitude en (x, z), interpolée entre les quatre échantillons voisins ; au-delà du bord, celle du bord. */
export function heightAt(h: Heightmap, x: number, z: number): number {
  const fx = Math.min(Math.max((x - h.x0) / h.cellM, 0), h.cols - 1.000001);
  const fz = Math.min(Math.max((z - h.z0) / h.cellM, 0), h.rows - 1.000001);
  const c = Math.floor(fx);
  const r = Math.floor(fz);
  const u = fx - c;
  const v = fz - r;
  const w = h.cols;
  const a = h.alts[r * w + c]!;
  const b = h.alts[r * w + c + 1]!;
  const cc = h.alts[(r + 1) * w + c]!;
  const d = h.alts[(r + 1) * w + c + 1]!;
  return a + (b - a) * u + (cc - a) * v + (a - b - cc + d) * u * v;
}

/** Plus basse altitude de la grille. */
export function lowest(h: Heightmap): number {
  let m = Infinity;
  for (let i = 0; i < h.alts.length; i++) m = Math.min(m, h.alts[i]!);
  return m;
}

/**
 * Relief en plusieurs grilles, de la plus fine à la plus grossière : en (x, z), la plus fine qui le couvre. Au bord
 * d'une grille fine, on passe à la suivante en fondu sur `blendM` m, sans marche.
 */
export function layeredHeightAt(maps: readonly Heightmap[], x: number, z: number, blendM = 400): number {
  let alt = heightAt(maps[maps.length - 1]!, x, z);
  for (let i = maps.length - 2; i >= 0; i--) {
    const h = maps[i]!;
    const inside = Math.min(x - h.x0, h.x0 + (h.cols - 1) * h.cellM - x, z - h.z0, h.z0 + (h.rows - 1) * h.cellM - z);
    if (inside <= 0) continue;
    const k = Math.min(1, inside / blendM);
    alt = alt + (heightAt(h, x, z) - alt) * k * k * (3 - 2 * k);
  }
  return alt;
}
