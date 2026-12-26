import * as THREE from 'three/webgpu';
import type { Steps } from '../../shared/util/background';
import type { Heightmap } from '../../domain/course/heightmap';
import { regionToWorld } from '../../domain/course/network';
import { FAR_COLOR } from './far-relief';
import { mountainTone } from './mountain-tone';
import { forestCover } from './vegetation';
import { FAR_MARGIN_M, WorldLayout } from './world-layout';

/** Posées sous le relief proche, qui les recouvre là où les deux se chevauchent, en m (à l'image). */
const DROP_M = 6;

/**
 * Les vraies montagnes d'une région réelle, d'après la grille la plus grossière de son relief mesuré : de son côté,
 * elles prennent la place de la chaîne inventée (`buildInventedMountainsSteps`). Couleur et matière du relief lointain.
 * Sous le relief proche (la boîte du réseau élargie de `FAR_MARGIN_M`), on ne garde qu'un rebord, caché sous lui.
 */
export function* buildRealMountainsSteps(layout: WorldLayout, real: WorldLayout['regions'][number], material: THREE.Material): Steps<THREE.Mesh> {
  const region = real.def;
  const h: Heightmap = real.terrain[real.terrain.length - 1]!;
  const weight = (x: number, z: number) => WorldLayout.regionWeight(region, x, z);
  const { cols, rows, cellM } = h;
  const pos = new Float32Array(cols * rows * 3);
  const col = new Float32Array(cols * rows * 3);
  const at = (cc: number, r: number) => h.alts[r * cols + cc]!;
  for (let r = 0; r < rows; r++) {
    if (r % 8 === 7) yield;
    for (let cc = 0; cc < cols; cc++) {
      // La grille est dans les coordonnées de la région : on la place (et la tourne) dans le monde.
      const [x, z] = regionToWorld(region, h.x0 + cc * cellM, h.z0 + r * cellM);
      const k = (r * cols + cc) * 3;
      pos[k] = x;
      pos[k + 1] = layout.y(Math.max(0, at(cc, r) - region.datumM) * weight(x, z), x, z) - DROP_M;
      pos[k + 2] = z;
    }
  }
  const b = layout.bounds;
  const inner = (x: number, z: number) =>
    x > b.minX - FAR_MARGIN_M + cellM && x < b.maxX + FAR_MARGIN_M - cellM && z > b.minZ - FAR_MARGIN_M + cellM && z < b.maxZ + FAR_MARGIN_M - cellM;
  const idx: number[] = [];
  for (let r = 0; r < rows - 1; r++) {
    if (r % 8 === 7) yield;
    for (let cc = 0; cc < cols - 1; cc++) {
      const [x, z] = regionToWorld(region, h.x0 + cc * cellM, h.z0 + r * cellM);
      const [x2, z2] = regionToWorld(region, h.x0 + (cc + 1) * cellM, h.z0 + (r + 1) * cellM);
      if (inner(x, z) && inner(x2, z2)) continue; // sous le relief proche (les deux coins opposés de la maille)
      if (weight(x, z) === 0 && weight(x2, z2) === 0) continue; // côté pays inventé (ou de l'autre région) : rien de celle-ci
      const v00 = r * cols + cc;
      const v10 = v00 + 1;
      const v01 = v00 + cols;
      const v11 = v01 + 1;
      idx.push(v00, v01, v10, v10, v01, v11); // faces vers le haut
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  yield;
  const normal = g.getAttribute('normal');
  const c = new THREE.Color();
  for (let r = 0; r < rows; r++) {
    if (r % 4 === 3) yield;
    for (let cc = 0; cc < cols; cc++) {
      const v = r * cols + cc;
      const x = pos[v * 3]!;
      const z = pos[v * 3 + 2]!;
      const eco = layout.ecoAlt(at(cc, r) - region.datumM, x, z);
      mountainTone({ x, z, eco, ny: normal.getY(v), woods: forestCover(x, z, weight(x, z)), wild: 1, fall: layout.fallAt(x, z) }, c);
      col.set([c.r, c.g, c.b], v * 3);
    }
  }
  g.setAttribute(FAR_COLOR, new THREE.BufferAttribute(col, 3));
  yield;
  const m = new THREE.Mesh(g, material);
  m.receiveShadow = false;
  m.frustumCulled = false;
  return m;
}

/**
 * Distance du centre du pays inventé au coin le plus éloigné des montagnes réelles, en m : le sol de fond, centré là,
 * doit aller au moins jusque-là. 0 sans relief mesuré.
 */
export function realMountainsReach(layout: WorldLayout): number {
  let reach = 0;
  for (const { def, terrain } of layout.regions) {
    const h = terrain[terrain.length - 1];
    if (!h) continue;
    for (const [cx, cz] of [[0, 0], [h.cols - 1, 0], [0, h.rows - 1], [h.cols - 1, h.rows - 1]] as const) {
      const [x, z] = regionToWorld(def, h.x0 + cx * h.cellM, h.z0 + cz * h.cellM);
      reach = Math.max(reach, Math.hypot(x - layout.center.x, z - layout.center.z));
    }
  }
  return reach;
}