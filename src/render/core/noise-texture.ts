import * as THREE from 'three/webgpu';
import { texture, texture3D, vec2 } from 'three/tsl';
import type Node from 'three/src/nodes/core/Node.js';
import type { Steps } from '../../shared/util/background';
import { bakeCubeSlices, bakeNoiseRows } from './perlin';

/**
 * Bruit de Perlin précalculé dans une texture qui se répète, lu au pixel par le sol et la route à la place de
 * `mx_noise_float` / `mx_noise_vec3`. Ces bruits calculés sur place coûtaient le tiers de l'image sur un GPU intégré
 * (banc de la sortie, Intel UHD 630 : ~10 ms sur 31) ; une lecture de texture filtrée coûte presque rien, et ses
 * niveaux réduits (mipmaps) adoucissent au loin le grésil qu'un bruit calculé au pixel y laissait.
 *
 * Même bruit (`perlinTile`, la copie de MaterialX repliée sur `NOISE_PERIOD` mailles), mais en deux dimensions : dans le
 * plan (x, z) du sol au lieu de l'espace. Le motif se répète toutes les `NOISE_PERIOD` mailles (64 × 45 m pour les
 * bosses des prés, 2,9 km).
 */
export const NOISE_SIZE = 512;
export const NOISE_PERIOD = 64;
/** Plan de coupe du bruit 3D : hors des nœuds de la grille, où un bruit de gradient s'annule. */
const SLICE_Y = 0.37;
/** Rangées par étape : 2 à 4 ms chacune (9 ms avec 32, et 29 ms la première fois, avant que le moteur n'ait optimisé le calcul). */
const ROWS_PER_STEP = 8;

const data = new Uint8Array(NOISE_SIZE * NOISE_SIZE * 4);
const map = new THREE.DataTexture(data, NOISE_SIZE, NOISE_SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
map.wrapS = map.wrapT = THREE.RepeatWrapping;
map.magFilter = THREE.LinearFilter;
map.minFilter = THREE.LinearMipmapLinearFilter;
map.generateMipmaps = true;
map.colorSpace = THREE.NoColorSpace;

/**
 * Le même bruit en trois dimensions, pour les parois de la roche (une texture de plan n'y varierait pas avec la hauteur) :
 * un octet par texel, quatre texels par maille, 16 mailles de période.
 */
export const CUBE_SIZE = 64;
export const CUBE_PERIOD = 16;
const CUBE_SLICES_PER_STEP = 2;
const cubeData = new Uint8Array(CUBE_SIZE ** 3);
const cube = new THREE.Data3DTexture(cubeData, CUBE_SIZE, CUBE_SIZE, CUBE_SIZE);
cube.format = THREE.RedFormat;
cube.type = THREE.UnsignedByteType;
cube.wrapS = cube.wrapT = cube.wrapR = THREE.RepeatWrapping;
cube.magFilter = cube.minFilter = THREE.LinearFilter;
cube.generateMipmaps = false;
cube.colorSpace = THREE.NoColorSpace;
let baked = false;

/** Calcule la texture, par tranches (une seule fois pour toute la page). À dérouler avant la première image. */
export function* bakeNoise(): Steps {
  if (baked) return;
  for (let row = 0; row < NOISE_SIZE; row += ROWS_PER_STEP) {
    bakeNoiseRows(data, NOISE_SIZE, NOISE_PERIOD, SLICE_Y, row, Math.min(NOISE_SIZE, row + ROWS_PER_STEP));
    yield;
  }
  for (let z = 0; z < CUBE_SIZE; z += CUBE_SLICES_PER_STEP) {
    bakeCubeSlices(cubeData, CUBE_SIZE, CUBE_PERIOD, z, z + CUBE_SLICES_PER_STEP);
    yield;
  }
  baked = true;
  map.needsUpdate = true;
  cube.needsUpdate = true;
}

/**
 * Le bruit au point `xz`, en mailles (comme l'argument de `mx_noise_*`) : `xyz` les trois composantes de
 * `mx_noise_vec3`, `w` une quatrième, indépendante, comme `mx_noise_float` ; chacune dans [-1, 1].
 * Pas de `texture()` dans une branche `If` : WebGPU n'y permet pas la lecture filtrée.
 */
export function tiledNoise(xz: Node<'vec2'>) {
  return texture(map, vec2(xz).div(NOISE_PERIOD)).mul(2).sub(1);
}

/**
 * `mx_noise_float` au point `p` (en mailles), lu dans le cube précalculé, dans [-1, 1]. `offset` décale le point : deux
 * bruits à la même échelle ne sont pas le même. Pas de lecture dans une branche `If` (voir `tiledNoise`).
 */
export function cubeNoise(p: Node<'vec3'>, offset = 0) {
  return texture3D(cube, p.add(offset).div(CUBE_PERIOD)).r.mul(2).sub(1);
}
