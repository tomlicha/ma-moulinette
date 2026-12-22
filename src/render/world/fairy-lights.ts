import * as THREE from 'three/webgpu';
import { attribute, float, instanceIndex, mix, normalView, sin, smoothstep, time, uniform, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { drain, type Steps } from '../../shared/util/background';

/**
 * La guirlande de Noël, la même partout (porte d'arrivée, arches au-dessus de la route, sapins) : des rameaux de sapin,
 * des ampoules serrées qui clignotent et leur halo. Chaque forme est fondue en une géométrie : un dessin par lot.
 */

/** Les couleurs des ampoules et des boules, à la file. */
export const BULBS = [0xff4f5e, 0xffd23f, 0x45d98a, 0x4fb2ff, 0xfff3c4];
const NEEDLES = [0x14502f, 0x1f6b3f, 0x0f3d24];
/** Pulsation du clignotement : un tiers des ampoules s'allume environ toutes les 0,4 s. */
const BLINK_RAD_S = 5;

type Node<K extends 'colorNode' | 'opacityNode'> = NonNullable<THREE.MeshBasicNodeMaterial[K]>;
type Fade = ReturnType<typeof uniform<'float'>>;

/** Une couleur unie par sommet, et ce qu'on ajoute d'attributs ; les UV ne servent pas. */
function paint(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  geo.deleteAttribute('uv');
  const c = new THREE.Color(hex);
  const colors = new Float32Array(geo.getAttribute('position').count * 3);
  for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i);
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/** Rameaux ou ampoules fabriqués entre deux pauses : une tranche de quelques ms. */
const PER_SLICE = 16;

/** Des rameaux le long d'un cordon : `at(t, angle, rayon)` donne un point autour du cordon à l'avancée `t` (0 à 1). */
export function firRope(
  at: (t: number, turn: number, r: number) => THREE.Vector3,
  tufts: number,
  ropeM: number,
  tuftM: number,
  rand: () => number,
): THREE.BufferGeometry {
  return drain(firRopeSteps(at, tufts, ropeM, tuftM, rand));
}

/** `firRope` par étapes : un sapin entier porte 220 rameaux, une dizaine de ms (quarante sur un téléphone). */
export function* firRopeSteps(
  at: (t: number, turn: number, r: number) => THREE.Vector3,
  tufts: number,
  ropeM: number,
  tuftM: number,
  rand: () => number,
): Steps<THREE.BufferGeometry> {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < tufts; i++) {
    if (i % PER_SLICE === PER_SLICE - 1) yield;
    const p = at((i + rand()) / tufts, rand() * Math.PI * 2, rand() * ropeM);
    const geo = new THREE.IcosahedronGeometry(tuftM * (0.8 + rand() * 0.6), 0);
    geo.rotateX(rand() * Math.PI).rotateY(rand() * Math.PI).translate(p.x, p.y, p.z);
    parts.push(paint(geo, NEEDLES[i % NEEDLES.length]!));
  }
  yield;
  return mergeGeometries(parts)!;
}

/** Les ampoules et leurs halos aux places données. Une sur trois s'allume à la fois. */
export function fairyBulbs(
  spots: readonly { p: THREE.Vector3; color: number }[],
  bulbM: number,
  haloM: number,
  /** Finesse des ampoules : 1 rondes, 0 à facettes (là où elles sont des milliers). */
  detail = 1,
): { core: THREE.BufferGeometry; halo: THREE.BufferGeometry } {
  return drain(fairyBulbsSteps(spots, bulbM, haloM, detail));
}

/** `fairyBulbs` par étapes : une pause toutes les 16 ampoules, et entre l'ampoule et son halo. */
export function* fairyBulbsSteps(
  spots: readonly { p: THREE.Vector3; color: number }[],
  bulbM: number,
  haloM: number,
  detail = 1,
): Steps<{ core: THREE.BufferGeometry; halo: THREE.BufferGeometry }> {
  const cluster = function* (radius: number, shape: (r: number) => THREE.BufferGeometry): Steps<THREE.BufferGeometry> {
    const parts: THREE.BufferGeometry[] = [];
    for (const [i, { p, color }] of spots.entries()) {
      if (i % PER_SLICE === PER_SLICE - 1) yield;
      const geo = paint(shape(radius), color);
      const position = geo.getAttribute('position');
      // Normales de sphère : le halo s'estompe en douceur vers le bord, même avec peu de facettes.
      const normals = new THREE.BufferAttribute(Float32Array.from(position.array, (v) => v / radius), 3);
      geo.setAttribute('normal', normals);
      const phase = new Float32Array(position.count).fill(((i % 3) * Math.PI * 2) / 3);
      geo.setAttribute('phase', new THREE.BufferAttribute(phase, 1));
      parts.push(geo.translate(p.x, p.y, p.z));
    }
    yield;
    return mergeGeometries(parts)!;
  };
  const core = yield* cluster(bulbM, (r) => (detail ? new THREE.OctahedronGeometry(r, detail) : new THREE.IcosahedronGeometry(r, 0)));
  const halo = yield* cluster(haloM, (r) => new THREE.IcosahedronGeometry(r, 0));
  return { core, halo };
}

/** Les matières de la guirlande ; `fade` (0 à 1) la fait apparaître et disparaître, sinon elle est toujours là. */
export function fairyMaterials(fade?: Fade) {
  const opacity = fade ?? float(1);
  const see = fade !== undefined;
  // Chaque tiers s'allume à son tour, franchement ; au-dessus de 1, la couleur sature vers le blanc, comme une source.
  // `lit` vaut 0 (éteinte, encore teintée) ou 1. Deux guirlandes voisines sont décalées.
  const phase = attribute('phase', 'float').add(float(instanceIndex).mul(2.1));
  const lit = smoothstep(-0.15, 0.15, sin(time.mul(BLINK_RAD_S).sub(phase)));
  const rope = new THREE.MeshBasicNodeMaterial({ vertexColors: true, transparent: see });
  const core = new THREE.MeshBasicNodeMaterial({ vertexColors: true, transparent: see, toneMapped: false });
  const halo = new THREE.MeshBasicNodeMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
  if (see) rope.opacityNode = core.opacityNode = opacity as unknown as Node<'opacityNode'>;
  core.colorNode = vec3(mix(float(0.3), float(1.2), lit)) as unknown as Node<'colorNode'>;
  // Plus dense au centre qu'au bord : une lueur, pas une bille.
  halo.opacityNode = normalView.z.abs().pow(4).mul(lit.mul(0.45)).mul(opacity) as unknown as Node<'opacityNode'>;
  return { rope, core, halo };
}
