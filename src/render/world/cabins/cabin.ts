import * as THREE from 'three/webgpu';
import { attribute, float, positionLocal, sin, time, uniform, vec3 } from 'three/tsl';
import { merge } from '../../core/geometry-utils';
import { asPosition, constant, disc, galaxyFloorMaterial, glowMaterial, goldMaterial, orbiting, planetMaterial, starGeometry, tinted, tubes } from './celestial';
import { stardust } from './stardust';

/**
 * La cabine céleste, commune à l'ascenseur et au téléphérique : un plancher-galaxie, une balustrade semée d'étoiles, des
 * arceaux d'or qui se rejoignent en dôme sous une étoile, des lanternes qui se balancent, de petites planètes en orbite
 * et de la poussière d'étoiles qui monte. Son repère : le plancher à y = 0, l'avant vers +z.
 */

export interface CabinSpec {
  radius: number;
  /** Hauteur du sommet du dôme, en m. */
  apex: number;
  /** Poussières d'étoiles qui montent dans la cabine. */
  dust: number;
}

export interface CelestialCabin {
  group: THREE.Group;
  /** La part du trajet faite (0 à 1) : l'anneau du plancher se remplit et les astres tournent. */
  update(dtS: number, progress: number): void;
}

/** Caps des arceaux, depuis l'avant : rien devant ni derrière, là où passent le regard et la caméra. */
const RIB_ANGLES = [34, 90, 146, 214, 270, 326].map((d) => (d * Math.PI) / 180);
/** Demi-ouverture des deux portes de la balustrade, devant et derrière, en rad. */
const DOOR_RAD = 0.5;
const RAIL_M = 0.95;
/** Les arceaux qui portent une lanterne : jamais ceux de derrière, qui passent contre la caméra. */
const LANTERN_ANGLES = [RIB_ANGLES[0]!, RIB_ANGLES[1]!, RIB_ANGLES[4]!, RIB_ANGLES[5]!];
const LANTERN_COLORS = [0xffd76a, 0xff8fd8, 0x7fe6ff, 0xb79bff];

const at = (angle: number, radius: number, y: number) => new THREE.Vector3(Math.sin(angle) * radius, y, Math.cos(angle) * radius);

/** L'armature d'or : liserés du plancher, balustrade, arceaux et couronne. */
function frame(radius: number, apex: number): THREE.BufferGeometry {
  const thick = Math.min(1, radius / 6);
  const ribs = RIB_ANGLES.map((a) => new THREE.CubicBezierCurve3(at(a, radius, 0), at(a, radius * 1.04, apex * 0.62), at(a, radius * 0.55, apex * 1.02), at(a, 0.05, apex)));
  const parts: THREE.BufferGeometry[] = [
    new THREE.TorusGeometry(radius, 0.1 * thick + 0.02, 6, 56).rotateX(Math.PI / 2),
    tubes(ribs, 0.04 * thick + 0.022, 24),
    // La couronne, aux deux tiers : les lanternes y pendent.
    new THREE.TorusGeometry(radius * 0.8, 0.02 * thick + 0.014, 5, 56).rotateX(Math.PI / 2).translate(0, apex * 0.7, 0),
  ];
  // La balustrade : deux mains courantes en arc, de chaque côté, entre les portes.
  for (const side of [1, -1]) {
    const from = DOOR_RAD;
    const to = Math.PI - DOOR_RAD;
    const arc = new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => at(side * (from + ((to - from) * i) / 12), radius * 0.985, RAIL_M)));
    parts.push(tubes([arc], 0.03 * thick + 0.012, 36, 5));
    const posts = Math.max(4, Math.round(radius * 1.6));
    for (let i = 0; i <= posts; i++) {
      const a = side * (from + ((to - from) * i) / posts);
      const p = at(a, radius * 0.985, 0);
      parts.push(new THREE.CylinderGeometry(0.02, 0.035, RAIL_M, 5).translate(p.x, RAIL_M / 2, p.z));
      parts.push(new THREE.OctahedronGeometry(0.07 * thick + 0.02).translate(p.x, RAIL_M + 0.09, p.z));
    }
  }
  return merge(parts);
}

/** Les lanternes de cristal, pendues à la couronne ; elles se balancent, chacune à son rythme. */
function lanterns(radius: number, apex: number): THREE.Mesh {
  const size = Math.max(0.09, Math.min(0.2, radius * 0.027));
  const parts: THREE.BufferGeometry[] = [];
  LANTERN_ANGLES.forEach((a, i) => {
    const hook = at(a, radius * 0.8, apex * 0.7);
    const drop = apex * (0.1 + 0.05 * (i % 3));
    const cord = new THREE.CylinderGeometry(0.008, 0.008, drop, 3).translate(hook.x, hook.y - drop / 2, hook.z);
    const crystal = new THREE.OctahedronGeometry(size).scale(1, 1.5, 1).translate(hook.x, hook.y - drop - size, hook.z);
    for (const g of [tinted(cord.toNonIndexed(), 0xd9b36a), tinted(crystal, LANTERN_COLORS[i]!, 0.35)]) {
      constant(g, 'phase', i * 1.9);
      constant(g, 'hook', hook.y);
      parts.push(g);
    }
  });
  const mat = glowMaterial(1.3);
  const phase = attribute('phase', 'float');
  const below = attribute('hook', 'float').sub(positionLocal.y);
  mat.positionNode = asPosition(positionLocal.add(vec3(sin(time.mul(1.6).add(phase)).mul(below).mul(0.11), 0, sin(time.mul(1.2).add(phase.mul(1.7))).mul(below).mul(0.08))));
  return new THREE.Mesh(merge(parts, ['phase', 'hook']), mat);
}

/** Le petit système solaire : des planètes, dont une à anneau, qui tournent autour du cycliste, au-dessus de sa tête. */
function orrery(radius: number, apex: number): THREE.Mesh {
  const k = Math.max(0.5, Math.min(1, radius / 6));
  const orbit = radius * 0.5;
  const planets: { r: number; y: number; size: number; hex: number; speed: number; phase: number; ring?: number }[] = [
    { r: orbit, y: apex * 0.72, size: 0.3 * k, hex: 0xffb27a, speed: 0.42, phase: 0.4, ring: 0xffe7bc },
    { r: orbit * 1.2, y: apex * 0.62, size: 0.19 * k, hex: 0x66c8ff, speed: -0.3, phase: 2.6 },
    { r: orbit * 0.78, y: apex * 0.82, size: 0.14 * k, hex: 0xff86cf, speed: 0.71, phase: 4.3 },
    { r: orbit * 1.08, y: apex * 0.88, size: 0.1 * k, hex: 0x9dffc9, speed: -0.55, phase: 1.2 },
    { r: orbit * 0.92, y: apex * 0.66, size: 0.09 * k, hex: 0xfff2b0, speed: 0.93, phase: 5.4 },
  ];
  const parts: THREE.BufferGeometry[] = [];
  for (const p of planets) {
    const shapes = [tinted(new THREE.IcosahedronGeometry(p.size, 2), p.hex)];
    if (p.ring) shapes.push(tinted(new THREE.TorusGeometry(p.size * 1.75, p.size * 0.14, 3, 28).rotateX(Math.PI / 2).scale(1, 0.25, 1).rotateZ(0.42).toNonIndexed(), p.ring));
    // Sa traîne : trois grains de plus en plus petits.
    for (let i = 1; i <= 3; i++) {
      const lag = -Math.sign(p.speed) * i * ((p.size * 1.5) / p.r + 0.05);
      shapes.push(tinted(new THREE.OctahedronGeometry(p.size * (0.3 - i * 0.065)).rotateY(lag).translate(p.r * (Math.cos(lag) - 1), 0, p.r * Math.sin(lag)), p.hex));
    }
    for (const g of shapes) {
      g.translate(p.r, p.y, 0);
      constant(g, 'speed', p.speed);
      constant(g, 'phase', p.phase);
      parts.push(g);
    }
  }
  const mat = planetMaterial();
  mat.positionNode = asPosition(orbiting());
  const mesh = new THREE.Mesh(merge(parts, ['speed', 'phase']), mat);
  mesh.frustumCulled = false; // la carte graphique déplace les sommets
  return mesh;
}

export function buildCelestialCabin(spec: CabinSpec): CelestialCabin {
  const { radius, apex } = spec;
  const group = new THREE.Group();
  const progress = uniform(0);

  const floor = new THREE.Mesh(disc(radius, 0.35), galaxyFloorMaterial(radius, float(progress)));
  const armature = new THREE.Mesh(frame(radius, apex), goldMaterial());

  // L'étoile du sommet, qui tourne sur elle-même dans son halo.
  const size = Math.max(0.38, Math.min(0.85, radius * 0.11));
  const star = new THREE.Mesh(merge([tinted(starGeometry(8, size, size * 0.3, size * 0.14), 0xfff0b8), tinted(starGeometry(8, size, size * 0.3, size * 0.14).rotateY(Math.PI / 2), 0xffd873)]), glowMaterial(1.45));
  star.position.y = apex + size * 0.55;
  const halo = stardust({
    count: 1,
    seed: 3,
    place: () => vec3(0, apex + size * 0.55, 0),
    size: () => float(size * 4.2).add(sin(time.mul(2.4)).mul(size * 0.5)),
    glow: () => float(0.55),
  });

  // La poussière d'étoiles : elle monte du plancher en tournant et s'éteint sous le dôme.
  const rising = stardust({
    count: spec.dust,
    seed: 11,
    place: (s) => {
      const life = time.mul(s.c.mul(0.05).add(0.07)).add(s.b).fract();
      const angle = s.a.mul(2 * Math.PI).add(time.mul(0.25)).add(life.mul(2.6));
      const reach = s.d.mul(0.55).add(0.45).mul(radius * 0.96);
      return vec3(angle.cos().mul(reach), life.mul(apex * 0.95), angle.sin().mul(reach));
    },
    size: (s) => s.c.mul(0.13).add(0.07),
    glow: (s) => time.mul(s.c.mul(0.05).add(0.07)).add(s.b).fract().mul(Math.PI).sin(),
  });

  group.add(floor, armature, lanterns(radius, apex), orrery(radius, apex), star, halo, rising);
  return {
    group,
    update(dtS, done) {
      progress.value = done;
      star.rotation.y += dtS * 0.9;
    },
  };
}
