import * as THREE from 'three/webgpu';
import { float, fract, instancedBufferAttribute, max, positionGeometry, positionLocal, sin, smoothstep, time, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Le public d'un jour de course : des spectateurs en instances, qui sautent et agitent les bras dans la carte graphique.
 * Au vélodrome (`velodrome-fete.ts`) et à l'arrivée de Montréal (`race-day.ts`).
 */

type PosNode = NonNullable<THREE.MeshStandardNodeMaterial['positionNode']>;
const asPos = (n: unknown) => n as PosNode;
// Les attributs lus par TSL arrivent sans type de nœud : on les déclare.
const asFloat = (n: unknown) => n as ReturnType<typeof float>;

export const SHIRTS = [0xf6d32a, 0xf6d32a, 0x1a1a1a, 0xd8262f, 0xf5f5f5, 0x24419a, 0xf08a3c, 0x3a9b5c, 0x4cc9f0, 0xe85d9c, 0x8a5cc4, 0x7a7f88];
const SKINS = [0xf1c7a5, 0xe0ac86, 0xc68a62, 0x9a6544, 0x6b4430, 0xf5d0b5];
/** Forme colorée d'un facteur constant (multiplié par la couleur de l'instance). */
export function tinted(geo: THREE.BufferGeometry, k: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name);
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(g.getAttribute('position').count * 3).fill(k), 3));
  return g;
}

export function fused(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts)!;
  g.computeVertexNormals();
  return g;
}

/** Spectateur debout, pieds à l'origine : jambes sombres, buste à la couleur du maillot ; bras levés pour qui acclame. */
function personGeo(cheer: boolean): THREE.BufferGeometry {
  const parts = [tinted(new THREE.BoxGeometry(0.34, 0.8, 0.22).translate(0, 0.4, 0), 0.32), tinted(new THREE.BoxGeometry(0.46, 0.7, 0.26).translate(0, 1.13, 0), 1)];
  // Bras en prismes à trois pans : 8 triangles au lieu de 12.
  if (cheer) for (const sx of [-1, 1]) parts.push(tinted(new THREE.CylinderGeometry(0.06, 0.06, 0.62, 3, 1, true).translate(0, 0.31, 0).rotateZ(-sx * 0.38).translate(sx * 0.24, 1.42, 0), 1));
  return fused(parts);
}

export interface Person {
  x: number;
  y: number;
  z: number;
  yaw: number;
  cheer: boolean;
  shirt: number;
  scale: number;
  phase: number;
}

/** Le public : instances d'un corps (bras baissés ou levés) et d'une tête, animées ensemble par une phase propre. */
export function crowdMeshes(people: Person[]): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const build = (list: Person[], geo: THREE.BufferGeometry, arms: boolean, colorOf: (p: Person) => number) => {
    if (!list.length) return;
    const mat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.9 });
    const ph = asFloat(instancedBufferAttribute(new THREE.InstancedBufferAttribute(Float32Array.from(list, (p) => p.phase), 1)));
    const w = ph.mul(6.2832);
    const zeal = fract(ph.mul(7.31));
    const jump = max(sin(time.mul(zeal.mul(3).add(4)).add(w)), 0).mul(zeal.mul(zeal).mul(0.2));
    let dx = sin(time.mul(1.7).add(w.mul(3))).mul(0.04).mul(positionGeometry.y);
    if (arms) dx = dx.add(sin(time.mul(7).add(w.mul(5))).mul(0.22).mul(smoothstep(1.5, 2.05, positionGeometry.y)));
    mat.positionNode = asPos(positionLocal.add(vec3(dx, jump, 0)));
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    const c = new THREE.Color();
    list.forEach((p, i) => {
      q.setFromAxisAngle(up, p.yaw);
      m.compose(new THREE.Vector3(p.x, p.y, p.z), q, new THREE.Vector3(1, p.scale, 1));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.set(colorOf(p)));
    });
    mesh.frustumCulled = false;
    out.push(mesh);
  };
  build(people.filter((p) => !p.cheer), personGeo(false), false, (p) => p.shirt);
  build(people.filter((p) => p.cheer), personGeo(true), true, (p) => p.shirt);
  // Les têtes dans le même ordre que les corps : même phase, même saut.
  const ordered = [...people.filter((p) => !p.cheer), ...people.filter((p) => p.cheer)];
  build(ordered, tinted(new THREE.OctahedronGeometry(0.14, 0).scale(1, 1.15, 1).translate(0, 1.63, 0), 1), false, (p) => SKINS[Math.floor(p.phase * 997) % SKINS.length]!);
  return out;
}
