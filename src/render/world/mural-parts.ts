import * as THREE from 'three/webgpu';
import { paint, pane, shape } from './part-shapes';

/**
 * Quatre murales, inventées pour le jeu : de grands aplats qui se lisent de loin. Chacune remplit un carré de côté 1
 * (étiré au mur), `x` de -0,5 à 0,5, `y` de 0 à 1, à plat vers `+z` ; chaque couche passe un peu devant la précédente.
 */

/** Écart entre deux couches, en m. */
const STEP = 0.012;

type Point = readonly [number, number];

const wall = (hex: number) => pane(1, 1, 0, 0, 0, hex);
const disc = (x: number, y: number, r: number, z: number, hex: number, sides = 16) =>
  paint(new THREE.CircleGeometry(r, sides).translate(x, y, z), hex);
const ring = (x: number, y: number, r: number, thick: number, z: number, hex: number) =>
  paint(new THREE.RingGeometry(r - thick, r, 18).translate(x, y, z), hex);
/** Un trait de largeur `thick` entre deux points. */
function line([ax, ay]: Point, [bx, by]: Point, thick: number, z: number, hex: number) {
  const len = Math.hypot(bx - ax, by - ay);
  return paint(new THREE.PlaneGeometry(len + thick, thick).rotateZ(Math.atan2(by - ay, bx - ax)).translate((ax + bx) / 2, (ay + by) / 2, z), hex);
}

/** La montagne au soleil couchant. */
function mountain() {
  const parts = [wall(0x2c6e8f), pane(1, 0.3, 0, 0.45, STEP, 0xf2a35a), disc(0.17, 0.72, 0.15, 2 * STEP, 0xfbd23c)];
  parts.push(shape([[-0.5, 0], [0.5, 0], [0.5, 0.4], [0.12, 0.66], [-0.14, 0.45], [-0.3, 0.57], [-0.5, 0.42]], 3 * STEP, 0x3f7a55));
  parts.push(shape([[-0.5, 0], [0.5, 0], [0.5, 0.22], [0.2, 0.36], [-0.1, 0.2], [-0.5, 0.3]], 4 * STEP, 0x2c5940));
  for (const [x, y] of [[-0.38, 0.2], [-0.26, 0.15], [0.1, 0.14], [0.33, 0.22], [0.43, 0.17]] as const) {
    parts.push(shape([[x - 0.045, y], [x + 0.045, y], [x, y + 0.16]], 5 * STEP, 0x1f3d31));
  }
  return parts;
}

/** Trois fleurs géantes. */
function flowers() {
  const parts = [wall(0x1f5f63)];
  const bloom = (x: number, y: number, r: number, petal: number, heart: number, z: number) => {
    parts.push(line([x, 0.0175], [x, y], 0.035, z, 0x6fae57));
    parts.push(shape([[x, y * 0.35], [x + 0.14, y * 0.52], [x + 0.03, y * 0.55]], z, 0x6fae57));
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3 + x;
      parts.push(disc(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.72, z + STEP * (1 + (k % 2) / 2), petal, 12));
    }
    parts.push(disc(x, y, r * 0.75, z + 3 * STEP, heart, 12));
  };
  bloom(-0.26, 0.5, 0.11, 0xf06a7a, 0xfbd23c, STEP);
  bloom(0.25, 0.38, 0.095, 0xf7f1e3, 0xf0a93b, 2 * STEP);
  bloom(0.04, 0.76, 0.105, 0xf0a93b, 0x8d2b4a, 3 * STEP);
  return parts;
}

/** Formes et bandes. */
function shapes() {
  const parts = [wall(0xf3e9d2)];
  parts.push(shape([[-0.5, 0], [-0.14, 0], [0.5, 0.64], [0.5, 1]], STEP, 0x2f6fd0));
  parts.push(shape([[-0.14, 0], [0.16, 0], [0.5, 0.34], [0.5, 0.64]], 1.5 * STEP, 0xf0a93b));
  parts.push(shape([[-0.5, 0.55], [-0.5, 1], [-0.05, 1]], STEP, 0xd9433b));
  parts.push(disc(-0.2, 0.62, 0.17, 2 * STEP, 0x2f9a78, 20), disc(-0.2, 0.62, 0.08, 3 * STEP, 0xf3e9d2, 14));
  parts.push(paint(new THREE.CircleGeometry(0.2, 16, 0, Math.PI).translate(0.22, 0, 3 * STEP), 0x7a4a9c));
  parts.push(disc(0.26, 0.82, 0.09, 2 * STEP, 0xfbd23c));
  return parts;
}

/** Un vélo et son cycliste. */
function cyclist() {
  const ink = 0x23303c;
  const skin = 0xf2eddf;
  const parts = [wall(0xfbc93c), pane(1, 0.16, 0, 0, STEP, 0xd9433b), disc(0.02, 0.6, 0.34, STEP, 0xf6e3a1, 24)];
  const rear: Point = [-0.24, 0.3];
  const front: Point = [0.25, 0.3];
  const crank: Point = [-0.02, 0.3];
  const seat: Point = [-0.09, 0.47];
  const head: Point = [0.17, 0.48];
  for (const [x, y] of [rear, front]) parts.push(ring(x, y, 0.16, 0.028, 3 * STEP, ink));
  for (const [a, b] of [[rear, crank], [rear, seat], [seat, crank], [crank, head], [seat, head], [head, front]] as const) parts.push(line(a, b, 0.022, 4 * STEP, 0x2f6fd0));
  // Le cycliste, couché sur son guidon.
  const hip: Point = [-0.08, 0.53];
  const shoulder: Point = [0.1, 0.68];
  parts.push(line(hip, [0.03, 0.42], 0.05, 5 * STEP, ink), line([0.03, 0.42], crank, 0.04, 5 * STEP, ink));
  parts.push(line(hip, shoulder, 0.085, 6 * STEP, 0xd9433b), line(shoulder, [0.18, 0.52], 0.035, 7 * STEP, skin));
  parts.push(disc(0.16, 0.76, 0.06, 7 * STEP, skin, 14), shape([[0.095, 0.77], [0.23, 0.77], [0.2, 0.835], [0.13, 0.84]], 8 * STEP, 0x2f9a78));
  return parts;
}

const DESIGNS = [mountain, flowers, shapes, cyclist];

export function muralGeometry(design: number): THREE.BufferGeometry[] {
  return DESIGNS[design]!();
}
