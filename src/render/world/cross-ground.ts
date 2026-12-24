import * as THREE from 'three/webgpu';
import { smoothstep } from '../core/noise';
import { ALLEY_HALF_M, ALLEY_REACH_M, armPoints, type Alley, type Mouth } from './cross-streets';
import { roadCoords } from './ground-wear';
import { SIDEWALK_LIFT_M, SIDEWALK_OUT_M } from './street-layout';
import { ROAD_HALF, sideOf, type WorldLayout } from './world-layout';

/**
 * Le sol des rues transversales et des ruelles : chaussée, trottoirs, passages piétons, en géométries qui se fondent
 * avec celles du circuit (mêmes attributs que ses bandes, voir `world.ts`).
 */

/** La chaussée d'une rue transversale, au-dessus du sol, en m. */
const LIFT_M = 0.07;
/** Du circuit au sol : la hauteur de la route jusqu'à `NEAR_M` de l'axe, celle du terrain à partir de `FAR_M`, en m. */
const NEAR_M = 7;
const FAR_M = 12;
/** Longueur d'un morceau, le long d'une rue, en m. */
const STEP_M = 2;
/** Largeur d'un trottoir de rue transversale, en m. */
const WALK_M = 1.8;

type Point = { x: number; z: number; heading: number };

/** Hauteur d'une bande en (x, z) : celle du circuit près de lui, celle du sol plus loin, jamais sous le sol. */
export function surfaceY(layout: WorldLayout, x: number, z: number): number {
  const hit = layout.nearestRoad(x, z);
  const ground = layout.groundY(x, z);
  if (hit.dist >= FAR_M) return ground;
  const road = layout.y(hit.alt, x, z);
  return Math.max(ground, road + (ground - road) * smoothstep(NEAR_M, FAR_M, hit.dist));
}

/** Des bandes à la suite, avec leurs coordonnées de route. */
class Strips {
  private readonly pos: number[] = [];
  private readonly road: number[] = [];
  private readonly idx: number[] = [];

  /** Un quadrilatère : `a0`, `b0` au début, `a1`, `b1` à la fin (`a` à gauche de la marche). */
  quad(corners: [number, number, number][], latA: number, latB: number, s0: number, s1: number) {
    const base = this.pos.length / 3;
    for (const c of corners) this.pos.push(...c);
    this.road.push(...roadCoords(latA, latB, s0, s1, false));
    // L'ordre qui tourne la face vers le ciel, quel que soit le sens de la bande.
    const [a0, b0, a1] = corners as [[number, number, number], [number, number, number], [number, number, number]];
    const up = (b0[2] - a0[2]) * (a1[0] - a0[0]) - (b0[0] - a0[0]) * (a1[2] - a0[2]) > 0;
    if (up) this.idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    else this.idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }

  /** Une bande le long d'une suite de points, entre les écarts `latA` et `latB` de sa ligne, à `lift` (bord `latB` : `liftB`) au-dessus du sol. */
  along(layout: WorldLayout, line: readonly Point[], latA: number, latB: number, lift: number, keep: (x: number, z: number) => boolean = () => true, liftB = lift) {
    let last: [[number, number, number], [number, number, number], number] | undefined;
    let s = 0;
    for (const [i, p] of line.entries()) {
      // La direction lissée sur quelques mètres : dans un coude, le bord intérieur ne se replie pas sur lui-même.
      const [from, to] = [line[Math.max(0, i - 3)]!, line[Math.min(line.length - 1, i + 3)]!];
      const across = sideOf(line.length > 1 ? Math.atan2(to.z - from.z, to.x - from.x) : p.heading);
      const at = (lat: number) => [p.x + across.x * lat, p.z + across.z * lat] as const;
      const [a, b] = [at(latA), at(latB)];
      if (!keep(a[0], a[1]) || !keep(b[0], b[1])) {
        last = undefined;
        continue;
      }
      // Chaque bord à sa hauteur : au débouché, la bande suit la pente du circuit.
      const section: [[number, number, number], [number, number, number], number] = [[a[0], surfaceY(layout, a[0], a[1]) + lift, a[1]], [b[0], surfaceY(layout, b[0], b[1]) + liftB, b[1]], s];
      if (last) this.quad([last[0], last[1], section[0], section[1]], latA, latB, last[2], s);
      last = section;
      s += STEP_M;
    }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('roadUv', new THREE.Float32BufferAttribute(this.road, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

export function crossAsphalt(layout: WorldLayout, mouths: readonly Mouth[]): THREE.BufferGeometry {
  const strips = new Strips();
  for (const { arm } of mouths) {
    const half = arm.width / 2;
    // Depuis le bord du circuit : sa chaussée reste la sienne.
    const line = armPoints(arm, STEP_M).filter((p) => layout.nearestRoad(p.x, p.z).dist >= ROAD_HALF - 0.3);
    // En deux moitiés : sur un sol bombé, le milieu ne perce pas.
    for (const [a, b] of [[-half, 0], [0, half]] as const) strips.along(layout, line, a, b, LIFT_M);
  }
  return strips.geometry();
}

export function crossSidewalks(layout: WorldLayout, mouths: readonly Mouth[]): THREE.BufferGeometry {
  const strips = new Strips();
  // Le trottoir du circuit tient jusqu'à `SIDEWALK_OUT_M` ; celui de la rue prend la suite.
  const beyond = (x: number, z: number) => layout.nearestRoad(x, z).dist >= SIDEWALK_OUT_M - 0.3;
  for (const { arm } of mouths) {
    const line = armPoints(arm, STEP_M);
    const half = arm.width / 2;
    // Le bord côté rue descend jusqu'à la chaussée : pas de jour sous le trottoir.
    strips.along(layout, line, half, half + WALK_M, LIFT_M, beyond, SIDEWALK_LIFT_M);
    strips.along(layout, line, -half - WALK_M, -half, SIDEWALK_LIFT_M, beyond, LIFT_M);
  }
  return strips.geometry();
}

/** Les bandes blanches : en travers de chaque débouché, sur la ligne du trottoir ; et, aux feux, en travers du circuit. */
export function crosswalks(layout: WorldLayout, mouths: readonly Mouth[]): THREE.BufferGeometry {
  const strips = new Strips();
  const crossed: Mouth[] = [];
  /** Un rectangle peint sur la route `edge`, de `s0` à `s1`, entre les écarts `latA` et `latB`. */
  const bar = (edge: string, s0: number, s1: number, latA: number, latB: number, lift: number) => {
    const e = layout.network.edges.get(edge)!;
    const corners = [s0, s1].flatMap((s) => {
      const p = e.pointAt(s);
      const across = sideOf(e.headingAt(s));
      const y = layout.y(e.altitudeAt(s), p.x, p.z) + lift;
      return [latA, latB].map((lat) => [p.x + across.x * lat, y, p.z + across.z * lat] as [number, number, number]);
    });
    strips.quad(corners, latA, latB, s0, s1);
  };
  for (const m of mouths) {
    // En travers de la rue transversale, au niveau de sa chaussée.
    for (let s = m.from + 0.4; s + 0.5 <= m.to - 0.4; s += 1) bar(m.edge, s, s + 0.5, m.side * 5.2, m.side * 7.4, LIFT_M + 0.06);
    // En travers du circuit : aux feux seulement, une fois par carrefour, avant le débouché.
    if (!m.arm.signals || crossed.some((o) => o.edge === m.edge && Math.abs(o.s - m.s) < 25)) continue;
    crossed.push(m);
    for (let lat = -3; lat <= 2.5; lat += 1) bar(m.edge, m.from - 3.5, m.from - 0.8, lat, lat + 0.5, 0.065);
  }
  return strips.geometry();
}

export function alleyLanes(layout: WorldLayout, alleys: readonly Alley[]): THREE.BufferGeometry {
  const strips = new Strips();
  for (const a of alleys) {
    const e = layout.network.edges.get(a.edge)!;
    const p = e.pointAt(a.s);
    const across = sideOf(e.headingAt(a.s));
    const heading = Math.atan2(across.z * a.side, across.x * a.side);
    const line: Point[] = [];
    for (let lat = SIDEWALK_OUT_M - 0.1; lat <= ALLEY_REACH_M; lat += STEP_M) line.push({ x: p.x + across.x * a.side * lat, z: p.z + across.z * a.side * lat, heading });
    strips.along(layout, line, -ALLEY_HALF_M, ALLEY_HALF_M, 0.05);
  }
  return strips.geometry();
}
