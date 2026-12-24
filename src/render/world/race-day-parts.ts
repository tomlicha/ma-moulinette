import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, paint, shape } from './part-shapes';
import { ROAD_HALF } from './world-layout';

/**
 * La forme de chaque objet du jour de course (`race-day-layout.ts`) : `+z` le long de la route, `+x` vers la chaussée,
 * pied en y = 0. Les sommets blancs prennent la couleur de l'instance. La ligne est en travers de la route (`x`) ; l'arche
 * est celle du parcours.
 */

const WHITE = 0xffffff;
const STEEL = 0xb8bec6;
const POLE = 0x9aa1ab;
const BLACK = 0x15181d;

const merged = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts)!;

/** La barrière de course, à claire-voie : moins fine que celle des rues, on en pose des centaines. */
export function raceBarrier(): THREE.BufferGeometry {
  const parts = [box(0.05, 0.05, 2.2, 0, 1.0, 0, STEEL), box(0.05, 0.05, 2.2, 0, 0.25, 0, STEEL)];
  for (let k = 0; k < 5; k++) parts.push(box(0.03, 0.75, 0.03, 0, 0.28, -1.05 + k * 0.525, STEEL));
  for (const z of [-0.9, 0.9]) parts.push(box(0.46, 0.04, 0.07, 0, 0, z, POLE));
  return merged(parts);
}

/** La banderole tendue sur la barrière, côté chaussée, avec son liseré. */
export function banner(): THREE.BufferGeometry {
  return merged([box(0.02, 0.58, 2.05, 0.05, 0.37, 0, WHITE), box(0.022, 0.09, 2.05, 0.056, 0.6, 0, 0x9a9a9a)]);
}

/** Une oriflamme : un mât, et une voile qui s'effile, tournée vers qui arrive. */
export function flag(): THREE.BufferGeometry {
  const sail = [[0.03, 1.9], [0.45, 2.2], [0.62, 3.0], [0.5, 3.55], [0.03, 3.6]] as const;
  const front = shape(sail, 0.01, WHITE);
  const back = shape(sail.map(([x, y]) => [-x, y] as const).reverse(), 0.01, WHITE).rotateY(Math.PI);
  return merged([box(0.05, 3.6, 0.05, 0, 0, 0, POLE), front, back]);
}

/** Une tente pliante : quatre pieds et un toit en pointe. */
export function tent(): THREE.BufferGeometry {
  const roof = paint(new THREE.ConeGeometry(1.7, 0.85, 4).rotateY(Math.PI / 4).translate(0, 2.2 + 0.425, 0), WHITE);
  const legs = [-1.1, 1.1].flatMap((x) => [-1.1, 1.1].map((z) => box(0.07, 2.2, 0.07, x, 0, z, POLE)));
  return merged([roof, ...legs]);
}

/** La ligne à damier peinte en travers de la chaussée. */
export function finishLine(): THREE.BufferGeometry {
  const columns = 20;
  const w = (2 * ROAD_HALF) / columns;
  const parts: THREE.BufferGeometry[] = [];
  for (let c = 0; c < columns; c++) {
    for (let r = 0; r < 3; r++) {
      parts.push(paint(new THREE.PlaneGeometry(w, 0.3).rotateX(-Math.PI / 2).translate(-ROAD_HALF + (c + 0.5) * w, 0, (r - 1) * 0.3), (c + r) % 2 ? BLACK : WHITE));
    }
  }
  return merged(parts);
}
