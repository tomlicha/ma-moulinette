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

const mod = (a: number, n: number) => ((a % n) + n) % n;

/**
 * Le même bruit, périodique en x et en z (`period` mailles) : les nœuds de la grille sont repliés, si bien que le motif
 * se raccorde bord à bord. Sert à précalculer une texture de bruit qui se répète (`noise-texture.ts`). Écrit dans `out`
 * les trois composantes de `perlinVec3` puis celle de `perlin`.
 */
export function perlinTile(x: number, y: number, z: number, period: number, out: Float32Array | number[], k = 0): void {
  const c = locate(x, y, z);
  const X0 = mod(c.X, period);
  const X1 = mod(c.X + 1, period);
  const Z0 = mod(c.Z, period);
  const Z1 = mod(c.Z + 1, period);
  const Y = c.Y;
  corners[0] = hash3(X0, Y, Z0);
  corners[1] = hash3(X1, Y, Z0);
  corners[2] = hash3(X0, Y + 1, Z0);
  corners[3] = hash3(X1, Y + 1, Z0);
  corners[4] = hash3(X0, Y, Z1);
  corners[5] = hash3(X1, Y, Z1);
  corners[6] = hash3(X0, Y + 1, Z1);
  corners[7] = hash3(X1, Y + 1, Z1);
  out[k] = component(c, corners, (h) => h & 0xff);
  out[k + 1] = component(c, corners, (h) => (h >>> 8) & 0xff);
  out[k + 2] = component(c, corners, (h) => (h >>> 16) & 0xff);
  out[k + 3] = component(c, corners, (h) => h);
}

/**
 * Une texture de bruit qui se répète : `size` × `size` texels couvrant `period` × `period` mailles de `perlinTile`, prise
 * dans le plan y = `y`. Quatre octets par texel (les trois composantes de `perlinVec3`, puis `perlin`), chacun de
 * [-1, 1] ramené à [0, 255]. Écrit les rangées `row0` à `row1` (exclue) dans `out`, pour la faire par tranches.
 */
export function bakeNoiseRows(out: Uint8Array, size: number, period: number, y: number, row0: number, row1: number): void {
  const per = size / period; // texels par maille
  const Y = Math.floor(y);
  const fy = y - Y;
  const fv = fade(fy);
  const fu = new Float64Array(per);
  const fw = new Float64Array(per);
  for (let i = 0; i < per; i++) fu[i] = fade(i / per);
  for (let i = 0; i < per; i++) fw[i] = fade(i / per);
  const h = new Uint32Array(8);
  const q = (v: number) => Math.max(0, Math.min(255, Math.round((0.982 * v * 0.5 + 0.5) * 255)));
  const g = (hash: number, x: number, yy: number, z: number) => grad(hash, x, yy, z);
  for (let row = row0; row < row1; row++) {
    const cz = Math.floor(row / per);
    const fz = (row % per) / per;
    const w = fw[row % per]!;
    const Z0 = cz % period;
    const Z1 = (cz + 1) % period;
    for (let cx = 0; cx < period; cx++) {
      const X0 = cx;
      const X1 = (cx + 1) % period;
      h[0] = hash3(X0, Y, Z0);
      h[1] = hash3(X1, Y, Z0);
      h[2] = hash3(X0, Y + 1, Z0);
      h[3] = hash3(X1, Y + 1, Z0);
      h[4] = hash3(X0, Y, Z1);
      h[5] = hash3(X1, Y, Z1);
      h[6] = hash3(X0, Y + 1, Z1);
      h[7] = hash3(X1, Y + 1, Z1);
      for (let i = 0; i < per; i++) {
        const fx = i / per;
        const u = fu[i]!;
        const k = (row * size + cx * per + i) * 4;
        for (let ch = 0; ch < 4; ch++) {
          const shift = ch * 8;
          const pick = (n: number) => (ch === 3 ? n : (n >>> shift) & 0xff);
          const a = g(pick(h[0]!), fx, fy, fz);
          const b = g(pick(h[1]!), fx - 1, fy, fz);
          const c = g(pick(h[2]!), fx, fy - 1, fz);
          const d = g(pick(h[3]!), fx - 1, fy - 1, fz);
          const e = g(pick(h[4]!), fx, fy, fz - 1);
          const f = g(pick(h[5]!), fx - 1, fy, fz - 1);
          const gg = g(pick(h[6]!), fx, fy - 1, fz - 1);
          const hh = g(pick(h[7]!), fx - 1, fy - 1, fz - 1);
          const near = (1 - fv) * (a * (1 - u) + b * u) + fv * (c * (1 - u) + d * u);
          const far = (1 - fv) * (e * (1 - u) + f * u) + fv * (gg * (1 - u) + hh * u);
          out[k + ch] = q((1 - w) * near + w * far);
        }
      }
    }
  }
}

/**
 * Un cube de bruit qui se répète dans les trois directions (`period` mailles de `perlin`, `size` texels de côté), un
 * octet par texel : le bruit de [-1, 1] ramené à [0, 255]. Écrit les tranches `z0` à `z1` (exclue), pour le faire par
 * étapes. Les parois de la roche en ont besoin : le bruit d'un plan (`bakeNoiseRows`) n'y varierait pas avec la hauteur.
 */
export function bakeCubeSlices(out: Uint8Array, size: number, period: number, z0: number, z1: number): void {
  const per = size / period;
  const ease = new Float64Array(per);
  for (let i = 0; i < per; i++) ease[i] = fade(i / per);
  const h = new Uint32Array(8);
  for (let z = z0; z < z1; z++) {
    const cz = Math.floor(z / per);
    const Z1 = (cz + 1) % period;
    const fz = (z % per) / per;
    const w = ease[z % per]!;
    for (let cy = 0; cy < period; cy++) {
      const Y1 = (cy + 1) % period;
      for (let cx = 0; cx < period; cx++) {
        const X1 = (cx + 1) % period;
        h[0] = hash3(cx, cy, cz);
        h[1] = hash3(X1, cy, cz);
        h[2] = hash3(cx, Y1, cz);
        h[3] = hash3(X1, Y1, cz);
        h[4] = hash3(cx, cy, Z1);
        h[5] = hash3(X1, cy, Z1);
        h[6] = hash3(cx, Y1, Z1);
        h[7] = hash3(X1, Y1, Z1);
        for (let iy = 0; iy < per; iy++) {
          const fy = iy / per;
          const v = ease[iy]!;
          for (let ix = 0; ix < per; ix++) {
            const fx = ix / per;
            const u = ease[ix]!;
            const near = (1 - v) * (grad(h[0]!, fx, fy, fz) * (1 - u) + grad(h[1]!, fx - 1, fy, fz) * u) + v * (grad(h[2]!, fx, fy - 1, fz) * (1 - u) + grad(h[3]!, fx - 1, fy - 1, fz) * u);
            const far = (1 - v) * (grad(h[4]!, fx, fy, fz - 1) * (1 - u) + grad(h[5]!, fx - 1, fy, fz - 1) * u) + v * (grad(h[6]!, fx, fy - 1, fz - 1) * (1 - u) + grad(h[7]!, fx - 1, fy - 1, fz - 1) * u);
            const n = 0.982 * ((1 - w) * near + w * far);
            out[(z * size + cy * per + iy) * size + cx * per + ix] = Math.max(0, Math.min(255, Math.round((n * 0.5 + 0.5) * 255)));
          }
        }
      }
    }
  }
}

