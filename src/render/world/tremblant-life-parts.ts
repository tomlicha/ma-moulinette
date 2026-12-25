import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, paint } from './part-shapes';
import { streetGeometry } from './street-parts';
import type { LifePart } from './tremblant-spots';

/**
 * La forme de chaque objet de la rue de Mont-Tremblant (`tremblant-spots.ts`) : `+z` sa longueur, `+x` sa face (vers la
 * chaussée), pied en y = 0. Les sommets blancs prennent la couleur de l'instance (la boîte aux lettres).
 */

const WOOD = 0xa9713f;
const WOOD_DARK = 0x6d5139;
const BARK = 0x5b4330;
const CUT = 0xd9b27c;
const SHADE = 0x2e2118;
const ROOF = 0x7a3a2c;
const IRON = 0x3d444f;
const TYRE = 0x20242c;
const FIR = 0x2f6b4a;
const RED = 0xd23a2e;
const YELLOW = 0xf2c230;
const BLUE = 0x2f6fd0;
const TEAL = 0x2f9a78;

/** Un petit sapin en pot, et quatre boules rouges. */
function firpot(): THREE.BufferGeometry[] {
  const parts = [box(0.55, 0.32, 0.55, 0, 0, 0, WOOD_DARK)];
  for (const [r, h, y] of [[0.36, 0.6, 0.6], [0.27, 0.52, 0.92]] as const) parts.push(paint(new THREE.ConeGeometry(r, h, 7).translate(0, y, 0), FIR));
  for (const [x, y, z] of [[0.28, 0.45, 0.08], [-0.05, 0.6, 0.3], [0.2, 0.82, -0.1], [0.1, 1.0, 0.1]] as const) parts.push(box(0.07, 0.07, 0.07, x, y, z, RED));
  return parts;
}

/** Deux poteaux et deux lisses de bois, où s'appuient des paires de skis et deux planches. */
function skirack(): THREE.BufferGeometry[] {
  const parts = [box(0.07, 0.07, 2.3, -0.1, 0.55, 0, WOOD), box(0.07, 0.07, 2.3, -0.1, 1.05, 0, WOOD)];
  for (const z of [-1.12, 1.12]) parts.push(box(0.12, 1.2, 0.12, -0.1, 0, z, WOOD_DARK));
  /** Une latte debout, à peine appuyée contre la lisse, sa spatule au bout. */
  const plank = (w: number, h: number, z: number, hex: number) => {
    parts.push(paint(new THREE.BoxGeometry(0.035, h, w).translate(0, h / 2, 0).rotateZ(0.1).translate(0.09, 0, z), hex));
    parts.push(paint(new THREE.BoxGeometry(0.035, 0.14, w * 0.8).translate(0, h + 0.05, 0).rotateZ(0.1).translate(0.075, 0, z), TYRE));
  };
  for (const [k, hex] of [RED, YELLOW, BLUE, TEAL].entries()) for (const d of [-0.07, 0.07]) plank(0.085, 1.65 - (k % 2) * 0.15, -0.9 + k * 0.34 + d, hex);
  plank(0.27, 1.45, 0.52, TYRE);
  plank(0.27, 1.4, 0.88, RED);
  return parts;
}

/** Un support de bois et trois vélos de route, pendus par la selle. */
function bikerack(): THREE.BufferGeometry[] {
  const parts = [box(0.08, 0.08, 2.3, -0.12, 0.92, 0, WOOD)];
  for (const z of [-1.12, 1.12]) parts.push(box(0.12, 1.0, 0.12, -0.12, 0, z, WOOD_DARK), box(0.7, 0.06, 0.12, -0.12, 0, z, WOOD_DARK));
  for (const [k, hex] of [RED, BLUE, YELLOW].entries()) {
    const z = -0.65 + k * 0.65;
    for (const x of [-0.6, 0.36]) parts.push(paint(new THREE.TorusGeometry(0.31, 0.022, 3, 9).translate(x, 0.34, z), TYRE));
    // Le cadre : deux triangles (tube horizontal, diagonal, de selle), la fourche, la selle et le cintre.
    const tube = (x1: number, y1: number, x2: number, y2: number) =>
      parts.push(paint(new THREE.BoxGeometry(Math.hypot(x2 - x1, y2 - y1), 0.035, 0.035).rotateZ(Math.atan2(y2 - y1, x2 - x1)).translate((x1 + x2) / 2, (y1 + y2) / 2, z), hex));
    tube(-0.6, 0.34, -0.2, 0.34);
    tube(-0.2, 0.34, -0.28, 0.82);
    tube(-0.6, 0.34, -0.26, 0.72);
    tube(-0.27, 0.76, 0.2, 0.76);
    tube(-0.2, 0.34, 0.22, 0.72);
    tube(0.36, 0.34, 0.18, 0.86);
    parts.push(box(0.2, 0.04, 0.07, -0.3, 0.84, z, IRON), box(0.05, 0.05, 0.3, 0.2, 0.87, z, TYRE));
  }
  return parts;
}

/** La boîte aux lettres des campagnes : un poteau de bois, la boîte au dos rond (sa couleur), son drapeau rouge. */
function ruralbox(): THREE.BufferGeometry[] {
  return [
    box(0.1, 1.0, 0.1, -0.05, 0, 0, WOOD_DARK),
    box(0.48, 0.06, 0.14, 0.02, 0.98, 0, WOOD),
    box(0.52, 0.14, 0.26, 0.04, 1.04, 0),
    paint(new THREE.CylinderGeometry(0.13, 0.13, 0.52, 8, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).rotateY(Math.PI / 2).translate(0.04, 1.18, 0), 0xffffff),
    box(0.03, 0.26, 0.02, -0.08, 1.18, 0.145, RED),
    box(0.12, 0.09, 0.02, -0.02, 1.35, 0.145, RED),
  ];
}

/** Ce qui est à l'abri : des normales couchées, où la neige ne tient pas. */
function sheltered(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const normal = g.getAttribute('normal');
  for (let i = 0; i < normal.count; i++) normal.setY(i, 0);
  g.normalizeNormals();
  return g;
}

/** Une corde de bois : des bûches empilées, leur coupe vers la route, sous un petit toit penché. */
function woodpile(): THREE.BufferGeometry[] {
  // Un fond sombre : on ne voit pas le jour entre les bûches.
  const parts: THREE.BufferGeometry[] = [box(0.1, 0.68, 2.18, -0.12, 0, 0, SHADE)];
  const R = 0.135;
  for (let row = 0; row < 3; row++) {
    for (let k = 0; k < 8 - (row % 2); k++) {
      const y = R + row * R * 1.75;
      const z = -0.95 + k * 0.27 + (row % 2) * 0.135;
      parts.push(paint(new THREE.CylinderGeometry(R, R, 0.6, 6, 1, true).rotateZ(Math.PI / 2).translate(0, y, z), (row + k) % 3 ? BARK : WOOD_DARK));
      parts.push(paint(new THREE.CircleGeometry(R * 0.92, 6).rotateY(Math.PI / 2).translate(0.3, y, z), CUT));
    }
  }
  for (const z of [-1.18, 1.18]) parts.push(box(0.1, 1.12, 0.1, 0, 0, z, WOOD_DARK));
  for (const part of parts) sheltered(part);
  parts.push(paint(new THREE.BoxGeometry(0.95, 0.07, 2.6).rotateZ(-0.16).translate(0.02, 1.16, 0), ROOF));
  return parts;
}

/** La coque d'un canot retourné : la quille en haut, les pointes un peu plus basses. */
function hull(x: number, y: number, hex: number): THREE.BufferGeometry {
  const N = 8;
  const pos: number[] = [];
  const ring = (k: number): [number, number, number][] => {
    const t = k / N;
    const swell = Math.sin(Math.PI * t) ** 0.55;
    const w = 0.03 + 0.4 * swell;
    const h = 0.14 + 0.18 * swell;
    const low = y - 0.1 * (1 - swell);
    const z = (t - 0.5) * 4.2;
    return [
      [x - w, low, z],
      [x - w * 0.72, low + h * 0.78, z],
      [x, low + h, z],
      [x + w * 0.72, low + h * 0.78, z],
      [x + w, low, z],
    ];
  };
  for (let k = 0; k < N; k++) {
    const a = ring(k);
    const b = ring(k + 1);
    for (let i = 0; i < 4; i++) pos.push(...a[i]!, ...b[i]!, ...b[i + 1]!, ...a[i]!, ...b[i + 1]!, ...a[i + 1]!);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return paint(g, hex);
}

/** Trois canots retournés sur deux chevalets : deux au-dessus, un dessous. */
function canoes(): THREE.BufferGeometry[] {
  const parts = [hull(-0.46, 0.86, RED), hull(0.46, 0.86, YELLOW), hull(0, 0.3, TEAL)];
  for (const z of [-1.2, 1.2]) {
    for (const x of [-0.95, 0.95]) parts.push(box(0.09, 0.86, 0.09, x, 0, z, WOOD_DARK));
    parts.push(box(1.99, 0.07, 0.09, 0, 0.74, z, WOOD), box(1.99, 0.07, 0.09, 0, 0.14, z, WOOD));
  }
  return parts;
}

const SHAPES: Record<LifePart, () => THREE.BufferGeometry> = {
  // Le bac à fleurs et la terrasse sont ceux de Montréal.
  bush: () => streetGeometry('bush'),
  terrace: () => streetGeometry('terrace'),
  firpot: () => merged(firpot()),
  skirack: () => merged(skirack()),
  bikerack: () => merged(bikerack()),
  ruralbox: () => merged(ruralbox()),
  woodpile: () => merged(woodpile()),
  canoes: () => merged(canoes()),
};

/** Toutes les pièces en une : les coques n'ont pas les mêmes attributs que les boîtes avant d'être peintes. */
function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  return mergeGeometries(parts)!;
}

export const lifeGeometry = (part: LifePart): THREE.BufferGeometry => SHAPES[part]();
