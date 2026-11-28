/**
 * Parois de roche franche d'un maillage régulier de relief, par sommet.
 *
 * Une paroi se reconnaît à ses facettes : plus de 70°, ou plus de 50° pour un mur entre deux branches de lacet (les trois
 * sommets du triangle y sont, `cut`). Décider la roche facette par facette dessinait la lisière le long des arêtes : un
 * triangle un peu moins raide que ses voisins restait en herbe, un grand triangle vert planté dans la paroi. On marque
 * donc les sommets de chaque facette raide (1) ; le matériau interpole ces valeurs dans chaque triangle et coupe à
 * mi-chemin, avec un bruit (`cliffRock`) : toute facette raide est de roche, et la lisière passe en ligne souple dans
 * les triangles voisins, au pied du mur, sans suivre leurs arêtes.
 */

/** Verticale de la normale d'une facette sous laquelle elle est une paroi : 70° ailleurs, 50° entre deux branches. */
export const WALL_NY = 0.34;
export const CUT_WALL_NY = 0.64;

/**
 * `pos` : sommets (x, y, z) d'une grille de (nx + 1) × (nz + 1), rangée par rangée ; `cut` : 1 pour un sommet du talus
 * entre deux branches. Renvoie 1 pour chaque sommet d'une facette de paroi, 0 ailleurs.
 */
export function wallVertices(pos: Float32Array, nx: number, nz: number, cut: Float32Array): Float32Array {
  const out = new Float32Array((nx + 1) * (nz + 1));
  const facet = (a: number, b: number, c: number) => {
    const ax = pos[b * 3]! - pos[a * 3]!;
    const ay = pos[b * 3 + 1]! - pos[a * 3 + 1]!;
    const az = pos[b * 3 + 2]! - pos[a * 3 + 2]!;
    const bx = pos[c * 3]! - pos[a * 3]!;
    const by = pos[c * 3 + 1]! - pos[a * 3 + 1]!;
    const bz = pos[c * 3 + 2]! - pos[a * 3 + 2]!;
    const cx = ay * bz - az * by;
    const cy = az * bx - ax * bz;
    const cz = ax * by - ay * bx;
    const ny = Math.abs(cy) / Math.hypot(cx, cy, cz);
    const limit = cut[a]! >= 1 && cut[b]! >= 1 && cut[c]! >= 1 ? CUT_WALL_NY : WALL_NY;
    if (ny < limit) out[a] = out[b] = out[c] = 1;
  };
  for (let b = 0; b < nz; b++) {
    for (let a = 0; a < nx; a++) {
      const v00 = b * (nx + 1) + a;
      const v10 = v00 + 1;
      const v01 = v00 + (nx + 1);
      const v11 = v01 + 1;
      facet(v00, v01, v10);
      facet(v10, v01, v11);
    }
  }
  return out;
}
