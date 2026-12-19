import * as THREE from 'three/webgpu';
import { TREMBLANT_LIFTS, TREMBLANT_PISTES } from '../../domain/course/courses/tremblant-mountain-data';
import { TREMBLANT_REGION } from '../../domain/course/courses/tremblant';
import { regionToWorld } from '../../domain/course/network';
import type { Steps } from '../../shared/util/background';
import { PALETTE } from '../core/palette';
import { coverWithSnow } from './snow-cover';
import type { WinterMask } from './winter';
import type { WorldLayout } from './world-layout';

/**
 * Le domaine skiable du mont Tremblant, vu de la route (relevé dans OpenStreetMap, tools/routes/tremblant-mountain.mjs) :
 * les pistes, couloirs d'herbe pâle qui descendent la montagne, et les remontées (télécabines, télésièges) avec leurs
 * pylônes, leurs câbles, leurs cabines ou leurs sièges, et une gare à chaque bout.
 */

/** Pas des tracés des pistes et décollement du sol (le maillage du relief est plus grossier loin de la route), en m. */
const PISTE_STEP_M = 12;
const PISTE_LIFT_M = 1.6;
/** Hauteur du câble au-dessus du sol aux pylônes, en m. */
const CABLE_HEIGHT_M = { gondola: 16, chair: 11 };
/** Les deux brins du câble (montée, descente) de part et d'autre de l'axe, en m. */
const CABLE_SPREAD_M = 2.6;
/** Sans pylône relevé sur une portée plus longue que cela, on en plante à intervalles réguliers, en m. */
const PYLON_GAP_M = 180;
/** Une cabine tous les… le long d'un brin, un siège tous les…, en m. */
const CABIN_EVERY_M = 60;
const CHAIR_EVERY_M = 28;

const COLORS = {
  piste: 0xd8d6a0,
  pylon: 0x8c9096,
  cable: 0x2c2f35,
  cabin: 0xd7262e,
  chair: 0x30343c,
  station: 0x8a6a48,
  roof: 0x3f4650,
};

type Pt = [number, number];

/** Les points à plat `[x0, z0, x1, z1…]` de la région, posés dans le monde. */
function toWorld(flat: readonly number[]): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) out.push(regionToWorld(TREMBLANT_REGION, flat[i]!, flat[i + 1]!));
  return out;
}

/** La ligne `line` rééchantillonnée tous les `step` m (premier et dernier point gardés). */
function resample(line: Pt[], step: number): Pt[] {
  const out: Pt[] = [line[0]!];
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]!;
    const [bx, bz] = line[i]!;
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    for (let k = 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  return out;
}

function solid(hex: number): THREE.MeshStandardNodeMaterial {
  return new THREE.MeshStandardNodeMaterial({ color: hex, roughness: 0.85 });
}

export function* buildSkiArea(layout: WorldLayout, winter?: WinterMask): Steps<THREE.Group> {
  const group = new THREE.Group();
  if (!layout.network.edges.has('tremblant-station')) return group;

  // Les pistes : un ruban posé sur le relief, de la largeur de la piste.
  const pos: number[] = [];
  const idx: number[] = [];
  for (const [k, piste] of TREMBLANT_PISTES.entries()) {
    if (k % 10 === 0) yield;
    const pts = resample(toWorld(piste.line), PISTE_STEP_M);
    const half = piste.width / 2;
    const base = pos.length / 3;
    pts.forEach(([x, z], i) => {
      const a = pts[Math.max(0, i - 1)]!;
      const b = pts[Math.min(pts.length - 1, i + 1)]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / len;
      const nz = (b[0] - a[0]) / len;
      for (const side of [-1, 1]) {
        const px = x + nx * half * side;
        const pz = z + nz * half * side;
        pos.push(px, layout.groundY(px, pz) + PISTE_LIFT_M, pz);
      }
      if (i) idx.push(base + 2 * i - 2, base + 2 * i - 1, base + 2 * i, base + 2 * i - 1, base + 2 * i + 1, base + 2 * i);
    });
  }
  const pisteGeo = new THREE.BufferGeometry();
  pisteGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  pisteGeo.setIndex(idx);
  pisteGeo.computeVertexNormals();
  const pisteMat = solid(COLORS.piste);
  pisteMat.roughness = 1;
  // Le ruban est vu des deux côtés selon l'ordre de ses points : pas de face cachée.
  pisteMat.side = THREE.DoubleSide;
  pisteMat.polygonOffset = true;
  pisteMat.polygonOffsetFactor = -2;
  pisteMat.polygonOffsetUnits = -2;
  // En hiver, des couloirs de neige damée, plus blancs et plus lisses que la forêt enneigée autour.
  if (winter) coverWithSnow(pisteMat, winter, { flat: [0, 0.4], tone: PALETTE.snowLit, shade: PALETTE.snowLit });
  const pistes = new THREE.Mesh(pisteGeo, pisteMat);
  pistes.receiveShadow = true;
  group.add(pistes);

  // Les remontées : pylônes, deux brins de câble, cabines ou sièges, une gare à chaque bout.
  type Lot = { mesh: THREE.InstancedMesh };
  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ';
  const lot = (geo: THREE.BufferGeometry, hex: number, count: number): Lot => {
    const mesh = new THREE.InstancedMesh(geo, solid(hex), Math.max(1, count));
    mesh.count = 0;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    return { mesh };
  };
  const put = (l: Lot) => {
    dummy.updateMatrix();
    l.mesh.setMatrixAt(l.mesh.count++, dummy.matrix);
  };
  const pylons = lot(new THREE.BoxGeometry(0.7, 1, 0.7).translate(0, 0.5, 0), COLORS.pylon, 400);
  const arms = lot(new THREE.BoxGeometry(2 * CABLE_SPREAD_M + 0.8, 0.35, 0.5), COLORS.pylon, 400);
  const cables = lot(new THREE.BoxGeometry(0.08, 0.08, 1), COLORS.cable, 1200);
  const cabins = lot(new THREE.BoxGeometry(1.8, 2.1, 2.2).translate(0, -2.6, 0), COLORS.cabin, 800);
  const chairs = lot(new THREE.BoxGeometry(1.9, 0.5, 0.7).translate(0, -2.4, 0), COLORS.chair, 1600);
  const stations = lot(new THREE.BoxGeometry(10, 5, 8).translate(0, 2.5, 0), COLORS.station, 40);
  const roofs = lot(new THREE.BoxGeometry(11, 0.6, 9).translate(0, 5.3, 0), COLORS.roof, 40);

  for (const lift of TREMBLANT_LIFTS) {
    yield;
    const line = toWorld(lift.line);
    const height = CABLE_HEIGHT_M[lift.kind];
    // Les points d'appui du câble : les deux gares, les pylônes relevés, et d'autres là où une portée est trop longue.
    const marks = [...new Set([0, ...lift.pylons, line.length - 1])].sort((a, b) => a - b);
    const supports: Pt[] = [];
    marks.forEach((m, k) => {
      if (k) {
        const [ax, az] = line[marks[k - 1]!]!;
        const [bx, bz] = line[m]!;
        const n = Math.floor(Math.hypot(bx - ax, bz - az) / PYLON_GAP_M);
        for (let j = 1; j <= n; j++) supports.push([ax + ((bx - ax) * j) / (n + 1), az + ((bz - az) * j) / (n + 1)]);
      }
      supports.push(line[m]!);
    });
    const tops = supports.map(([x, z]) => ({ x, z, y: layout.groundY(x, z) + height }));
    const heading = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.atan2(b.z - a.z, b.x - a.x);
    tops.forEach((t, k) => {
      const ground = t.y - height;
      const h = heading(tops[Math.max(0, k - 1)]!, tops[Math.min(tops.length - 1, k + 1)]!);
      if (k === 0 || k === tops.length - 1) {
        // Une gare : un bâtiment de bois sous le câble.
        dummy.position.set(t.x, ground, t.z);
        dummy.rotation.set(0, Math.PI / 2 - h, 0);
        dummy.scale.set(1, 1, 1);
        put(stations);
        put(roofs);
        return;
      }
      dummy.position.set(t.x, ground - 0.5, t.z);
      dummy.rotation.set(0, Math.PI / 2 - h, 0);
      dummy.scale.set(1, height + 0.5, 1);
      put(pylons);
      dummy.position.set(t.x, t.y, t.z);
      dummy.scale.set(1, 1, 1);
      // Le bras porte les deux brins, en travers du câble.
      dummy.rotation.set(0, -h, 0);
      put(arms);
    });
    // Les brins, d'un appui au suivant, et ce qui y pend.
    for (const side of [1, -1]) {
      let along = side > 0 ? 0 : CABIN_EVERY_M / 2;
      for (let k = 1; k < tops.length; k++) {
        const a = tops[k - 1]!;
        const b = tops[k]!;
        const h = heading(a, b);
        const ox = -Math.sin(h) * CABLE_SPREAD_M * side;
        const oz = Math.cos(h) * CABLE_SPREAD_M * side;
        const flat = Math.hypot(b.x - a.x, b.z - a.z);
        const pitch = -Math.atan2(b.y - a.y, flat);
        dummy.position.set((a.x + b.x) / 2 + ox, (a.y + b.y) / 2, (a.z + b.z) / 2 + oz);
        dummy.rotation.set(pitch, Math.PI / 2 - h, 0);
        dummy.scale.set(1, 1, Math.hypot(flat, b.y - a.y));
        put(cables);
        const every = lift.kind === 'gondola' ? CABIN_EVERY_M : CHAIR_EVERY_M;
        const hang = lift.kind === 'gondola' ? cabins : chairs;
        dummy.scale.set(1, 1, 1);
        for (; along < flat; along += every) {
          const t = along / flat;
          dummy.position.set(a.x + (b.x - a.x) * t + ox, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t + oz);
          dummy.rotation.set(0, Math.PI / 2 - h, 0);
          if (hang.mesh.count < hang.mesh.instanceMatrix.count) put(hang);
        }
        along -= flat;
      }
    }
  }
  for (const l of [pylons, arms, cables, cabins, chairs, stations, roofs]) if (l.mesh.count) group.add(l.mesh);
  return group;
}
