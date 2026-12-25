import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { gableGeometry } from './building-parts';
import { box, paint, pane } from './part-shapes';
import { shopfront } from './storefront-parts';
import type { FacadePart } from './tremblant-facades';

/**
 * Les formes des façades de Mont-Tremblant (`tremblant-facades.ts`) et de leurs toits. Repère d'une pièce : au pied, sur
 * le mur, `+z` vers l'extérieur. Les sommets blancs prennent la couleur de l'instance.
 */

export const FACADE_MESHES = ['box', 'window', 'pane', 'dormer', 'shop-depanneur', 'shop-cafe', 'shop-resto'] as const;
export type FacadeMesh = (typeof FACADE_MESHES)[number];

const FRAME = 0xf3efe4;
const GLASS = 0x2f4a63;
const SHINE = 0x7fa9c4;
const ROOF_DARK = 0x4b4f57;

/** Le maillage qui dessine `part` : presque tout est une boîte étirée. */
export function meshOf(part: FacadePart): FacadeMesh {
  if (part === 'window' || part === 'dormer') return part;
  if (part === 'shutter') return 'pane';
  if (part === 'shop-depanneur' || part === 'shop-cafe' || part === 'shop-resto') return part;
  return 'box';
}

/** Une fenêtre de 1,2 m : cadre clair, vitre, croisillons et appui. Son pied en y = 0. */
function window(): THREE.BufferGeometry[] {
  return [
    pane(1.14, 1.24, 0, -0.02, 0.01, FRAME),
    pane(0.94, 1.06, 0, 0.07, 0.02, GLASS),
    pane(0.16, 0.9, -0.24, 0.15, 0.025, SHINE),
    pane(0.06, 1.06, 0, 0.07, 0.03, FRAME),
    pane(0.94, 0.06, 0, 0.66, 0.03, FRAME),
    pane(1.26, 0.09, 0, -0.07, 0.04, FRAME), // l’appui
  ];
}

/** Une lucarne : sa joue et sa face (la couleur des murs), sa vitre et ses deux petits pans. */
function dormer(): THREE.BufferGeometry[] {
  const roof = gableGeometry().rotateY(Math.PI / 2).scale(1.75, 0.55, 1.65).translate(0, 1, -0.72);
  return [box(1.5, 1, 1.5, 0, 0, -0.75), paint(roof, ROOF_DARK), pane(0.86, 0.66, 0, 0.2, 0.012, FRAME), pane(0.68, 0.5, 0, 0.28, 0.022, GLASS)];
}

const merged = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts)!;

const SHAPES: Record<FacadeMesh, () => THREE.BufferGeometry> = {
  box: () => box(1, 1, 1, 0, 0, 0),
  window: () => merged(window()),
  pane: () => pane(1, 1, 0, 0, 0, 0xffffff),
  dormer: () => merged(dormer()),
  'shop-depanneur': () => merged(shopfront('depanneur')),
  'shop-cafe': () => merged(shopfront('cafe')),
  'shop-resto': () => merged(shopfront('resto')),
};

export const facadeGeometry = (mesh: FacadeMesh): THREE.BufferGeometry => SHAPES[mesh]();

const triangles = (positions: number[]) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return g;
};

/** Deux pans unité : faîte le long de x à y = 1, égouts en z = ±0,5 à y = 0. À dessiner des deux côtés (le dessous du débord). */
export const roofGeometry = () =>
  triangles([
    -0.5, 0, -0.5, 0.5, 1, 0, 0.5, 0, -0.5, -0.5, 0, -0.5, -0.5, 1, 0, 0.5, 1, 0,
    -0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 1, 0, -0.5, 0, 0.5, 0.5, 1, 0, -0.5, 1, 0,
  ]);

/** Les deux pignons unité d'un bâtiment : en x = ±0,5, de la couleur des murs. */
export const pignonGeometry = () => triangles([-0.5, 0, -0.5, -0.5, 0, 0.5, -0.5, 1, 0, 0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 1, 0]);
