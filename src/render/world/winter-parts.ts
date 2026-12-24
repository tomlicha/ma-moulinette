import * as THREE from 'three/webgpu';
import { box, paint } from './part-shapes';

/**
 * Les formes de l'hiver. Objets de la rue (`winter-street.ts`) : `+z` la longueur, `+x` vers la chaussée, pied en y = 0.
 * Pièces des façades (`city-layout.ts`) : `+z` vers la rue.
 */

const SNOW = 0xf4f7fb;
const SLUSH = 0xc4cbd4;
const ORANGE = 0xf4791f;
const YELLOW = 0xf2b51d;
const DARK = 0x262b33;
const BLADE = 0x9aa1ab;
const GLASS = 0x2a3b4e;
const BEACON = 0xffb21f;
const BULBS = [0xff4d40, 0xffc93c, 0x4fd66b, 0x4aa8ff, 0xf77bd0];

/**
 * Un banc de neige : un long tas bas et arrondi, à la crête inégale, gris de sel à son pied. Ses normales sont lissées,
 * et ses deux bouts ont la même coupe : les pièces se suivent sans dents.
 */
export function snowbank(): THREE.BufferGeometry[] {
  /** La crête, tous les 0,75 m, en m. */
  const heights = [0.3, 0.42, 0.34, 0.5, 0.4, 0.46, 0.33, 0.41, 0.3];
  /** La coupe en travers : place en x, et part de la crête. */
  const section = [[-0.42, 0], [-0.3, 0.62], [-0.04, 1], [0.22, 0.8], [0.4, 0]] as const;
  const position: number[] = [];
  const colors: number[] = [];
  const index: number[] = [];
  const white = new THREE.Color(SNOW);
  const slush = new THREE.Color(SLUSH);
  for (const [i, h] of heights.entries()) {
    const wander = (i % 3) * 0.05 - 0.05;
    for (const [k, [x, part]] of section.entries()) {
      const foot = part === 0;
      position.push(x + (foot || i === 0 || i === heights.length - 1 ? 0 : wander), part * h, -3 + i * 0.75);
      const c = foot ? slush : white;
      colors.push(c.r, c.g, c.b);
      if (i === 0 || k === 0) continue;
      const here = i * section.length + k;
      const back = here - section.length;
      index.push(back - 1, here - 1, here, back - 1, here, back);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return [g.toNonIndexed()];
}

const wheel = (r: number, w: number, x: number, z: number) => paint(new THREE.CylinderGeometry(r, r, w, 10).rotateZ(Math.PI / 2).translate(x, r, z), DARK);

/** Le camion déneigeur : benne et cabine orange, lame en biais devant, gyrophare. */
export function plow(): THREE.BufferGeometry[] {
  const parts = [
    box(2.1, 0.3, 4.6, 0, 0.55, -0.2, DARK),
    box(2.1, 1.1, 2.6, 0, 0.85, -1.2, ORANGE),
    box(1.9, 0.18, 2.4, 0, 1.95, -1.2, SNOW),
    box(2, 1.5, 1.4, 0, 0.85, 1.0, ORANGE),
    box(2.04, 0.6, 0.9, 0, 1.6, 1.15, GLASS),
    box(1.7, 0.6, 0.6, 0, 0.85, 1.9, ORANGE),
    box(0.5, 0.18, 0.22, 0, 2.35, 1.0, BEACON),
    // La lame, un peu en biais, et son arête.
    paint(new THREE.BoxGeometry(2.2, 0.75, 0.12).rotateY(0.28).translate(0, 0.45, 2.65), YELLOW),
    paint(new THREE.BoxGeometry(2.2, 0.1, 0.16).rotateY(0.28).translate(0, 0.1, 2.65), BLADE),
  ];
  for (const z of [1.4, -1.0, -2.0]) for (const x of [-0.9, 0.9]) parts.push(wheel(0.45, 0.3, x, z));
  return parts;
}

/** La petite chenillette des trottoirs de Montréal. */
export function chenillette(): THREE.BufferGeometry[] {
  return [
    ...[-0.45, 0.45].map((x) => box(0.28, 0.45, 2, x, 0, 0, DARK)),
    box(1.1, 0.55, 1.9, 0, 0.45, 0, YELLOW),
    box(0.95, 0.85, 0.95, 0, 1.0, -0.35, YELLOW),
    box(0.99, 0.45, 0.99, 0, 1.3, -0.35, GLASS),
    box(1.0, 0.1, 1.0, 0, 1.85, -0.35, YELLOW),
    box(0.22, 0.16, 0.22, 0, 1.95, -0.35, BEACON),
    paint(new THREE.BoxGeometry(1.24, 0.5, 0.08).translate(0, 0.3, 1.2), ORANGE),
    box(0.3, 0.12, 0.3, 0, 0.45, 1.05, BLADE),
  ];
}

/** Un bonhomme de neige de jardin : deux boules, un chapeau, un nez en carotte, une écharpe. */
export function snowman(): THREE.BufferGeometry[] {
  const ball = (r: number, y: number) => paint(new THREE.IcosahedronGeometry(r, 1).translate(0, y, 0), SNOW);
  return [
    ball(0.5, 0.48),
    ball(0.33, 1.12),
    paint(new THREE.CylinderGeometry(0.19, 0.19, 0.3, 8).translate(0, 1.55, 0), DARK),
    paint(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 8).translate(0, 1.41, 0), DARK),
    paint(new THREE.ConeGeometry(0.06, 0.3, 6).rotateX(Math.PI / 2).translate(0, 1.13, 0.42), ORANGE),
    ...[-0.1, 0.1].map((x) => paint(new THREE.OctahedronGeometry(0.045, 0).translate(x, 1.23, 0.3), DARK)),
    paint(new THREE.TorusGeometry(0.27, 0.07, 3, 8).rotateX(Math.PI / 2).translate(0, 0.87, 0), 0xd8342c),
  ];
}

/** Une guirlande pendue entre ses deux bouts, au niveau de son accroche : le fil et ses ampoules. */
export function lights(): THREE.BufferGeometry[] {
  const at = (t: number): [number, number] => [(t - 0.5) * 2.32, -0.22 * Math.abs(Math.sin(t * Math.PI * 2))];
  const parts: THREE.BufferGeometry[] = [];
  const count = 11;
  for (let i = 0; i < count; i++) {
    const [x, y] = at(i / (count - 1));
    parts.push(paint(new THREE.OctahedronGeometry(0.06, 0).translate(x, y - 0.04, 0), BULBS[i % BULBS.length]!));
  }
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = at(i / 4);
    const [bx, by] = at((i + 1) / 4);
    parts.push(paint(new THREE.PlaneGeometry(Math.hypot(bx - ax, by - ay), 0.015).rotateZ(Math.atan2(by - ay, bx - ax)).translate((ax + bx) / 2, (ay + by) / 2, 0), 0x2b3a30));
  }
  return parts;
}
