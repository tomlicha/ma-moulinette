import * as THREE from 'three/webgpu';
import { color, exp, float, mix, positionWorld, sin, smoothstep, time, uniform, vec3 } from 'three/tsl';
import type { Edge } from '../../../domain/course/network';
import { merge } from '../../core/geometry-utils';
import type { CabinPose } from '../cable-car';
import { forwardOf, type WorldLayout } from '../world-layout';
import { buildCelestialCabin } from './cabin';
import { asColor, disc, galaxyFloorMaterial, glowMaterial, goldMaterial, starGeometry, tinted, tubes } from './celestial';
import { cosmicVeil } from './ride-envelope';
import { stardust } from './stardust';

/**
 * L'ascenseur céleste à l'image : une rose des étoiles au pied, une colonne en double hélice semée d'étoiles qui
 * s'allument au passage de la cabine, la Gare céleste là-haut et son arche, et la cabine qui monte. Pendant la montée,
 * des étoiles filent le long de la cabine.
 */

export const LIFT_RADIUS_M = 8.4;
/**
 * Rayon de la cabine, en m à l'image : assez large pour que la caméra, 6,5 m au plus de l'axe de la colonne aux deux
 * bouts, passe par la trémie de la Gare sans traverser son plancher.
 */
export const CABIN_RADIUS_M = 7.4;
const APEX_M = 6.4;
const BASE_RADIUS_M = LIFT_RADIUS_M + 1.5;
export const GARE_RADIUS_M = 12.5;
/** Un anneau tous les `RING_M`, un tour d'hélice tous les `TURN_M`, une étoile tous les `BEAD_M` sur chaque brin. */
const RING_M = 24;
const TURN_M = 36;
const BEAD_M = 3.6;
/** Au-delà, le détail de la cabine ne se voit plus : elle n'est pas dessinée. */
const CABIN_SEEN_M = 900;
const STAR_COLORS = [0xfff1b8, 0x9fe8ff, 0xffa6e2, 0xc9b6ff];

export interface SkyElevator {
  group: THREE.Group;
  /**
   * `pose` : la cabine pendant le trajet ; sans elle, elle attend à la gare la plus proche en hauteur du cycliste
   * (`rider`), pour que la trémie ne reste pas béante sous ses roues.
   */
  update(dtS: number, pose?: CabinPose, rider?: { x: number; y: number; z: number }): void;
}

/** Écart entre deux caps, dans [-π, π]. */
const turnTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** Des étoiles sur des bornes autour d'une plateforme, sauf là où passent les routes (`open`, caps à laisser libres). */
function bollards(radius: number, height: number, count: number, open: number[]): { posts: THREE.BufferGeometry; lights: THREE.BufferGeometry } {
  const posts: THREE.BufferGeometry[] = [];
  const lights: THREE.BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    if (open.some((h) => Math.abs(turnTo(a, h)) < 0.55)) continue;
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    posts.push(new THREE.CylinderGeometry(0.07, 0.14, height, 6).translate(x, height / 2, z));
    posts.push(new THREE.TorusGeometry(0.32, 0.035, 4, 16).rotateX(Math.PI / 2).translate(x, height - 0.05, z));
    lights.push(tinted(starGeometry(5, 0.42, 0.17, 0.12).rotateY(Math.PI / 2 - a).translate(x, height + 0.46, z), STAR_COLORS[i % STAR_COLORS.length]!));
  }
  return { posts: merge(posts), lights: merge(lights) };
}

/** L'arche de la Gare : deux montants d'or qui se rejoignent au-dessus de la route, semés d'étoiles. */
function starGate(radius: number): { frame: THREE.BufferGeometry; lights: THREE.BufferGeometry } {
  const curve = (r: number) => new THREE.CatmullRomCurve3(Array.from({ length: 17 }, (_, i) => new THREE.Vector3(Math.cos((i / 16) * Math.PI) * r, Math.sin((i / 16) * Math.PI) * r * 0.95, 0)));
  const lights: THREE.BufferGeometry[] = [tinted(starGeometry(8, 1.25, 0.42, 0.25).translate(0, radius * 0.95 + 1.1, 0), 0xfff0b8)];
  for (let i = 1; i < 12; i++) {
    const a = (i / 12) * Math.PI;
    if (Math.abs(a - Math.PI / 2) < 0.2) continue;
    lights.push(tinted(starGeometry(4, 0.34, 0.1, 0.1).translate(Math.cos(a) * radius * 1.08, Math.sin(a) * radius * 1.03, 0), STAR_COLORS[i % STAR_COLORS.length]!));
  }
  return { frame: tubes([curve(radius), curve(radius * 1.16)], 0.13, 48, 6), lights: merge(lights) };
}

export function buildSkyElevator(layout: WorldLayout, lift: Edge): SkyElevator {
  const group = new THREE.Group();
  const x = lift.from.x;
  const z = lift.from.z;
  const yBottom = layout.y(lift.from.altitude, lift.from.x, lift.from.z);
  const yTop = layout.y(lift.to.altitude, lift.to.x, lift.to.z);
  const height = yTop - yBottom;
  const inHeading = lift.headingAt(0);
  const outHeading = lift.headingAt(lift.lengthM);
  const gold = goldMaterial();
  const lamps = glowMaterial(1.35);
  const empty = float(0);

  const floorAt = (y: number, geo: THREE.BufferGeometry, radius: number, spin: number) => {
    const m = new THREE.Mesh(geo, galaxyFloorMaterial(radius, empty, spin));
    m.position.set(x, y, z);
    return m;
  };
  const at = <T extends THREE.Object3D>(o: T, y: number): T => {
    o.position.set(x, y, z);
    return o;
  };

  // En bas, la rose des étoiles au bout de la Jetée.
  // Au-dessus de l'asphalte de la Jetée (posé 4 cm au-dessus de la route), sinon la rose disparaît dessous.
  const base = floorAt(yBottom + 0.06, disc(BASE_RADIUS_M, 0.6), BASE_RADIUS_M, 0.08);
  const baseRim = new THREE.TorusGeometry(BASE_RADIUS_M, 0.2, 6, 64).rotateX(Math.PI / 2).translate(0, 0.08, 0);
  const basePosts = bollards(BASE_RADIUS_M + 0.6, 1.9, 14, [inHeading + Math.PI, outHeading]);

  // En haut, la Gare céleste : un anneau de galaxie percé d'une trémie, que la cabine vient boucher.
  const hole = CABIN_RADIUS_M + 0.15;
  const ring = new THREE.LatheGeometry(
    [new THREE.Vector2(hole, 0), new THREE.Vector2(GARE_RADIUS_M, 0), new THREE.Vector2(GARE_RADIUS_M * 0.92, -0.7), new THREE.Vector2(hole, -0.7), new THREE.Vector2(hole, 0)],
    64,
  );
  // Vue de dessus, la face du haut de la révolution regarde vers le bas : on la retourne.
  ring.scale(-1, 1, 1);
  const gare = floorAt(yTop - 0.02, ring, GARE_RADIUS_M, -0.05);
  const gareRim = merge([GARE_RADIUS_M, hole].map((r) => new THREE.TorusGeometry(r, 0.18, 6, 64).rotateX(Math.PI / 2).translate(0, 0.08, 0)));
  const garePosts = bollards(GARE_RADIUS_M - 0.7, 2.6, 16, [outHeading]);
  // L'arche, au départ de la route du ciel.
  const gate = starGate(5.6);
  const out = forwardOf(outHeading);
  const gateAt = (mesh: THREE.Mesh) => {
    mesh.position.set(x + out.x * (GARE_RADIUS_M + 1.5), yTop, z + out.z * (GARE_RADIUS_M + 1.5));
    mesh.rotation.y = Math.PI / 2 - outHeading;
    return mesh;
  };
  group.add(
    base,
    at(new THREE.Mesh(baseRim, gold), yBottom),
    at(new THREE.Mesh(basePosts.posts, gold), yBottom),
    at(new THREE.Mesh(basePosts.lights, lamps), yBottom),
    gare,
    at(new THREE.Mesh(gareRim, gold), yTop),
    at(new THREE.Mesh(garePosts.posts, gold), yTop),
    at(new THREE.Mesh(garePosts.lights, lamps), yTop),
    gateAt(new THREE.Mesh(gate.frame, gold)),
    gateAt(new THREE.Mesh(gate.lights, lamps)),
  );

  // La colonne : elle s'allume à mesure que la cabine monte, avec une bouffée de lumière à sa hauteur.
  const cabinAt = uniform(yBottom);
  const reached = smoothstep(-6, 8, cabinAt.sub(positionWorld.y));
  const flash = exp(positionWorld.y.sub(cabinAt).sub(3).abs().mul(-0.16));
  const columnMaterial = (idle: number, lit: number) => {
    const mat = new THREE.MeshBasicNodeMaterial();
    const run = sin(positionWorld.y.mul(0.35).sub(time.mul(3.2))).mul(0.5).add(0.5).pow(6);
    mat.colorNode = asColor(mix(color(idle), color(lit), reached).mul(float(0.6).add(run.mul(0.6))).add(color(0xffd9a0).mul(flash.mul(0.25))));
    return mat;
  };
  const steps = Math.ceil((height / TURN_M) * 10);
  const strand = (phase: number) =>
    new THREE.CatmullRomCurve3(
      Array.from({ length: steps + 1 }, (_, i) => {
        const y = (i / steps) * height;
        const a = (y / TURN_M) * Math.PI * 2 + phase;
        return new THREE.Vector3(x + Math.cos(a) * LIFT_RADIUS_M, yBottom + y, z + Math.sin(a) * LIFT_RADIUS_M);
      }),
    );
  // Les deux brins partent sur les côtés de la route qui arrive : bas sur l'axe, l'un passerait devant la caméra.
  const arrive = forwardOf(inHeading);
  const aside = Math.atan2(-arrive.z, -arrive.x) + Math.PI / 2;
  const helix = new THREE.Mesh(tubes([strand(aside), strand(aside + Math.PI)], 0.065, Math.ceil((height / TURN_M) * 20), 4), columnMaterial(0x8a7fd0, 0xffc860));

  const rings: number[] = [];
  for (let y = yBottom + 14; y < yTop - 8; y += RING_M) rings.push(y);
  const ringMesh = new THREE.InstancedMesh(new THREE.TorusGeometry(LIFT_RADIUS_M, 0.07, 4, 64).rotateX(Math.PI / 2), columnMaterial(0x5a4fa8, 0x6fd0ff), rings.length);
  const dummy = new THREE.Object3D();
  rings.forEach((y, i) => {
    dummy.position.set(x, y, z);
    dummy.updateMatrix();
    ringMesh.setMatrixAt(i, dummy.matrix);
  });

  const beadCount = Math.floor((height - 6) / BEAD_M) * 2;
  const beadMat = new THREE.MeshBasicNodeMaterial();
  beadMat.colorNode = asColor(vec3(1, 1, 1).mul(mix(float(0.55), float(1.5), reached).add(flash)));
  const beads = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.2).scale(1, 1.7, 1), beadMat, beadCount);
  const tone = new THREE.Color();
  for (let i = 0; i < beadCount; i++) {
    const y = 4 + Math.floor(i / 2) * BEAD_M;
    const a = (y / TURN_M) * Math.PI * 2 + aside + (i % 2) * Math.PI;
    dummy.position.set(x + Math.cos(a) * LIFT_RADIUS_M, yBottom + y, z + Math.sin(a) * LIFT_RADIUS_M);
    dummy.rotation.set(0, i, 0);
    const big = i % 11 === 0 ? 1.5 : 1;
    dummy.scale.setScalar(big);
    dummy.updateMatrix();
    beads.setMatrixAt(i, dummy.matrix);
    beads.setColorAt(i, tone.setHex(STAR_COLORS[(i * 7) % STAR_COLORS.length]!));
  }
  group.add(helix, ringMesh, beads);

  // Les étoiles qui filent le long de la cabine : c'est elle qui monte, elles restent sur place.
  const rush = uniform(0);
  const streaks = stardust({
    count: 170,
    seed: 23,
    tall: 6,
    place: (s) => {
      const fall = time.mul(s.c.mul(0.25).add(0.35)).add(s.b).fract();
      const angle = s.a.mul(2 * Math.PI);
      const reach = s.d.mul(22).add(LIFT_RADIUS_M + 4);
      return vec3(angle.cos().mul(reach), fall.oneMinus().mul(52).sub(18), angle.sin().mul(reach));
    },
    size: (s) => s.c.mul(0.09).add(0.07),
    glow: (s) => time.mul(s.c.mul(0.25).add(0.35)).add(s.b).fract().mul(Math.PI).sin().mul(rush),
  });
  streaks.visible = false;

  const cabin = buildCelestialCabin({ radius: CABIN_RADIUS_M, apex: APEX_M, dust: 220 });
  const face = (heading: number) => (cabin.group.rotation.y = Math.PI / 2 - heading);
  cabin.group.position.set(x, yBottom + 0.08, z);
  face(inHeading);
  group.add(cabin.group, streaks);

  let done = 0;
  return {
    group,
    update(dtS, pose, rider) {
      const close = !!rider && Math.hypot(rider.x - x, rider.z - z) < CABIN_SEEN_M;
      // Personne dedans : la cabine est du côté du cycliste (en haut, elle bouche la trémie de la Gare).
      if (!pose && rider && close) {
        const up = rider.y > (yBottom + yTop) / 2;
        cabin.group.position.y = up ? yTop + 0.015 : yBottom + 0.08;
        face(up ? outHeading : inHeading);
        done = up ? 1 : 0;
        cabinAt.value = up ? yTop : yBottom;
      }
      if (pose) {
        // Un rien au-dessus de la route du ciel : en haut, c'est le plancher de la cabine qu'on voit, pas sa découpe.
        cabin.group.position.y = Math.max(pose.y + 0.015, yBottom + 0.08);
        face(pose.heading);
        cabinAt.value = pose.y;
        done = pose.progress;
      }
      rush.value = pose ? cosmicVeil(pose.progress) : 0;
      streaks.visible = rush.value > 0;
      streaks.position.set(x, cabin.group.position.y, z);
      cabin.group.visible = !rider || !!pose || close;
      if (cabin.group.visible) cabin.update(dtS, done);
    },
  };
}
