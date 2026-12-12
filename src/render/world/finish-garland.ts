import * as THREE from 'three/webgpu';
import { float, instanceIndex, normalView, sin, time, uniform, vec3 } from 'three/tsl';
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

    // Chaque ampoule scintille à son rythme ; au-dessus de 1, la couleur sature vers le blanc, comme une source.
    const twinkle = float(1.05).add(sin(time.mul(3.2).add(float(instanceIndex).mul(2.3))).mul(0.2));
    const core = material({ toneMapped: false });
    core.colorNode = vec3(1, 1, 1).mul(twinkle) as unknown as Node<'colorNode'>;
    const halo = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
    // Plus dense au centre qu'au bord : une lueur, pas une bille.
    halo.opacityNode = normalView.z.abs().pow(4).mul(twinkle.mul(0.32)).mul(this.fade) as unknown as Node<'opacityNode'>;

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
    this.group.add(this.bow(material({ color: RED, toneMapped: false })));
    this.group.visible = false;
  }

  /** Le nœud du sommet : deux boucles, le cœur, deux pans qui tombent. */
  private bow(red: THREE.Material): THREE.Group {
    const bow = new THREE.Group();
    const part = (geo: THREE.BufferGeometry, x: number, y: number, turn: number) => {
      const m = new THREE.Mesh(geo, red);
      m.position.set(x, y, 0);
      m.rotation.z = turn;
      bow.add(m);
    };
    for (const side of [-1, 1]) {
      part(new THREE.ConeGeometry(0.55, 1.3, 10), side * 0.7, 0, (side * Math.PI) / 2);
      part(new THREE.BoxGeometry(0.28, 1.3, 0.1), side * 0.35, -0.8, side * 0.35);
    }
    part(new THREE.IcosahedronGeometry(0.34, 1), 0, 0, 0);
    bow.position.set(0, RADIUS + 0.2, 0);
    // Devant les ampoules, des deux côtés de l'arc.
    const back = bow.clone();
    bow.position.z = STRAND_M + 0.15;
    back.position.z = -STRAND_M - 0.15;
    const both = new THREE.Group();
    both.add(bow, back);
    return both;
  }

  setZone() {} // l'arrivée garde ses couleurs de fête

  setFade(a: number) {
    this.fade.value = a;
    this.group.visible = a > 0.001;
  }
}
