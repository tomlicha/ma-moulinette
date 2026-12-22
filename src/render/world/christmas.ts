import * as THREE from 'three/webgpu';
import type { Steps } from '../../shared/util/background';
import { mulberry32 } from '../core/noise';
import { POLE_LAT_M, type ChristmasLayout, type Spot } from './christmas-layout';
import { BULBS, fairyBulbsSteps, fairyMaterials, firRopeSteps } from './fairy-lights';
import { Kit } from './places';

/**
 * Le décor de Noël à l'image : sapins à facettes avec boules, étoile et cadeaux, sucres d'orge, bonshommes de neige et
 * la guirlande commune (`fairy-lights.ts`) sur les sapins et en arches sur la route, qui clignote dans la carte graphique. Chaque forme n'est construite qu'une fois ; le monde est
 * découpé en cases, et seules celles proches du cycliste sont dessinées : le décor est dense sans peser.
 */

export interface Christmas {
  group: THREE.Group;
  /** N'affiche que le décor proche de (x, z). */
  update(x: number, z: number): void;
}

const COLORS = {
  needles: [0x2f7d4f, 0x35895a, 0x277048],
  trunk: 0x6e5236,
  snow: 0xf4f7fa,
  red: 0xd9363b,
  white: 0xf5f2ea,
  gold: 0xffd23f,
  green: 0x2fae66,
  blue: 0x3b82d6,
  coal: 0x22252c,
  carrot: 0xf0862a,
};
/** Hauteur des guirlandes au-dessus de la route, à leurs poteaux et au plus bas, en m. */
const GARLAND_TOP_M = 5.4;
const GARLAND_SAG_M = 1;
/** Au-delà, halos et cordons des sapins ne se voient plus : on les épargne à la carte graphique, en m. */
const HALO_VISIBLE_M = 250;
/** Côté d'une case, et distance au-delà de laquelle elle n'est plus dessinée, en m. */
const CELL_M = 300;
const VISIBLE_M = 650;

const TIERS = [
  { y: 1.1, r: 3.1, h: 3.4 },
  { y: 3, r: 2.4, h: 3 },
  { y: 4.8, r: 1.6, h: 2.6 },
];

/** Un sapin décoré, posé à l'origine : trois étages, boules, étoile. */
function tree(rand: () => number): Kit {
  const k = new Kit();
  k.add(new THREE.CylinderGeometry(0.45, 0.6, 2, 6), COLORS.trunk, 0, 0.4, 0);
  TIERS.forEach((t, i) => {
    k.add(new THREE.ConeGeometry(t.r, t.h, 8), COLORS.needles[i]!, 0, t.y + t.h / 2, 0, rand() * Math.PI);
    // Les boules, en couronne un peu au-dessus du bord de l'étage.
    const n = 9 - i * 2;
    for (let j = 0; j < n; j++) {
      const a = (j / n) * Math.PI * 2 + i;
      const r = t.r * 0.8;
      k.add(new THREE.OctahedronGeometry(0.26, 0), BULBS[(i + j) % BULBS.length]!, Math.cos(a) * r, t.y + t.h * 0.22, Math.sin(a) * r);
    }
  });
  k.add(new THREE.OctahedronGeometry(0.62, 0).scale(1, 1.25, 0.45), COLORS.gold, 0, 7.9, 0);
  return k;
}

/** Trois cadeaux posés ensemble. */
function gifts(): Kit {
  const k = new Kit();
  const boxes = [
    { x: 0, z: 0, s: 0.9, c: COLORS.red },
    { x: 0.95, z: 0.35, s: 0.6, c: COLORS.blue },
    { x: -0.3, z: 0.9, s: 0.7, c: COLORS.green },
  ];
  for (const b of boxes) {
    k.box(b.s, b.s * 0.8 + 0.3, b.s, b.x, -0.3, b.z, b.c, b.x);
    k.box(b.s * 0.18, b.s * 0.8 + 0.33, b.s * 1.02, b.x, -0.3, b.z, COLORS.gold, b.x);
  }
  return k;
}

/** Un sucre d'orge : un poteau rayé rouge et blanc, coiffé d'une boule dorée, haut de `height` m. */
function cane(height: number): Kit {
  const k = new Kit();
  const band = height / Math.ceil(height / 0.5);
  for (let i = 0; i * band < height - 0.01; i++) k.add(new THREE.CylinderGeometry(0.13, 0.13, band, 6), i % 2 ? COLORS.white : COLORS.red, 0, i * band + band / 2 - 0.3, 0);
  k.add(new THREE.IcosahedronGeometry(0.26, 0), COLORS.gold, 0, height - 0.2, 0);
  return k;
}

/** Un bonhomme de neige : trois boules, un chapeau, un nez en carotte, une écharpe. */
function snowman(): Kit {
  const k = new Kit();
  const ball = (r: number, y: number) => k.add(new THREE.IcosahedronGeometry(r, 1), COLORS.snow, 0, y, 0);
  ball(0.85, 0.55);
  ball(0.6, 1.65);
  ball(0.42, 2.45);
  k.add(new THREE.CylinderGeometry(0.34, 0.34, 0.5, 8), COLORS.coal, 0, 3.02, 0);
  k.add(new THREE.CylinderGeometry(0.55, 0.55, 0.08, 8), COLORS.coal, 0, 2.8, 0);
  k.add(new THREE.ConeGeometry(0.09, 0.5, 6).rotateX(Math.PI / 2), COLORS.carrot, 0, 2.45, 0.62);
  for (const x of [-0.15, 0.15]) k.add(new THREE.OctahedronGeometry(0.06, 0), COLORS.coal, x, 2.6, 0.38);
  k.add(new THREE.TorusGeometry(0.42, 0.11, 5, 10).rotateX(Math.PI / 2), COLORS.red, 0, 2.1, 0);
  return k;
}

/** Les trois géométries d'une guirlande : cordon de rameaux, ampoules, halos. */
interface LightsShape {
  rope: THREE.BufferGeometry;
  core: THREE.BufferGeometry;
  halo: THREE.BufferGeometry;
}

/** L'arche de guirlande au-dessus de la route, le long de x, entre ses deux poteaux. */
function* roadArch(rand: () => number): Steps<LightsShape> {
  const at = (t: number, turn: number, r: number) =>
    new THREE.Vector3((t * 2 - 1) * POLE_LAT_M, GARLAND_TOP_M - GARLAND_SAG_M * 4 * t * (1 - t) + Math.cos(turn) * r, Math.sin(turn) * r);
  const spots = [];
  for (let s = 0; s < 3; s++) {
    for (let k = 0; k < 34; k++) {
      const t = (k + 0.5) / 34;
      spots.push({ p: at(t, t * 8 * Math.PI * 2 + (s / 3) * Math.PI * 2, 0.34), color: BULBS[(k + s) % BULBS.length]! });
    }
  }
  const rope = yield* firRopeSteps(at, 150, 0.2, 0.18, rand);
  return { rope, ...(yield* fairyBulbsSteps(spots, 0.1, 0.26)) };
}

/** La guirlande enroulée autour d'un sapin, posée sur le contour de ses trois étages. */
function* treeLights(rand: () => number): Steps<LightsShape> {
  /** Un point de la spirale à l'avancée `t` (0 en bas, 1 en haut), sur le contour des étages. */
  const spiral = (t: number) => {
    // Plus de tours par mètre en haut, où le sapin est étroit : les ampoules restent régulièrement espacées.
    const u = 1 - Math.sqrt(1 - t * 0.96);
    const y = 1.3 + u * 5.9;
    const r = Math.max(0.2, ...TIERS.map((tier) => (y >= tier.y ? tier.r * (1 - (y - tier.y) / tier.h) : 0))) + 0.25;
    const a = u * 5 * Math.PI * 2;
    return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  };
  const at = (t: number, turn: number, r: number) => spiral(t).add(new THREE.Vector3(0, Math.sin(turn) * r, 0)).add(spiral(t).setY(0).normalize().multiplyScalar(Math.cos(turn) * r));
  const count = 110;
  const spots = Array.from({ length: count }, (_, i) => {
    const t = (i + 0.5) / count;
    // En quinconce de part et d'autre du cordon, un peu devant lui.
    return { p: at(t, i % 2 ? 0.8 : -0.8, 0.22), color: BULBS[i % BULBS.length]! };
  });
  const rope = yield* firRopeSteps(at, 220, 0.1, 0.15, rand);
  return { rope, ...(yield* fairyBulbsSteps(spots, 0.13, 0.3, 0)) };
}

/** Les places rangées par case. */
function cells<T>(items: readonly T[], at: (item: T) => Spot): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of items) {
    const p = at(item);
    const key = `${Math.floor(p.x / CELL_M)},${Math.floor(p.z / CELL_M)}`;
    const list = out.get(key);
    if (list) list.push(item);
    else out.set(key, [item]);
  }
  return out;
}

export function* buildChristmas(places: ChristmasLayout): Steps<Christmas> {
  const group = new THREE.Group();
  const parts: { x: number; z: number; group: THREE.Group }[] = [];
  const byKey = new Map<string, THREE.Group>();
  const cellGroup = (key: string): THREE.Group => {
    let g = byKey.get(key);
    if (!g) {
      g = new THREE.Group();
      byKey.set(key, g);
      group.add(g);
      const [i, j] = key.split(',').map(Number) as [number, number];
      parts.push({ x: (i + 0.5) * CELL_M, z: (j + 0.5) * CELL_M, group: g });
    }
    return g;
  };

  const solid = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.9 });
  const dummy = new THREE.Object3D();
  /** Une instance de `geo` à chaque place. */
  const scatter = function* (geo: THREE.BufferGeometry, spots: readonly Spot[], shadows: boolean, scaled = true): Steps {
    for (const [key, list] of cells(spots, (s) => s)) {
      const mesh = new THREE.InstancedMesh(geo, solid, list.length);
      list.forEach((s, i) => {
        dummy.position.set(s.x, s.y, s.z);
        dummy.rotation.set(0, s.yaw, 0);
        dummy.scale.setScalar(scaled ? s.scale : 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      cellGroup(key).add(mesh);
      yield; // une case à la fois : des milliers d'instances en tout
    }
  };
  const geometry = (k: Kit) => k.mesh().geometry;
  const treeGeo = geometry(tree(mulberry32(2512)));
  yield;
  yield* scatter(treeGeo, places.trees, true);
  const giftGeo = geometry(gifts());
  yield;
  yield* scatter(giftGeo, places.gifts, false);
  const snowmanGeo = geometry(snowman());
  yield;
  yield* scatter(snowmanGeo, places.snowmen, true);
  const caneGeo = geometry(cane(2.2));
  yield;
  yield* scatter(caneGeo, places.canes, false);
  const garlandPoleGeo = geometry(cane(GARLAND_TOP_M + 0.6));
  yield;
  yield* scatter(garlandPoleGeo, places.garlands.flatMap((g) => [g.a, g.b]), false, false);

  const lights = fairyMaterials();
  yield;
  /** Les halos (et les cordons enroulés aux sapins), avec leur case : masqués de loin. */
  const details: { x: number; z: number; mesh: THREE.InstancedMesh }[] = [];
  /** Une instance de la guirlande `geo` à chaque place, rangée par case. */
  const hang = function* (shape: LightsShape, spots: readonly Spot[], fineRope: boolean): Steps {
    for (const [key, list] of cells(spots, (s) => s)) {
      const add = (geo: THREE.BufferGeometry, material: THREE.Material) => {
        const mesh = new THREE.InstancedMesh(geo, material, list.length);
        list.forEach((s, i) => {
          dummy.position.set(s.x, s.y, s.z);
          dummy.rotation.set(0, s.yaw, 0);
          dummy.scale.setScalar(s.scale);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
        });
        mesh.computeBoundingSphere();
        cellGroup(key).add(mesh);
        return mesh;
      };
      const rope = add(shape.rope, lights.rope);
      add(shape.core, lights.core);
      const halo = add(shape.halo, lights.halo);
      halo.renderOrder = 2;
      const [i, j] = key.split(',').map(Number) as [number, number];
      for (const mesh of fineRope ? [halo, rope] : [halo]) details.push({ x: (i + 0.5) * CELL_M, z: (j + 0.5) * CELL_M, mesh });
      yield;
    }
  };
  const treeLightsShape = yield* treeLights(mulberry32(2612));
  yield;
  yield* hang(treeLightsShape, places.trees, true);
  const roadArchShape = yield* roadArch(mulberry32(2412));
  yield;
  yield* hang(
    roadArchShape,
    places.garlands.map((g) => ({ x: (g.a.x + g.b.x) / 2, y: g.y, z: (g.a.z + g.b.z) / 2, yaw: Math.atan2(g.a.z - g.b.z, g.b.x - g.a.x), scale: 1 })),
    false,
  );
  yield;

  const update = (x: number, z: number) => {
    for (const p of parts) p.group.visible = Math.hypot(p.x - x, p.z - z) < VISIBLE_M + CELL_M * 0.7;
    for (const h of details) h.mesh.visible = Math.hypot(h.x - x, h.z - z) < HALO_VISIBLE_M + CELL_M * 0.7;
  };
  return { group, update };
}
