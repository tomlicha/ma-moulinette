import * as THREE from 'three/webgpu';
import { drain, type Steps } from '../../shared/util/background';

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

/**
 * Range à la fin de l'index de `g` les triangles qui peuvent montrer de la roche ou son éboulis : ceux d'une vraie
 * montagne (attribut `wild`) dont un sommet porte une marque de paroi (`wall` au-dessus de `wallMin`) ou est plus raide
 * que `freeNy` (verticale de sa normale). Sur tous les autres, le matériau à roche rendrait exactement le pré : placés
 * devant, ils se dessinent sans lui. Pose deux groupes quand il y a des deux, 0 sans roche et 1 avec.
 *
 * Renvoie le nombre d'indices sans roche, ceux du début.
 */
export function groupByRock(g: THREE.BufferGeometry, freeNy: number, wallMin: number): number {
  return drain(groupByRockSteps(g, freeNy, wallMin));
}

/** Triangles jugés entre deux pauses (quelque 3 ms) : le relief lointain en compte des centaines de milliers. */
const TRIANGLES_PER_SLICE = 16_384;

/** `groupByRock` par étapes : le relief lointain d'une sortie se parcourt sans figer la page. */
export function* groupByRockSteps(g: THREE.BufferGeometry, freeNy: number, wallMin: number): Steps<number> {
  const index = g.getIndex()!;
  const wild = g.getAttribute('wild');
  const wall = g.getAttribute('wall');
  const normal = g.getAttribute('normal');
  // Deux tampons d'index à la taille de l'index : pousser des centaines de milliers de nombres dans des tableaux, puis les
  // recopier d'un bloc dans le tampon trié, coûtait la tranche la plus longue du relief lointain (40 ms).
  const bare = new Uint32Array(index.count);
  const rock = new Uint32Array(index.count);
  let nBare = 0;
  let nRock = 0;
  // Entre ses sommets, la normale interpolée n'est jamais plus raide que le plus raide d'entre eux, la marque de paroi
  // jamais plus forte que la plus forte : les trois sommets suffisent à juger le triangle.
  const rocky = (v: number) => wall.getX(v) > wallMin || normal.getY(v) < freeNy;
  for (let t = 0; t < index.count; t += 3) {
    if (t % (3 * TRIANGLES_PER_SLICE) === 3 * TRIANGLES_PER_SLICE - 3) yield;
    const a = index.getX(t);
    const b = index.getX(t + 1);
    const c = index.getX(t + 2);
    const real = wild.getX(a) > 0 || wild.getX(b) > 0 || wild.getX(c) > 0;
    if (real && (rocky(a) || rocky(b) || rocky(c))) {
      rock[nRock++] = a;
      rock[nRock++] = b;
      rock[nRock++] = c;
    } else {
      bare[nBare++] = a;
      bare[nBare++] = b;
      bare[nBare++] = c;
    }
  }
  if (nBare && nRock) {
    const sorted = new Uint32Array(nBare + nRock);
    sorted.set(bare.subarray(0, nBare));
    sorted.set(rock.subarray(0, nRock), nBare);
    g.setIndex(new THREE.BufferAttribute(sorted, 1));
    g.addGroup(0, nBare, 0);
    g.addGroup(nBare, nRock, 1);
  }
  return nBare;
}

/** Verticale de la normale d'une facette sous laquelle elle est une paroi : 70° ailleurs, 50° entre deux branches. */
export const WALL_NY = 0.34;
export const CUT_WALL_NY = 0.64;

/**
 * `pos` : sommets (x, y, z) d'une grille de (nx + 1) × (nz + 1), rangée par rangée ; `cut` : 1 pour un sommet du talus
 * entre deux branches. Renvoie 1 pour chaque sommet d'une facette de paroi, 0 ailleurs.
 */
export function wallVertices(pos: Float32Array, nx: number, nz: number, cut: Float32Array): Float32Array {
  return drain(wallVerticesSteps(pos, nx, nz, cut));
}

/** Facettes jugées entre deux pauses : le relief lointain en compte plus de 140 000, une quinzaine de ms d'un bloc. */
const FACETS_PER_SLICE = 16_384;

/** `wallVertices` par étapes, une pause toutes les quelques rangées de mailles. */
export function* wallVerticesSteps(pos: Float32Array, nx: number, nz: number, cut: Float32Array): Steps<Float32Array> {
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
  const rows = Math.max(1, Math.floor(FACETS_PER_SLICE / (2 * nx)));
  for (let b = 0; b < nz; b++) {
    if (b % rows === rows - 1) yield;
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
