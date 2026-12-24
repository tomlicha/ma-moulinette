import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { gableGeometry } from './building-parts';
import type { PartName } from './city-layout';

/**
 * La forme de chaque pièce de `city-layout.ts`. Les sommets blancs prennent la couleur de l'instance (le mur, la porte,
 * le fer) ; les autres la nuancent ou la portent seuls (le verre, les cadres : leur instance est blanche).
 */

/** Ce qui ne se lit que de près : dessiné autour du cycliste seulement (`NearbyInstances`). */
export const DETAIL_PARTS: ReadonlySet<PartName> = new Set<PartName>(['door', 'stair', 'balcony', 'lawn', 'fence', 'hedge']);

const WHITE = 0xffffff;
const FRAME = 0xe9e4da;
const GLASS = 0x3d5a75;
const LAWN = 0x6f9a4a;
const PATH = 0xbdb7ab;
const RAILING = 0x3a404a;
const HEDGE = 0x3f7a45;
/** L'encadrement d'une porte, plus sombre que la porte. */
const SURROUND = 0x8a8a8a;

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

/** Une boîte de côtés `w`, `h`, `d`, centrée en `x` et `z`, son pied en `y`. */
const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex = WHITE) =>
  paint(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), hex);

/** Un rectangle tourné vers `+z`, centré en `x`, son pied en `y`. */
const pane = (w: number, h: number, x: number, y: number, z: number, hex: number) => paint(new THREE.PlaneGeometry(w, h).translate(x, y + h / 2, z), hex);

/** Deux fenêtres encadrées à meneau, sur une travée de largeur 1 (étirée à sa largeur), de 1,6 m de haut. */
function windows(): THREE.BufferGeometry[] {
  return [-0.25, 0.25].flatMap((x) => [pane(0.25, 1.6, x, 0, 0.06, FRAME), pane(0.22, 1.44, x, 0.08, 0.09, GLASS), pane(0.012, 1.44, x, 0.08, 0.12, FRAME)]);
}

function door(): THREE.BufferGeometry[] {
  return [box(1.3, 2.45, 0.05, 0, 0, 0.025, SURROUND), box(1.05, 2.3, 0.1, 0, 0, 0.05), pane(0.7, 0.4, 0, 1.75, 0.13, GLASS)];
}

/** Marches de la volée, hauteurs en étages (1 : le palier). La volée descend du palier vers `+x`. */
const STEPS = 9;
const LANDING_HALF_M = 0.6;
const STAIR_END_M = 3;
const STAIR_DEPTH_M = 1.1;
const RAIL_M = 0.3;

/** L'escalier extérieur des plex de Montréal : un palier devant la porte de l'étage, une volée de fer le long du mur. */
function stair(): THREE.BufferGeometry[] {
  const run = (STAIR_END_M - LANDING_HALF_M) / STEPS;
  const parts = [box(2 * LANDING_HALF_M, 0.05, STAIR_DEPTH_M, 0, 0.95, STAIR_DEPTH_M / 2 + 0.01)];
  for (let k = 0; k < STEPS; k++) parts.push(box(run, 0.035, STAIR_DEPTH_M - 0.15, STAIR_END_M - (k + 0.5) * run, (k + 1) / (STEPS + 1) - 0.035, STAIR_DEPTH_M / 2 + 0.05));
  const z = STAIR_DEPTH_M - 0.04;
  // Poteaux du palier, et le pilastre au pied de la volée.
  for (const x of [-LANDING_HALF_M + 0.04, LANDING_HALF_M - 0.04]) parts.push(box(0.08, 1 + RAIL_M, 0.08, x, 0, z));
  parts.push(box(0.09, 0.1 + RAIL_M, 0.09, STAIR_END_M - 0.05, 0, z));
  // Rampe du palier, rampe et limon de la volée, tendus du pied au palier.
  parts.push(box(2 * LANDING_HALF_M, 0.025, 0.06, 0, 1 + RAIL_M - 0.025, z));
  const flight = (y0: number, thick: number) => {
    const g = new THREE.BoxGeometry(STAIR_END_M - LANDING_HALF_M, thick, 0.06);
    // Cisaillée plutôt que tournée : la hauteur est mise à l'échelle de l'étage, la rampe doit rester tendue.
    g.applyMatrix4(new THREE.Matrix4().makeShear(-(1 - 0.1) / (STAIR_END_M - LANDING_HALF_M), 0, 0, 0, 0, 0));
    return paint(g.translate((STAIR_END_M + LANDING_HALF_M) / 2, y0, z), WHITE);
  };
  parts.push(flight(0.55 + RAIL_M, 0.025), flight(0.5, 0.05));
  return parts;
}

const BALCONY_W = 2.4;
const BALCONY_D = 0.8;

function balcony(): THREE.BufferGeometry[] {
  const parts = [box(BALCONY_W, 0.12, BALCONY_D, 0, -0.12, BALCONY_D / 2), box(BALCONY_W, 0.07, 0.07, 0, 0.93, BALCONY_D - 0.04)];
  for (const x of [-BALCONY_W / 2 + 0.035, BALCONY_W / 2 - 0.035]) parts.push(box(0.07, 0.07, BALCONY_D, x, 0.93, BALCONY_D / 2));
  for (let k = 0; k < 4; k++) parts.push(box(0.06, 0.95, 0.06, -BALCONY_W / 2 + 0.05 + (k * (BALCONY_W - 0.1)) / 3, 0, BALCONY_D - 0.04));
  return parts;
}

/** La porte est au quart gauche du logement : la clôture s'ouvre devant elle. */
const GATE: readonly (readonly [number, number])[] = [[-0.5, -0.34], [-0.16, 0.5]];

/** La pelouse (largeur 1, profondeur 1 depuis la façade) et l'allée de la porte. Son dessous cache le creux du sol. */
const lawn = () => [box(1, 0.44, 1, 0, -0.4, 0.5, LAWN), box(0.16, 0.02, 1, -0.25, 0.04, 0.5, PATH)];

/** La clôture de fer au bord de la pelouse : largeur 1, épaisseur en mètres (elle ne s'étire pas avec le jardin). */
function fence(): THREE.BufferGeometry[] {
  return GATE.flatMap(([from, to]) => {
    const parts = [0.3, 0.75].map((y) => box(to - from, 0.05, 0.04, (from + to) / 2, y, -0.02, RAILING));
    const n = Math.max(2, Math.round((to - from) / 0.075) + 1);
    for (let k = 0; k < n; k++) parts.push(box(0.008, 0.9, 0.04, from + 0.004 + (k * (to - from - 0.008)) / (n - 1), 0, -0.02, RAILING));
    return parts;
  });
}

const hedge = () => GATE.map(([from, to]) => box(to - from, 0.7, 0.4, (from + to) / 2, 0, -0.2, HEDGE));

const unitBox = () => [box(1, 1, 1, 0, 0, 0)];

const SHAPES: Record<PartName, () => THREE.BufferGeometry[]> = {
  wall: unitBox,
  trim: unitBox,
  gable: () => [paint(gableGeometry(), WHITE)],
  windows,
  door,
  stair,
  balcony,
  lawn,
  fence,
  hedge,
};

export function partGeometry(part: PartName): THREE.BufferGeometry {
  return mergeGeometries(SHAPES[part]())!;
}
