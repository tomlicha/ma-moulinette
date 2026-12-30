import * as THREE from 'three/webgpu';
import { ROAD_HALF } from './world-layout';

/**
 * Les barrières et les oriflammes au bord de la route avant les arches des segments, des deux côtés : des panneaux de 2 m
 * sur une cinquantaine de mètres, des oriflammes jusqu'à 70 m. Ce module ne donne que les formes (dans le repère de la route, z dans le sens de la marche) ; chaque arche les
 * peint à ses couleurs.
 */
export const BARRIER_BACKS_M = Array.from({ length: 24 }, (_, i) => 3 + 2 * i);
/** Les oriflammes, de la plus lointaine à la plus proche, en m avant la ligne. */
export const FLAG_BACKS_M = Array.from({ length: 10 }, (_, i) => 70 - 7 * i);
/** Écart d'un panneau de barrière à l'axe, en m. */
export const BARRIER_LAT_M = ROAD_HALF + 0.75;
const PANEL_W = 1.94;
const PANEL_H = 0.72;
export const BARRIER_PANEL: [number, number] = [PANEL_W, PANEL_H];

export function barrierParts(side: number): { panel: THREE.BufferGeometry; rail: THREE.BufferGeometry; frame: THREE.BufferGeometry[] } {
  const x = side * BARRIER_LAT_M;
  return {
    // Une seule peau, tournée vers la route et vers le pré : les matières qui la portent sont à double face.
    panel: new THREE.PlaneGeometry(PANEL_W, PANEL_H).rotateY(Math.PI / 2).translate(x, 0.6, 0),
    rail: new THREE.BoxGeometry(0.07, 0.09, 2).translate(x, 1, 0),
    frame: [
      ...[-0.85, 0.85].map((z) => new THREE.BoxGeometry(0.5, 0.06, 0.08).translate(x, 0.03, z)),
      ...[-0.95, 0.95].map((z) => new THREE.BoxGeometry(0.06, 1, 0.06).translate(x, 0.5, z)),
    ],
  };
}
