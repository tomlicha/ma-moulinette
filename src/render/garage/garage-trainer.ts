import * as THREE from 'three/webgpu';
import { mergeStatic } from '../core/merge-static';

/**
 * Le home trainer du garage (docs/design/accueil-garage.md) : un trainer à entraînement direct, à facettes. Le vélo,
 * roue arrière ôtée, se pose sur son axe : la cassette est du côté de la caméra, le volant d'inertie derrière le cadre,
 * le corps descend vers un piètement à deux traverses. Origine : au sol, sous l'axe arrière ; l'avant vers +x.
 */

/** Hauteur de l'axe arrière, où se monte le vélo. */
export const TRAINER_AXLE_Y = 0.35;

const COLORS = { body: 0xee7420, foot: 0xb9c1cd, silver: 0xe6eaf0, steel: 0x8f99a8, wheel: 0x46506a, accent: 0xee7420, cream: 0xfdf1d8 };

const material = (color: number, roughness = 0.55) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.15, flatShading: true });

function add(parent: THREE.Object3D, geometry: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Un disque (axe vers la caméra). */
function disc(r: number, depth: number, segments = 20): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(r, r, depth, segments).rotateX(Math.PI / 2);
}

/** Un profil vu de côté, épaissi de `depth` autour de z = 0, les arêtes rabattues. */
function profile(points: readonly (readonly [number, number])[], depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const bevel = 0.008;
  return new THREE.ExtrudeGeometry(shape, { depth: depth - 2 * bevel, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1 }).translate(0, 0, -depth / 2 + bevel);
}

export function buildTrainer(): THREE.Group {
  const trainer = new THREE.Group();
  const body = material(COLORS.body);
  const foot = material(COLORS.foot);
  const silver = material(COLORS.silver, 0.35);
  const steel = material(COLORS.steel, 0.35);
  const accent = material(COLORS.accent, 0.45);
  const cream = material(COLORS.cream, 0.45);
  const wheel = material(COLORS.wheel, 0.4);
  const part = (name: string) => {
    const g = new THREE.Group();
    g.name = name;
    trainer.add(g);
    return g;
  };

  // Le piètement : une poutre dans la longueur, deux traverses à patins ocre.
  add(trainer, new THREE.BoxGeometry(0.62, 0.045, 0.075), foot, 0.03, 0.05, -0.035);
  for (const [x, span] of [[-0.24, 0.56], [0.3, 0.46]] as const) {
    add(trainer, new THREE.BoxGeometry(0.07, 0.035, span), foot, x, 0.0345, -0.035);
    for (const s of [-1, 1]) add(trainer, new THREE.BoxGeometry(0.095, 0.034, 0.06), accent, x, 0.017, -0.035 + s * (span / 2));
  }

  // Le corps : du piètement à l'axe, penché vers l'avant, son liseré ocre.
  const shell = part('body');
  add(shell, profile([[-0.13, 0.06], [0.2, 0.06], [0.15, 0.2], [0.05, 0.385], [-0.04, 0.395], [-0.07, 0.33], [-0.06, 0.22]], 0.095), body, 0, 0, -0.035);
  add(shell, profile([[-0.075, 0.095], [0.135, 0.095], [0.122, 0.128], [-0.068, 0.128]], 0.02), cream, 0, 0, 0.01);

  // Le volant d'inertie, derrière : jante d'acier clair, voile, moyeu ocre.
  const fly = part('flywheel');
  const at = { x: 0.075, y: 0.215, z: -0.125 };
  add(fly, disc(0.11, 0.05), wheel, at.x, at.y, at.z);
  add(fly, new THREE.TorusGeometry(0.11, 0.018, 6, 22), silver, at.x, at.y, at.z);
  add(fly, disc(0.04, 0.062, 10), accent, at.x, at.y, at.z);

  // L'axe, sa poignée au-dessus, et la cassette où passe la chaîne.
  add(trainer, disc(0.028, 0.17, 10), silver, 0, TRAINER_AXLE_Y, -0.01);
  add(trainer, disc(0.05, 0.03, 12), accent, 0, TRAINER_AXLE_Y, -0.095);
  const cassette = part('cassette');
  [0.074, 0.065, 0.056, 0.047, 0.039].forEach((r, k) => add(cassette, disc(r, 0.007, 22), k % 2 ? steel : silver, 0, TRAINER_AXLE_Y, 0.0245 + k * 0.009));

  // La cale de la roue avant.
  add(trainer, profile([[-0.19, 0], [0.19, 0], [0.15, 0.062], [0.07, 0.04], [-0.07, 0.04], [-0.15, 0.062]], 0.15), foot, 0.98, 0, 0);
  add(trainer, new THREE.BoxGeometry(0.1, 0.006, 0.155), cream, 0.98, 0.018, 0);

  const parts = [shell, fly, cassette];
  for (const g of parts) mergeStatic(g);
  mergeStatic(trainer, parts);
  return trainer;
}
