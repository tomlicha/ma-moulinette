/**
 * Bruit de Perlin de MaterialX (`mx_noise_float`, `mx_noise_vec3` de three/tsl), recopié en JS à l'identique : un motif
 * calculé ici, aux sommets d'un maillage, est le même que celui que le matériau dessinerait au pixel. On peut ainsi
 * sortir du matériau les octaves trop lentes pour qu'on voie la différence entre les deux.
 */

const rotl = (x: number, k: number) => ((x << k) | (x >>> (32 - k))) >>> 0;

/** `mx_hash_int(x, y, z)` : la fin du hachage de Bob Jenkins, sur trois entiers. */
function hash3(x: number, y: number, z: number): number {
  const seed = (0xdeadbeef + (3 << 2) + 13) >>> 0;
  let a = (seed + x) >>> 0;
  let b = (seed + y) >>> 0;
  let c = (seed + z) >>> 0;
  c = ((c ^ b) - rotl(b, 14)) >>> 0;
  a = ((a ^ c) - rotl(c, 11)) >>> 0;
  b = ((b ^ a) - rotl(a, 25)) >>> 0;
  c = ((c ^ b) - rotl(b, 16)) >>> 0;
  a = ((a ^ c) - rotl(c, 4)) >>> 0;
  b = ((b ^ a) - rotl(a, 14)) >>> 0;
  c = ((c ^ b) - rotl(b, 24)) >>> 0;
  return c;
}

/** `mx_gradient_float(hash, x, y, z)`. */
function grad(hash: number, x: number, y: number, z: number): number {
  const h = hash & 15;
  const u = h < 8 ? x : y;
  const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return (h & 1 ? -u : u) + (h & 2 ? -v : v);
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Les huit coins de la maille autour de (x, y, z), et les poids de l'interpolation. */
interface Cell {
  X: number;
  Y: number;
  Z: number;
  fx: number;
  fy: number;
  fz: number;
  u: number;
  v: number;
  w: number;
}
const cell: Cell = { X: 0, Y: 0, Z: 0, fx: 0, fy: 0, fz: 0, u: 0, v: 0, w: 0 };

function locate(x: number, y: number, z: number): Cell {
  cell.X = Math.floor(x);
  cell.Y = Math.floor(y);
  cell.Z = Math.floor(z);
  cell.fx = x - cell.X;
  cell.fy = y - cell.Y;
  cell.fz = z - cell.Z;
  cell.u = fade(cell.fx);
  cell.v = fade(cell.fy);
  cell.w = fade(cell.fz);
  return cell;
}

/** Une composante du bruit : `pick` tire, du hachage d'un coin, la valeur qui sert au gradient (0 à 2^32 - 1). */
function component(c: Cell, hashes: readonly number[], pick: (h: number) => number): number {
  const { fx, fy, fz, u, v, w } = c;
  const g = (k: number, dx: number, dy: number, dz: number) => grad(pick(hashes[k]!), fx - dx, fy - dy, fz - dz);
  const lerp2 = (a: number, b: number, cc: number, d: number) => (1 - v) * (a * (1 - u) + b * u) + v * (cc * (1 - u) + d * u);
  const r =
    (1 - w) * lerp2(g(0, 0, 0, 0), g(1, 1, 0, 0), g(2, 0, 1, 0), g(3, 1, 1, 0)) +
    w * lerp2(g(4, 0, 0, 1), g(5, 1, 0, 1), g(6, 0, 1, 1), g(7, 1, 1, 1));
  return 0.982 * r;
}

const corners = new Array<number>(8);

function hashCorners(c: Cell) {
  const { X, Y, Z } = c;
  corners[0] = hash3(X, Y, Z);
  corners[1] = hash3(X + 1, Y, Z);
  corners[2] = hash3(X, Y + 1, Z);
  corners[3] = hash3(X + 1, Y + 1, Z);
  corners[4] = hash3(X, Y, Z + 1);
  corners[5] = hash3(X + 1, Y, Z + 1);
  corners[6] = hash3(X, Y + 1, Z + 1);
  corners[7] = hash3(X + 1, Y + 1, Z + 1);
  return corners;
}

/** `mx_noise_float(vec3(x, y, z))`, à peu près dans [-1, 1]. */
export function perlin(x: number, y: number, z: number): number {
  const c = locate(x, y, z);
  return component(c, hashCorners(c), (h) => h);
}

/** `mx_noise_vec3(vec3(x, y, z))` : trois bruits indépendants, écrits dans `out`. */
export function perlinVec3(x: number, y: number, z: number, out: [number, number, number]): [number, number, number] {
  const c = locate(x, y, z);
  const h = hashCorners(c);
  out[0] = component(c, h, (k) => k & 0xff);
  out[1] = component(c, h, (k) => (k >>> 8) & 0xff);
  out[2] = component(c, h, (k) => (k >>> 16) & 0xff);
  return out;
}
