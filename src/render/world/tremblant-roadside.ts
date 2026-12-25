import * as THREE from 'three/webgpu';
import {
  TREMBLANT_OPPOSITE,
  TREMBLANT_POWER,
  TREMBLANT_SPEEDS,
  TREMBLANT_STOPS,
  TREMBLANT_TRAIL,
} from '../../domain/course/courses/tremblant-roadside-data';
import { TREMBLANT_REGION } from '../../domain/course/courses/tremblant';
import { regionToWorld, type Edge } from '../../domain/course/network';
import type { Steps } from '../../shared/util/background';
import { readRibbons } from './baked-ribbons';
import { speedFaceMaterial, speedPlateGeometries, stopLineGeometry, stopSignGeometry } from './road-signs';
import { streetGeometry } from './street-parts';
import { forwardOf, ROAD_HALF, sideOf, type WorldLayout } from './world-layout';

/**
 * Le bord des routes de Mont-Tremblant, relevé dans OpenStreetMap (tools/routes/tremblant-roadside.mjs) : les lignes à
 * haute tension d'Hydro-Québec, la piste du P'tit Train du Nord, les panneaux de vitesse, d'arrêt et les feux, la
 * chaussée d'en face de la 117 ; les tranchées de roc de la 117, là où le relief mesuré domine la chaussée ; et le jour de
 * course : cônes et ravitaillements aux trois demi-tours. Les boîtes aux lettres sont posées par `tremblant-countryside.ts`.
 */

/** Route mesurée → route du réseau. */
export const EDGE: Record<string, string> = {
  station: 'tremblant-station',
  ryan: 'tremblant-ryan',
  route117: 'tremblant-117',
  jovite: 'tremblant-jovite',
  duplessis: 'tremblant-duplessis',
};
const TOWER_M = 28;
const WIRE_SPREAD_M = 5.5;
const TRAIL_HALF_M = 1.8;
const TRAIL_LIFT_M = 0.25;
/** Panneaux : distance à l'axe, en m. En deçà des poteaux électriques et des lampadaires (5,3 m) : aucun ne les masque. */
const SIGN_LAT_M = ROAD_HALF + 1.2;
/** Le mât d'un feu, plus loin : sa potence rejoint la chaussée. */
const LIGHT_LAT_M = ROAD_HALF + 2.2;
/** La ligne d'arrêt juste au-dessus du revêtement, en m. */
const STOP_LINE_LIFT_M = 0.09;
/** Les blocs des tranchées de roc : centre au sol, hauteur de la paroi, lacet et dévers. */
function tremblantCuts(layout: WorldLayout) {
  const cuts: { x: number; z: number; height: number; yaw: number; tilt: number }[] = [];
  const fast = layout.network.landmarks.filter((l) => l.kind === 'stretch' && l.character === 'highway' && l.edge.startsWith('tremblant'));
  for (const l of fast) {
    if (l.kind !== 'stretch') continue;
    const e = layout.network.edges.get(l.edge)!;
    for (let s = l.from + CUT_STEP_M; s < l.to - CUT_STEP_M; s += CUT_STEP_M) {
      const p = e.pointAt(s);
      const hd = e.headingAt(s);
      const side = sideOf(hd);
      const road = e.altitudeAt(s);
      for (const sgn of [1, -1]) {
        const above = layout.farAlt(p.x + side.x * sgn * CUT_PROBE_M, p.z + side.z * sgn * CUT_PROBE_M) - road;
        if (above < CUT_MIN_M) continue;
        cuts.push({
          x: p.x + side.x * sgn * CUT_LAT_M,
          z: p.z + side.z * sgn * CUT_LAT_M,
          height: Math.min(9, above),
          yaw: Math.PI / 2 - hd + Math.sin(s * 1.7),
          tilt: 0.3 * Math.sin(s),
        });
      }
    }
  }
  return cuts;
}

/** Les disques où rien n'est planté, pour que sapins et feuillus ne percent pas le roc : trois par bloc, sur sa longueur. */
export function tremblantCutClearings(layout: WorldLayout): { x: number; z: number; r: number }[] {
  if (!layout.network.edges.has('tremblant-station')) return [];
  const along = CUT_HALF_LENGTH_M * 0.65;
  return tremblantCuts(layout).flatMap((c) =>
    [-along, 0, along].map((d) => ({ x: c.x + Math.sin(c.yaw) * d, z: c.z + Math.cos(c.yaw) * d, r: CUT_HALF_WIDTH_M + CUT_TREE_MARGIN_M })),
  );
}

/** Tranchée de roc : relief mesuré à `CUT_PROBE_M` de l'axe plus haut que la chaussée de `CUT_MIN_M`. */
const CUT_PROBE_M = 18;
const CUT_MIN_M = 4;
const CUT_STEP_M = 9;
const CUT_LAT_M = ROAD_HALF + 7.5;
const CUT_HALF_WIDTH_M = 2.2;
const CUT_HALF_LENGTH_M = CUT_STEP_M * 0.7;
/** Place laissée autour d'un bloc pour la couronne d'un arbre. */
const CUT_TREE_MARGIN_M = 2;

const COLORS = {
  tower: 0x9aa0a6,
  wire: 0x30343a,
  trail: 0xc8b48a,
  asphalt: 0x6e7488,
  line: 0xf2f2ee,
  rock: 0x8f9298,
  cone: 0xf06a1d,
  table: 0x2f6db5,
};

type Pt = [number, number];
const toWorld = (flat: readonly number[]): Pt[] => {
  const out: Pt[] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) out.push(regionToWorld(TREMBLANT_REGION, flat[i]!, flat[i + 1]!));
  return out;
};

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

const solid = (hex: number) => new THREE.MeshStandardNodeMaterial({ color: hex, roughness: 0.85 });

/** Un ruban de sol : double face, légèrement avancé pour ne pas scintiller sur le relief. */
function ribbonMesh(g: THREE.BufferGeometry, hex: number): THREE.Mesh {
  const mat = solid(hex);
  mat.side = THREE.DoubleSide;
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -1;
  mat.polygonOffsetUnits = -1;
  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Les bords de route de Mont-Tremblant. `baked` : les rubans de la chaussée d'en face précalculés (`baked-ribbons.ts`),
 * qui coûtent presque tout ; sans eux, ils se calculent. Les rubans faits se retrouvent dans `group.userData.ribbons`.
 */
export function* buildTremblantRoadside(layout: WorldLayout, baked?: ArrayBuffer): Steps<THREE.Group> {
  const group = new THREE.Group();
  const ribbons: { name: string; geometry: THREE.BufferGeometry }[] = [];
  group.userData.ribbons = ribbons;
  if (!layout.network.edges.has('tremblant-station')) return group;
  const saved = baked ? readRibbons(baked) : undefined;
  const edgeOf = (road: string) => layout.network.edges.get(EDGE[road]!)!;
  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ';
  const lot = (geo: THREE.BufferGeometry, hex: number, count: number, shadows = true) => {
    const m = new THREE.InstancedMesh(geo, solid(hex), Math.max(1, count));
    m.count = 0;
    m.castShadow = shadows;
    m.receiveShadow = true;
    m.frustumCulled = false;
    return m;
  };
  const put = (m: THREE.InstancedMesh) => {
    dummy.updateMatrix();
    m.setMatrixAt(m.count++, dummy.matrix);
  };
  /** Une pièce unité (longueur 1 le long de z) tendue entre deux points. */
  const stretch = (m: THREE.InstancedMesh, a: THREE.Vector3, b: THREE.Vector3) => {
    const flat = Math.hypot(b.x - a.x, b.z - a.z);
    dummy.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    dummy.rotation.set(-Math.atan2(b.y - a.y, flat), Math.PI / 2 - Math.atan2(b.z - a.z, b.x - a.x), 0);
    dummy.scale.set(1, 1, Math.hypot(flat, b.y - a.y));
    put(m);
    dummy.scale.set(1, 1, 1);
  };
  /** Un ruban posé sur le sol le long de `line`, de demi-largeur `half`. */
  const drape = function* (lines: Pt[][], half: number, lift: number, hex: number): Steps<THREE.Mesh> {
    const pos: number[] = [];
    const idx: number[] = [];
    for (const line of lines) {
      yield;
      const pts = resample(line, 10);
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
          pos.push(px, layout.groundY(px, pz) + lift, pz);
        }
        if (i) idx.push(base + 2 * i - 2, base + 2 * i - 1, base + 2 * i, base + 2 * i - 1, base + 2 * i + 1, base + 2 * i);
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return ribbonMesh(g, hex);
  };
  /** Un ruban de la chaussée d'en face : relu du fichier s'il y est, calculé sinon. */
  const ribbon = function* (name: string, hex: number, build: () => Steps<THREE.Mesh>): Steps<THREE.Mesh> {
    const geometry = saved?.get(name);
    const mesh = geometry ? ribbonMesh(geometry, hex) : yield* build();
    ribbons.push({ name, geometry: mesh.geometry });
    return mesh;
  };

  // Lignes à haute tension : pylônes effilés, une console, trois conducteurs d'un pylône au suivant.
  const lines = TREMBLANT_POWER.map(toWorld);
  const towerCount = lines.reduce((n, l) => n + l.length, 0);
  const towers = lot(new THREE.CylinderGeometry(0.5, 2.6, 1, 4).translate(0, 0.5, 0), COLORS.tower, towerCount);
  const arms = lot(new THREE.BoxGeometry(2 * WIRE_SPREAD_M + 1, 0.5, 0.6), COLORS.tower, towerCount);
  const wires = lot(new THREE.BoxGeometry(0.06, 0.06, 1), COLORS.wire, 3 * towerCount, false);
  for (const line of lines) {
    yield;
    const tops = line.map(([x, z]) => new THREE.Vector3(x, layout.groundY(x, z) + TOWER_M, z));
    tops.forEach((t, k) => {
      const a = tops[Math.max(0, k - 1)]!;
      const b = tops[Math.min(tops.length - 1, k + 1)]!;
      const h = Math.atan2(b.z - a.z, b.x - a.x);
      dummy.position.set(t.x, t.y - TOWER_M - 0.5, t.z);
      dummy.rotation.set(0, Math.PI / 4 - h, 0);
      dummy.scale.set(1, TOWER_M + 0.5, 1);
      put(towers);
      dummy.scale.set(1, 1, 1);
      dummy.position.set(t.x, t.y - 1.5, t.z);
      dummy.rotation.set(0, -h, 0);
      put(arms);
    });
    for (let k = 1; k < tops.length; k++) {
      const a = tops[k - 1]!;
      const b = tops[k]!;
      const h = Math.atan2(b.z - a.z, b.x - a.x);
      for (const off of [-WIRE_SPREAD_M, 0, WIRE_SPREAD_M]) {
        const o = new THREE.Vector3(-Math.sin(h) * off, -2, Math.cos(h) * off);
        stretch(wires, a.clone().add(o), b.clone().add(o));
      }
    }
  }
  group.add(towers, arms, wires);
  yield;

  // La piste du P'tit Train du Nord, en poussière de pierre.
  group.add(yield* drape(TREMBLANT_TRAIL.map(toWorld), TRAIL_HALF_M, TRAIL_LIFT_M, COLORS.trail));
  yield;

  // La chaussée d'en face de la 117 : asphalte et lignes de rive.
  const opposite = TREMBLANT_OPPOSITE.map((o) => ({ line: toWorld(o.line), half: (o.lanes * 3.6) / 2 + 0.5 }));
  // Un seul maillage pour l'asphalte, un seul pour les lignes de rive.
  if (opposite.length) {
    // Toutes les chaussées d'en face ont deux voies : une seule demi-largeur.
    group.add(yield* ribbon('asphalt', COLORS.asphalt, () => drape(opposite.map((o) => o.line), opposite[0]!.half, 0.12, COLORS.asphalt)));
    group.add(
      yield* ribbon('lines', COLORS.line, () => {
        const edges: Pt[][] = [];
        for (const o of opposite) {
          for (const side of [-1, 1]) {
            edges.push(
              resample(o.line, 10).map(([x, z], i, pts): Pt => {
                const a = pts[Math.max(0, i - 1)]!;
                const b = pts[Math.min(pts.length - 1, i + 1)]!;
                const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
                return [x - ((b[1] - a[1]) / len) * (o.half - 0.6) * side, z + ((b[0] - a[0]) / len) * (o.half - 0.6) * side];
              }),
            );
          }
        }
        return drape(edges, 0.08, 0.16, COLORS.line);
      }),
    );
  }
  yield;

  // Panneaux : limites de vitesse dans chaque sens, arrêts et feux. Chacun est tourné vers qui arrive, à sa droite.
  const prev = new Map<string, number>();
  const speeds: { kmh: number; e: Edge; s: number; forward: boolean }[] = [];
  for (const v of TREMBLANT_SPEEDS) {
    const e = edgeOf(v.road);
    const s = Math.min(Math.max(v.s, 30), e.lengthM - 30);
    speeds.push({ kmh: v.kmh, e, s, forward: true });
    const before = prev.get(v.road);
    if (before) speeds.push({ kmh: before, e, s, forward: false });
    prev.set(v.road, v.kmh);
  }
  const stand = (m: THREE.InstancedMesh, e: Edge, s: number, forward: boolean) => {
    const p = e.pointAt(s);
    const hd = e.headingAt(s);
    const side = sideOf(hd);
    const lat = (forward ? -1 : 1) * SIGN_LAT_M;
    const x = p.x + side.x * lat;
    const z = p.z + side.z * lat;
    const ahead = forwardOf(hd);
    const way = forward ? -1 : 1;
    dummy.position.set(x, layout.groundY(x, z) - 0.1, z);
    // La face (+x) regarde à contresens.
    dummy.rotation.set(0, Math.atan2(-ahead.z * way, ahead.x * way), 0);
    put(m);
  };
  const painted = (geo: THREE.BufferGeometry, count: number) => {
    const m = lot(geo, 0xffffff, count);
    (m.material as THREE.MeshStandardNodeMaterial).vertexColors = true;
    return m;
  };

  const plate = speedPlateGeometries();
  const backs = painted(plate.back, speeds.length);
  group.add(backs);
  for (const kmh of new Set(speeds.map((v) => v.kmh))) {
    const same = speeds.filter((v) => v.kmh === kmh);
    const faces = new THREE.InstancedMesh(plate.face, speedFaceMaterial(kmh), same.length);
    faces.name = `speed-${kmh}`;
    faces.count = 0;
    faces.receiveShadow = true;
    faces.frustumCulled = false;
    for (const v of same) {
      stand(faces, v.e, v.s, v.forward);
      stand(backs, v.e, v.s, v.forward);
    }
    group.add(faces);
  }

  const stopsOf = (kind: 'stop' | 'lights') =>
    TREMBLANT_STOPS.filter((st) => st.kind === kind).map((st) => {
      const e = edgeOf(st.road);
      return { e, s: Math.min(Math.max(st.s, 10), e.lengthM - 10) };
    });
  const halts = stopsOf('stop');
  const stopSigns = painted(stopSignGeometry(), 2 * halts.length);
  stopSigns.name = 'stop-signs';
  // La ligne barre la voie de qui s'arrête, à la hauteur de son panneau.
  const stopLines = painted(stopLineGeometry(ROAD_HALF - 0.5), 2 * halts.length);
  stopLines.name = 'stop-lines';
  stopLines.castShadow = false;
  for (const { e, s } of halts) {
    for (const forward of [true, false]) {
      stand(stopSigns, e, s, forward);
      const p = e.pointAt(s);
      const hd = e.headingAt(s);
      const side = sideOf(hd);
      const lat = ((forward ? -1 : 1) * ROAD_HALF) / 2;
      dummy.position.set(p.x + side.x * lat, layout.y(e.altitudeAt(s), p.x, p.z) + STOP_LINE_LIFT_M, p.z + side.z * lat);
      dummy.rotation.set(0, -hd, 0);
      put(stopLines);
    }
  }

  // Les feux : la potence jaune de Montréal, au-dessus de la chaussée.
  const signals = stopsOf('lights');
  const lights = painted(streetGeometry('light'), 2 * signals.length);
  lights.name = 'traffic-lights';
  for (const { e, s } of signals) {
    for (const forward of [true, false]) {
      const p = e.pointAt(s);
      const side = sideOf(e.headingAt(s));
      const way = forward ? -1 : 1;
      const x = p.x + side.x * way * LIGHT_LAT_M;
      const z = p.z + side.z * way * LIGHT_LAT_M;
      dummy.position.set(x, layout.groundY(x, z) - 0.1, z);
      // Son bras (+x) vers l'axe de la route.
      dummy.rotation.set(0, Math.atan2(side.z * way, -side.x * way), 0);
      put(lights);
    }
  }
  group.add(stopSigns, stopLines, lights);
  yield;

  // Tranchées de roc le long de la voie rapide : là où le relief mesuré, à côté, domine la chaussée.
  const cuts = tremblantCuts(layout);
  const rock = lot(new THREE.DodecahedronGeometry(1, 0), COLORS.rock, cuts.length);
  for (const c of cuts) {
    dummy.position.set(c.x, layout.groundY(c.x, c.z) + c.height * 0.3, c.z);
    dummy.rotation.set(c.tilt, c.yaw, 0);
    dummy.scale.set(CUT_HALF_WIDTH_M, c.height * 0.75, CUT_HALF_LENGTH_M);
    put(rock);
  }
  yield;
  dummy.scale.set(1, 1, 1);
  if (rock.count) group.add(rock);

  // Le jour de course : cônes autour des trois placettes de demi-tour, une table de ravitaillement à chacune.
  const cones = lot(new THREE.ConeGeometry(0.25, 0.75, 8).translate(0, 0.37, 0), COLORS.cone, 120);
  const tables = lot(new THREE.BoxGeometry(2.4, 0.9, 0.8).translate(0, 0.45, 0), COLORS.table, 6);
  for (const id of ['tremblant-labelle', 'tremblant-saint-jovite', 'tremblant-lac-superieur']) {
    const n = layout.network.nodes.get(id);
    if (!n) continue;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const x = n.x + Math.cos(a) * 4;
      const z = n.z + Math.sin(a) * 4;
      dummy.position.set(x, layout.groundY(x, z), z);
      dummy.rotation.set(0, 0, 0);
      put(cones);
    }
    const into = layout.network.incident(id)[0];
    if (into) {
      const s = into.to.id === id ? into.lengthM - 45 : 45;
      const p = into.pointAt(s);
      const hd = into.headingAt(s);
      const side = sideOf(hd);
      for (const sgn of [1, -1]) {
        const x = p.x + side.x * sgn * (ROAD_HALF + 2.5);
        const z = p.z + side.z * sgn * (ROAD_HALF + 2.5);
        dummy.position.set(x, layout.groundY(x, z), z);
        dummy.rotation.set(0, Math.PI / 2 - hd, 0);
        put(tables);
      }
    }
  }
  group.add(cones, tables);
  return group;
}
