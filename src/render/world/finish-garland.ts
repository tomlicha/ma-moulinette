import * as THREE from 'three/webgpu';
import { faceDirection, float, instanceIndex, mix, normalView, normalWorld, sin, smoothstep, time, uniform, vec3 } from 'three/tsl';
import { mulberry32 } from '../core/noise';
import { BULBS } from './christmas';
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
const NEEDLES = [0x14502f, 0x1f6b3f, 0x0f3d24];
const RED = 0xe0202e;
/** Pulsation du clignotement : un tiers des ampoules s'allume environ toutes les 0,4 s. */
const BLINK_RAD_S = 5;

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
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    const material = (params: THREE.MeshBasicNodeMaterialParameters) => {
      const m = new THREE.MeshBasicNodeMaterial({ transparent: true, ...params });
      m.opacityNode = this.fade as unknown as Node<'opacityNode'>;
      return m;
    };
    /** Un point de l'arc d'angle `a` (0 à π), décalé de `r` m autour de sa section, à l'angle `turn`. */
    const around = (a: number, turn: number, r: number) => {
      const out = RADIUS + Math.cos(turn) * r;
      return new THREE.Vector3(Math.cos(a) * out, Math.sin(a) * out + 0.05, Math.sin(turn) * r);
    };

    const needles = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.3, 0), material({}), TUFTS);
    for (let i = 0; i < TUFTS; i++) {
      dummy.position.copy(around(((i + rand()) / TUFTS) * Math.PI, rand() * Math.PI * 2, rand() * ROPE_M));
      dummy.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
      dummy.scale.setScalar(0.8 + rand() * 0.6);
      dummy.updateMatrix();
      needles.setMatrixAt(i, dummy.matrix);
      needles.setColorAt(i, color.setHex(NEEDLES[i % NEEDLES.length]!));
    }

    // Clignotement : les ampoules s'allument par tiers, l'un après l'autre, franchement ; au-dessus de 1, la couleur
    // sature vers le blanc, comme une source. `lit` vaut 0 (éteinte, encore teintée) ou 1.
    const phase = float(instanceIndex.mod(3)).mul((Math.PI * 2) / 3);
    const lit = smoothstep(-0.15, 0.15, sin(time.mul(BLINK_RAD_S).sub(phase)));
    const twinkle = mix(float(0.3), float(1.2), lit);
    const core = material({ toneMapped: false });
    core.colorNode = vec3(1, 1, 1).mul(twinkle) as unknown as Node<'colorNode'>;
    const halo = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
    // Plus dense au centre qu'au bord : une lueur, pas une bille.
    halo.opacityNode = normalView.z.abs().pow(4).mul(lit.mul(0.45)).mul(this.fade) as unknown as Node<'opacityNode'>;

    const count = STRANDS * BULBS_PER_STRAND;
    const bulbs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.12, 1), core, count);
    const halos = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.3, 2), halo, count);
    for (let s = 0, i = 0; s < STRANDS; s++) {
      for (let k = 0; k < BULBS_PER_STRAND; k++, i++) {
        const t = (k + 0.5) / BULBS_PER_STRAND;
        const p = around(t * Math.PI, t * TURNS * Math.PI * 2 + (s / STRANDS) * Math.PI * 2, STRAND_M);
        dummy.matrix.makeTranslation(p.x, p.y, p.z);
        bulbs.setMatrixAt(i, dummy.matrix);
        halos.setMatrixAt(i, dummy.matrix);
        color.setHex(BULBS[(k + s) % BULBS.length]!);
        bulbs.setColorAt(i, color);
        halos.setColorAt(i, color);
      }
    }
    halos.renderOrder = 2;

    for (const mesh of [needles, bulbs, halos]) {
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    }
    // Le nœud n'est pas éclairé par la scène (la porte doit rester franche) : son relief est peint d'après les normales.
    const red = material({ toneMapped: false, side: THREE.DoubleSide });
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
