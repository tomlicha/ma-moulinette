import * as THREE from 'three/webgpu';
import type { Steps } from '../../shared/util/background';
import type { Heightmap } from '../../domain/course/heightmap';
import { regionToWorld } from '../../domain/course/network';
import { faceted } from '../core/geometry-utils';
import { fbm, smoothstep } from '../core/noise';
import { PALETTE } from '../core/palette';
import { coverWithSnow } from './snow-cover';
import { forestCover } from './vegetation';
import type { WinterMask } from './winter';
import { FAR_MARGIN_M, WorldLayout } from './world-layout';

/** Posées sous le relief proche, qui les recouvre là où les deux se chevauchent, en m (à l'image). */
const DROP_M = 6;
/** Neiges éternelles et glaciers (les Grandes Rousses en été), en m d'altitude réelle. */
const SNOW_LINE_M = 2950;
/** Au-dessus, la roche l'emporte sur l'herbe rase, en m d'altitude réelle. */
const ROCK_LINE_M = 2450;

/**
 * Les vraies montagnes d'une région réelle, d'après la grille la plus grossière de son relief mesuré : de son côté,
 * elles prennent la place de la chaîne inventée (`buildMountains`). À facettes nettes, comme le reste du décor lointain.
 * Sous le relief proche (la boîte du réseau élargie de `FAR_MARGIN_M`), on ne garde qu'un rebord, caché sous lui.
 */
export function* buildRealMountainsSteps(layout: WorldLayout, real: WorldLayout['regions'][number], winter?: WinterMask): Steps<THREE.Mesh> {
  const region = real.def;
  const h: Heightmap = real.terrain[real.terrain.length - 1]!;
  const weight = (x: number, z: number) => WorldLayout.regionWeight(region, x, z);
  const { cols, rows, cellM } = h;
  const pos = new Float32Array(cols * rows * 3);
  const col = new Float32Array(cols * rows * 3);
  const c = new THREE.Color();
  const rock = new THREE.Color();
  const at = (cc: number, r: number) => h.alts[Math.min(rows - 1, Math.max(0, r)) * cols + Math.min(cols - 1, Math.max(0, cc))]!;
  for (let r = 0; r < rows; r++) {
    if (r % 4 === 3) yield;
    for (let cc = 0; cc < cols; cc++) {
      // La grille est dans les coordonnées de la région : on la place (et la tourne) dans le monde.
      const [x, z] = regionToWorld(region, h.x0 + cc * cellM, h.z0 + r * cellM);
      const alt = at(cc, r);
      const k = (r * cols + cc) * 3;
      pos[k] = x;
      pos[k + 1] = layout.y(Math.max(0, alt - region.datumM) * weight(x, z), x, z) - DROP_M;
      pos[k + 2] = z;
      // Pente du versant : la roche nue sur les faces raides.
      const gx = (at(cc + 1, r) - at(cc - 1, r)) / (2 * cellM);
      const gz = (at(cc, r + 1) - at(cc, r - 1)) / (2 * cellM);
      const ny = 1 / Math.hypot(gx, 1, gz);
      const eco = layout.ecoAlt(alt - region.datumM, x, z);
      c.copy(PALETTE.mountainGrass).lerp(PALETTE.forestFloor, 0.8 * forestCover(x, z, weight(x, z)) * (1 - smoothstep(230, 340, eco)));
      // La roche, en tons qui changent par grandes plaques : un versant lointain n'est pas un aplat bleu-gris.
      rock.copy(PALETTE.mountainRock).lerp(PALETTE.cliffDark, 0.45 * smoothstep(-0.3, 0.4, fbm(x * 0.003 + 7, z * 0.003 - 2, 2)));
      c.lerp(rock, Math.max(smoothstep(ROCK_LINE_M - 250, ROCK_LINE_M + 150, alt), 0.9 * smoothstep(0.7, 0.52, ny)));
      const snow = SNOW_LINE_M + 120 * fbm(x * 0.0007, z * 0.0007, 2);
      c.lerp(PALETTE.snow, smoothstep(snow - 60, snow + 60, alt) * smoothstep(0.45, 0.6, ny));
      col.set([c.r, c.g, c.b], k);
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
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  const mat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 1 });
  // Au loin, la neige tient sur les versants ; seules les parois les plus raides restent sombres.
  if (winter) coverWithSnow(mat, winter, { flat: [0.3, 0.6] });
  yield;
  const m = new THREE.Mesh(faceted(g), mat);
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