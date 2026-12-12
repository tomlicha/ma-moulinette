import * as THREE from 'three/webgpu';
import { faceDirection, float, mix, normalWorld, uniform, vec3 } from 'three/tsl';
import { mulberry32 } from '../core/noise';
import { BULBS, fairyBulbs, fairyMaterials, firRope } from './fairy-lights';
import { ROAD_HALF } from './world-layout';

/**
 * La porte d'arrivée : un arc de sapin enroulé de quatre guirlandes d'ampoules serrées, chacune dans son halo, et un
 * grand nœud rouge au sommet. Bien plus dense et lumineuse que les guirlandes du décor de Noël : elle doit se voir de loin.
 */

const RADIUS = ROAD_HALF + 1;
/** Épaisseur de l'arc de sapin, et rayon auquel les guirlandes s'enroulent autour. */
const ROPE_M = 0.45;
const STRAND_M = 0.66;
const TUFTS = 900;
const STRANDS = 4;
const BULBS_PER_STRAND = 75;
const TURNS = 9;
const RED = 0xe0202e;

/**
 * Un ruban le long des points : large vu de face (`width(t)`, demi-largeur selon l'avancée `t`), mince et bombé en
 * profondeur, et vrillé d'un rien pour que la lumière glisse dessus.
 */
function ribbon(points: [number, number, number][], closed: boolean, width: (t: number) => number): THREE.BufferGeometry {
  const ALONG = 64;
  const AROUND = 14;
  const THICK_M = 0.09;
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed);
  const depth = new THREE.Vector3(0, 0, 1);
  const positions: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= ALONG; i++) {
    const t = i / ALONG;
    const at = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t);
    const across = new THREE.Vector3().crossVectors(tangent, depth).normalize();
    const front = new THREE.Vector3().crossVectors(across, tangent).normalize();
    const twist = 0.5 * Math.sin(t * Math.PI * 2);
    const u = across.clone().multiplyScalar(Math.cos(twist)).addScaledVector(front, Math.sin(twist));
    const v = front.clone().multiplyScalar(Math.cos(twist)).addScaledVector(across, -Math.sin(twist));
    for (let k = 0; k < AROUND; k++) {
      const a = (k / AROUND) * Math.PI * 2;
      const p = at.clone().addScaledVector(u, Math.cos(a) * width(t)).addScaledVector(v, Math.sin(a) * THICK_M);
      positions.push(p.x, p.y, p.z);
    }
  }
  for (let i = 0; i < ALONG; i++) {
    for (let k = 0; k < AROUND; k++) {
      const a = i * AROUND + k;
      const b = i * AROUND + ((k + 1) % AROUND);
      index.push(a, b, a + AROUND, b, b + AROUND, a + AROUND);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

type Node<K extends 'colorNode' | 'opacityNode'> = NonNullable<THREE.MeshBasicNodeMaterial[K]>;

export class FinishGarland {
  readonly group = new THREE.Group();
  private readonly fade = uniform(0);

  constructor() {
    this.group.name = 'arrivee';
    const rand = mulberry32(3112);
    /** Un point autour de l'arc à l'avancée `t` (0 à 1), décalé de `r` m de son axe, à l'angle `turn`. */
    const around = (t: number, turn: number, r: number) => {
      const a = t * Math.PI;
      const out = RADIUS + Math.cos(turn) * r;
      return new THREE.Vector3(Math.cos(a) * out, Math.sin(a) * out + 0.05, Math.sin(turn) * r);
    };
    const spots = [];
    for (let s = 0; s < STRANDS; s++) {
      for (let k = 0; k < BULBS_PER_STRAND; k++) {
        const t = (k + 0.5) / BULBS_PER_STRAND;
        spots.push({ p: around(t, t * TURNS * Math.PI * 2 + (s / STRANDS) * Math.PI * 2, STRAND_M), color: BULBS[(k + s) % BULBS.length]! });
      }
    }
    const lights = fairyBulbs(spots, 0.12, 0.3);
    const mats = fairyMaterials(this.fade);
    const halos = new THREE.Mesh(lights.halo, mats.halo);
    halos.renderOrder = 2;
    this.group.add(new THREE.Mesh(firRope(around, TUFTS, ROPE_M, 0.3, rand), mats.rope), new THREE.Mesh(lights.core, mats.core), halos);
    // Le nœud n'est pas éclairé par la scène (la porte doit rester franche) : son relief est peint d'après les normales.
    const red = new THREE.MeshBasicNodeMaterial({ transparent: true, toneMapped: false, side: THREE.DoubleSide });
    red.opacityNode = this.fade as unknown as Node<'opacityNode'>;
    const n = normalWorld.mul(faceDirection).normalize();
    const lightness = n.dot(vec3(0.35, 0.85, 0.4).normalize()).abs();
    red.colorNode = uniform(new THREE.Color(RED))
      .mul(mix(float(0.35), float(1.1), lightness))
      .add(vec3(1, 0.75, 0.7).mul(lightness.pow(12).mul(0.6))) as unknown as Node<'colorNode'>;
    this.group.add(this.bow(red));
    this.group.visible = false;
  }

  /** Le nœud du sommet, en ruban de satin : deux boucles bombées, le cœur, deux pans ondulés qui tombent. */
  private bow(red: THREE.Material): THREE.Group {
    const both = new THREE.Group();
    const parts: THREE.BufferGeometry[] = [new THREE.IcosahedronGeometry(0.36, 2).scale(1, 1.1, 1)];
    for (const k of [-1, 1]) {
      const loop: [number, number, number][] = [[0, 0.05, 0], [0.55, 0.55, 0.1], [1.25, 0.6, 0.3], [1.5, 0.05, 0.35], [1.15, -0.4, 0.25], [0.5, -0.3, 0.05]];
      const tail: [number, number, number][] = [[0.1, -0.2, 0.1], [0.45, -0.7, 0.35], [0.4, -1.2, 0.05], [0.8, -1.75, 0.25]];
      const mirror = (list: [number, number, number][]) => list.map(([x, y, z]): [number, number, number] => [x * k, y, z]);
      // La boucle se resserre au nœud ; le pan s'élargit en tombant.
      parts.push(ribbon(mirror(loop), true, (t) => 0.15 + 0.2 * Math.sin(t * Math.PI)), ribbon(mirror(tail), false, (t) => 0.14 + 0.16 * t));
    }
    // Devant les ampoules, des deux côtés de l'arc.
    for (const side of [1, -1]) {
      const bow = new THREE.Group();
      for (const geo of parts) bow.add(new THREE.Mesh(geo, red));
      bow.position.set(0, RADIUS + 0.2, side * (STRAND_M + 0.1));
      bow.rotation.y = side > 0 ? 0 : Math.PI;
      both.add(bow);
    }
    return both;
  }

  setZone() {} // l'arrivée garde ses couleurs de fête

  setFade(a: number) {
    this.fade.value = a;
    this.group.visible = a > 0.001;
  }
}
