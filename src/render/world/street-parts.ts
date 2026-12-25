import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { blockText } from './block-letters';
import type { StreetPart } from './street-layout';
import { chenillette, plow, snowbank } from './winter-parts';

/**
 * La forme de chaque objet de la rue (`street-layout.ts`, `junction-items.ts`) : `+z` sa longueur, `+x` sa face (vers
 * la chaussée), pied en y = 0. Les sommets blancs prennent la couleur de l'instance (la carrosserie) ; les autres la nuancent ou la portent
 * seuls (leur instance est blanche).
 */

/** Ce qui porte une ombre : les voitures et la déneigeuse, qu'elle pose au sol ; chaque autre sorte serait un dessin de plus. */
export const STREET_SHADOWS: ReadonlySet<StreetPart> = new Set<StreetPart>(['sedan', 'hatch', 'suv', 'plow']);

const WHITE = 0xffffff;
/** Très sombre : la couleur de la caisse (l'instance) teinte aussi le verre, qui doit rester du verre. */
const GLASS = 0x1b232e;
const TYRE = 0x20242c;
const LIGHT = 0xfdf3c4;
const TAIL = 0xc0342b;
const IRON = 0x3d444f;
const STEEL = 0x9aa1ab;
const DOCK = 0x70767f;
const BIKE = 0xd8342c;
const STM = 0x0a72c4;
const WOOD = 0xa9713f;
const BIN = 0x2f6b4a;
const HYDRANT = 0xd23a2e;
const POST_RED = 0xc8202c;
const ORANGE = 0xf4791f;
const BAND = 0xf4f2ec;
const STEAM = 0xffffff;
const SIGNAL = 0xf2b51d;
const LAMP_RED = 0x5a1d1a;
const LAMP_AMBER = 0x5a4516;
const LAMP_GREEN = 0x3cf08a;
const STOP_RED = 0xc62f27;
const PLANK = 0x8a6a4a;
const PLANK_DARK = 0x6d5139;
const ROOF = 0x4a4f57;
const LEAF = 0x3f8f4a;
const BLOOM = 0xe86aa0;

function paint(geometry: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  const c = new THREE.Color(hex);
  const n = g.getAttribute('position').count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

/** Une boîte de côtés `w` (x), `h`, `d` (z), centrée en `x` et `z`, son pied en `y`. */
const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex = WHITE) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), hex);

const post = (r: number, h: number, x: number, y: number, z: number, hex: number, sides = 8) => paint(new THREE.CylinderGeometry(r, r, h, sides).translate(x, y + h / 2, z), hex);

/** Un habitacle : une boîte dont le dessus est raccourci, à l'avant de `front` et à l'arrière de `back`, en m. */
function cabin(w: number, h: number, d: number, y: number, z: number, front: number, back: number, hex: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const at = g.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    if (at.getY(i) < 0) continue;
    at.setZ(i, at.getZ(i) + (at.getZ(i) > 0 ? -front : back));
    at.setX(i, at.getX(i) * 0.9);
  }
  g.computeVertexNormals();
  return paint(g.translate(0, y + h / 2, z), hex);
}

interface CarShape {
  length: number;
  bodyM: number;
  cabin: { length: number; height: number; z: number; front: number; back: number };
}

function car({ length, bodyM, cabin: c }: CarShape): THREE.BufferGeometry[] {
  const floor = 0.32;
  const top = floor + bodyM;
  const parts = [box(1.72, bodyM, length, 0, floor, 0), cabin(1.62, c.height, c.length, top, c.z, c.front, c.back, GLASS)];
  // Les pare-chocs sombres, et le montant du milieu qui sépare les deux vitres de chaque côté.
  for (const z of [-length / 2, length / 2]) parts.push(box(1.76, 0.2, 0.16, 0, floor - 0.02, z, TYRE));
  parts.push(box(1.56, c.height, 0.12, 0, top, c.z + (c.back - c.front) / 2));
  // Le toit, à la couleur de la caisse.
  parts.push(box(1.44, 0.06, c.length - c.front - c.back - 0.02, 0, top + c.height, c.z + (c.back - c.front) / 2));
  for (const x of [-0.82, 0.82]) {
    for (const z of [-length / 2 + 0.75, length / 2 - 0.75]) {
      parts.push(paint(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 8).rotateZ(Math.PI / 2).translate(x, 0.34, z), TYRE));
      // L'enjoliveur, à peine en avant du pneu.
      parts.push(paint(new THREE.CircleGeometry(0.17, 8).rotateY((Math.sign(x) * Math.PI) / 2).translate(x + Math.sign(x) * 0.122, 0.34, z), STEEL));
    }
  }
  for (const x of [-0.6, 0.6]) {
    parts.push(box(0.34, 0.14, 0.04, x, top - 0.22, length / 2, LIGHT), box(0.34, 0.14, 0.04, x, top - 0.22, -length / 2, TAIL));
  }
  return parts;
}

/** La station de vélos en libre-service : un socle le long du trottoir, cinq vélos rouges rangés côte à côte, sa borne. */
function bixi(): THREE.BufferGeometry[] {
  const parts = [box(0.35, 0.12, 6.4, -0.6, 0, 0, DOCK)];
  for (let k = 0; k < 5; k++) {
    const z = -2.4 + k * 1.1;
    for (const x of [-0.45, 0.55]) parts.push(paint(new THREE.TorusGeometry(0.28, 0.045, 3, 8).translate(x, 0.33, z), TYRE));
    parts.push(box(1.0, 0.1, 0.07, 0.05, 0.52, z, BIKE), box(0.07, 0.42, 0.07, -0.4, 0.5, z, BIKE), box(0.07, 0.5, 0.07, 0.5, 0.46, z, BIKE), box(0.07, 0.05, 0.36, 0.5, 0.95, z, IRON));
  }
  parts.push(box(0.3, 1.7, 0.5, -0.55, 0, 3.0, DOCK), box(0.32, 0.45, 0.42, -0.55, 1.2, 3.0, STM));
  return parts;
}

/** L'abribus : quatre poteaux, un fond vitré côté immeubles, un toit, un banc et le poteau bleu de l'arrêt. */
function shelter(): THREE.BufferGeometry[] {
  const parts = [box(1.4, 0.1, 3.2, 0, 2.4, 0, IRON), box(0.04, 1.8, 2.9, -0.6, 0.35, 0, 0x9fc4d6)];
  for (const x of [-0.62, 0.62]) for (const z of [-1.45, 1.45]) parts.push(box(0.07, 2.4, 0.07, x, 0, z, IRON));
  parts.push(box(0.35, 0.08, 2.2, -0.35, 0.45, 0, WOOD), box(0.05, 2.7, 0.05, 0.6, 0, 1.95, STEEL), box(0.06, 0.45, 0.45, 0.6, 2.5, 1.95, STM));
  return parts;
}

/** Un banc dos aux immeubles, et sa poubelle. */
function bench(): THREE.BufferGeometry[] {
  const parts = [box(0.42, 0.07, 1.6, 0, 0.42, -0.3, WOOD), box(0.07, 0.4, 1.6, -0.22, 0.55, -0.3, WOOD)];
  for (const z of [-0.95, 0.35]) parts.push(box(0.42, 0.42, 0.07, 0, 0, z, IRON), box(0.06, 0.5, 0.06, -0.22, 0.42, z, IRON));
  parts.push(post(0.24, 0.85, 0, 0, 1.0, BIN), post(0.27, 0.07, 0, 0.85, 1.0, IRON));
  return parts;
}

function hydrant(): THREE.BufferGeometry[] {
  return [
    post(0.17, 0.08, 0, 0, 0, HYDRANT),
    post(0.12, 0.55, 0, 0.08, 0, HYDRANT),
    paint(new THREE.ConeGeometry(0.15, 0.18, 8).translate(0, 0.72, 0), 0xf2c230),
    box(0.4, 0.1, 0.1, 0, 0.38, 0, HYDRANT),
  ];
}

/** La boîte aux lettres rouge, au dos arrondi, sur ses quatre pieds. */
function mailbox(): THREE.BufferGeometry[] {
  const parts = [box(0.5, 0.75, 0.65, 0, 0.22, 0, POST_RED), paint(new THREE.CylinderGeometry(0.325, 0.325, 0.5, 10, 1, false, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).translate(0, 0.97, 0), POST_RED)];
  for (const x of [-0.2, 0.2]) for (const z of [-0.26, 0.26]) parts.push(box(0.06, 0.22, 0.06, x, 0, z, IRON));
  parts.push(box(0.02, 0.08, 0.4, 0.26, 0.85, 0, TYRE));
  return parts;
}

/** Trois cônes orange à bande blanche, l'un derrière l'autre. */
function cones(): THREE.BufferGeometry[] {
  return [-1.9, 0, 1.9].flatMap((z) => [
    box(0.42, 0.05, 0.42, 0, 0, z, IRON),
    paint(new THREE.CylinderGeometry(0.11, 0.17, 0.28, 8).translate(0, 0.19, z), ORANGE),
    paint(new THREE.CylinderGeometry(0.075, 0.11, 0.18, 8).translate(0, 0.42, z), BAND),
    paint(new THREE.CylinderGeometry(0.03, 0.075, 0.24, 8).translate(0, 0.63, z), ORANGE),
  ]);
}

/** La cheminée de vapeur des rues de Montréal, rayée orange et blanc, et ses bouffées. */
function steam(): THREE.BufferGeometry[] {
  const parts = [box(0.8, 0.08, 0.8, 0, 0, 0, IRON)];
  for (let k = 0; k < 5; k++) parts.push(post(0.24, 0.42, 0, 0.08 + k * 0.42, 0, k % 2 ? BAND : ORANGE));
  for (const [r, y, z] of [[0.2, 2.3, 0], [0.26, 2.58, 0.12], [0.34, 2.9, 0.22], [0.3, 3.15, 0.55], [0.38, 3.45, 0.7]] as const) parts.push(paint(new THREE.IcosahedronGeometry(r, 0).translate(0, y, z), STEAM));
  return parts;
}

/** Le feu jaune de Montréal : un mât, sa potence au-dessus de la chaussée, le vert allumé sur ses deux faces. */
function light(): THREE.BufferGeometry[] {
  const parts = [post(0.11, 5.2, 0, 0, 0, IRON), box(2.5, 0.09, 0.09, 1.25, 5.0, 0, IRON), box(0.36, 1.05, 0.34, 2.45, 3.95, 0, SIGNAL)];
  for (const z of [-0.18, 0.18]) for (const [k, hex] of [LAMP_RED, LAMP_AMBER, LAMP_GREEN].entries()) parts.push(box(0.22, 0.22, 0.03, 2.45, 4.66 - k * 0.32, z, hex));
  return parts;
}

/**
 * `text` peint sur une face tournée vers ±x (`face`), à `x` de l'axe, le haut des lettres en `top`, en cases de `cell` m.
 * Vu de sa face, il se lit de gauche à droite : vers -z devant, vers +z derrière.
 */
export function letters(text: string, cell: number, x: number, top: number, face: number, hex = BAND): THREE.BufferGeometry[] {
  const { cells, width } = blockText(text);
  return cells.map(([col, row]) => paint(new THREE.PlaneGeometry(cell, cell).rotateY((face * Math.PI) / 2).translate(face * x, top - row * cell, face * ((width - 1) / 2 - col) * cell), hex));
}

const CELL = 0.035;

/** Le panneau « ARRÊT » du Québec : un octogone rouge bordé de blanc, lisible des deux côtés. */
function stop(): THREE.BufferGeometry[] {
  const octagon = (r: number, t: number, hex: number) => paint(new THREE.CylinderGeometry(r, r, t, 8).rotateY(Math.PI / 8).rotateZ(Math.PI / 2).translate(0, 2.55, 0), hex);
  const parts = [post(0.05, 2.2, 0, 0, 0, STEEL, 6), octagon(0.46, 0.04, BAND), octagon(0.42, 0.06, STOP_RED)];
  for (const face of [1, -1]) parts.push(...letters('ARRÊT', CELL, 0.032, 2.65, face));
  return parts;
}

/** La barrière métallique d'une course. */
function barrier(): THREE.BufferGeometry[] {
  const parts = [box(0.05, 0.05, 2.2, 0, 1.02, 0, STEEL), box(0.05, 0.05, 2.2, 0, 0.3, 0, STEEL)];
  for (let k = 0; k < 9; k++) parts.push(box(0.025, 0.74, 0.025, 0, 0.3, -1.08 + k * 0.27, STEEL));
  for (const z of [-1.0, 1.0]) parts.push(box(0.46, 0.04, 0.07, 0, 0, z, IRON), box(0.04, 0.3, 0.05, 0, 0.02, z, IRON));
  return parts;
}

/** Deux mètres quarante de clôture de planches d'une ruelle. */
function woodfence(): THREE.BufferGeometry[] {
  const parts = Array.from({ length: 9 }, (_, k) => box(0.035, 1.55 + 0.1 * (k % 3 === 0 ? 1 : 0), 0.23, 0, 0, -1.07 + k * 0.265, k % 2 ? PLANK_DARK : PLANK));
  parts.push(box(0.03, 0.08, 2.4, 0.03, 1.2, 0, PLANK_DARK));
  return parts;
}

/** Le hangar d'une ruelle, sa porte vers la voie. */
function shed(): THREE.BufferGeometry[] {
  return [box(2.2, 2.3, 2.8, 0, 0, 0, PLANK_DARK), box(2.45, 0.14, 3.05, 0, 2.3, 0, ROOF), box(0.04, 1.9, 1.1, 1.11, 0, -0.4, 0x2f6b4a), box(0.04, 0.5, 0.6, 1.11, 1.25, 0.75, GLASS)];
}

/** Le bac fleuri d'une ruelle verte. */
function bush(): THREE.BufferGeometry[] {
  const parts = [box(0.5, 0.32, 0.9, 0, 0, 0, PLANK)];
  for (const [r, y, z] of [[0.3, 0.55, -0.18], [0.24, 0.5, 0.25]] as const) parts.push(paint(new THREE.IcosahedronGeometry(r, 0).translate(0, y, z), LEAF));
  for (const [y, z] of [[0.82, -0.2], [0.72, 0.28], [0.66, -0.4]] as const) parts.push(box(0.09, 0.09, 0.09, 0.08, y, z, BLOOM));
  return parts;
}

/** Un panneau de stationnement à `y`, lisible des deux sens : « P » permis, ou « P » cerclé et barré de rouge. */
function parkingPlate(y: number, allowed: boolean): THREE.BufferGeometry[] {
  const parts = [box(0.32, 0.42, 0.06, 0, y, 0, BAND)];
  for (const way of [1, -1]) {
    const turn = way === 1 ? -Math.PI / 2 : Math.PI / 2;
    for (const g of letters('P', 0.05, 0.032, y + 0.31, 1, allowed ? BIN : TYRE)) parts.push(g.rotateY(turn));
    if (allowed) continue;
    const ring = new THREE.RingGeometry(0.11, 0.145, 8).translate(0, y + 0.21, 0.034);
    const bar = new THREE.PlaneGeometry(0.26, 0.035).rotateZ(-Math.PI / 4).translate(0, y + 0.21, 0.035);
    for (const g of [ring, bar]) parts.push(paint(way === 1 ? g : g.rotateY(Math.PI), STOP_RED));
  }
  return parts;
}

/** Les panneaux de stationnement de Montréal, empilés sur un même poteau, et l'affichette orange d'un jour de course. */
function signs(): THREE.BufferGeometry[] {
  return [
    post(0.022, 2.95, 0, 0, 0, STEEL, 6),
    ...parkingPlate(2.55, false),
    ...parkingPlate(2.1, true),
    ...parkingPlate(1.65, false),
    box(0.3, 0.26, 0.09, 0, 1.3, 0, ORANGE),
  ];
}

/** Une terrasse : un plancher de bois, deux tables et leurs chaises, un parasol rayé et un bac à chaque bout. */
function terrace(): THREE.BufferGeometry[] {
  const parts = [box(1.5, 0.06, 3.3, 0, -0.03, 0, PLANK)];
  for (const z of [-0.8, 0.8]) {
    parts.push(post(0.035, 0.7, 0, 0.03, z, IRON, 6), post(0.34, 0.04, 0, 0.73, z, BAND, 8));
    for (const way of [1, -1]) {
      const at = z + way * 0.52;
      parts.push(box(0.36, 0.06, 0.36, 0, 0.42, at, STOP_RED), box(0.36, 0.42, 0.05, 0, 0.48, at + way * 0.17, STOP_RED), box(0.08, 0.4, 0.08, 0, 0.03, at, IRON));
    }
  }
  // Le parasol d'une seule table, bas : l'enseigne et la porte restent visibles. Huit pans, un sur deux clair.
  parts.push(post(0.035, 1.95, 0, 0.03, 0.8, IRON, 6));
  for (let k = 0; k < 8; k++) parts.push(paint(new THREE.ConeGeometry(0.75, 0.3, 1, 1, true, (k * Math.PI) / 4, Math.PI / 4).translate(0, 1.95, 0.8), k % 2 ? BAND : STOP_RED));
  for (const z of [-1.55, 1.55]) parts.push(box(1.1, 0.34, 0.2, 0, 0.03, z, PLANK_DARK), box(0.95, 0.24, 0.16, 0, 0.37, z, LEAF));
  return parts;
}

const SHAPES: Record<StreetPart, () => THREE.BufferGeometry[]> = {
  sedan: () => car({ length: 4.4, bodyM: 0.55, cabin: { length: 2.4, height: 0.5, z: -0.15, front: 0.55, back: 0.45 } }),
  hatch: () => car({ length: 3.8, bodyM: 0.55, cabin: { length: 2.3, height: 0.55, z: -0.55, front: 0.55, back: 0.12 } }),
  suv: () => car({ length: 4.5, bodyM: 0.72, cabin: { length: 2.9, height: 0.62, z: -0.55, front: 0.45, back: 0.1 } }),
  bixi,
  shelter,
  bench,
  hydrant,
  mailbox,
  cones,
  steam,
  light,
  stop,
  barrier,
  woodfence,
  shed,
  bush,
  signs,
  terrace,
  snowbank,
  plow,
  chenillette,
};

export function streetGeometry(part: StreetPart): THREE.BufferGeometry {
  return mergeGeometries(SHAPES[part]())!;
}
