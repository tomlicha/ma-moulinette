import { readFile } from 'node:fs/promises';
import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { ChestLogo } from '../../src/render/riders/chest-logo.ts';
import { createIO } from './gltf.ts';

/** Le personnage d'un modèle en `SkinnedMesh`, comme le charge l'application : mêmes os, mêmes poids, mêmes zones. */
async function figure(name: string) {
  const io = await createIO();
  const doc = await io.readBinary(new Uint8Array(await readFile(new URL(`../../src/assets/${name}.glb`, import.meta.url))));
  const skin = doc.getRoot().listSkins()[0]!;
  const ibm = skin.getInverseBindMatrices()!;
  const bones = skin.listJoints().map((j) => Object.assign(new THREE.Bone(), { name: j.getName() }));
  const inverses = bones.map((_, i) => new THREE.Matrix4().fromArray(ibm.getElement(i, []) as number[]));
  // La pose de liaison : chaque os à sa place, rattaché à son parent.
  const root = new THREE.Group();
  const world = inverses.map((m) => m.clone().invert());
  skin.listJoints().forEach((joint, i) => {
    const p = skin.listJoints().indexOf(joint.getParentNode() as never);
    const local = p < 0 ? world[i]!.clone() : inverses[p]!.clone().multiply(world[i]!);
    local.decompose(bones[i]!.position, bones[i]!.quaternion, bones[i]!.scale);
    (p < 0 ? root : bones[p]!).add(bones[i]!);
  });
  const prim = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
  const g = new THREE.BufferGeometry();
  const copy = (semantic: string, as: string, type: Float32ArrayConstructor | Uint16ArrayConstructor = Float32Array) => {
    const a = prim.getAttribute(semantic)!;
    const n = a.getElementSize();
    const out = new type(a.getCount() * n);
    for (let i = 0; i < a.getCount(); i++) out.set(a.getElement(i, []) as number[], i * n);
    g.setAttribute(as, new THREE.BufferAttribute(out, n));
  };
  copy('POSITION', 'position');
  copy('NORMAL', 'normal');
  copy('JOINTS_0', 'skinIndex', Uint16Array);
  copy('WEIGHTS_0', 'skinWeight');
  copy('_REGION', '_region');
  g.setIndex(Array.from(prim.getIndices()!.getArray()!));
  const mesh = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
  new ChestLogo(root, {} as never);
  // L'écusson est posé sous un groupe (`ChestLogo` cache d'un coup tous ses dessins), pas directement près du corps.
  let logo!: THREE.SkinnedMesh;
  root.traverse((o) => {
    if (o !== mesh && (o as THREE.SkinnedMesh).isSkinnedMesh) logo = o as THREE.SkinnedMesh;
  });
  const bone = (n: string) => bones.find((b) => b.name === n)!;
  return { root, body: mesh, logo, bone };
}

const skinned = (mesh: THREE.SkinnedMesh) =>
  Array.from({ length: mesh.geometry.attributes.position!.count }, (_, i) => mesh.getVertexPosition(i, new THREE.Vector3()));

/** La plus grande distance (m) entre un sommet de l'écusson et la peau, à la pose courante. */
function farthest(body: THREE.SkinnedMesh, logo: THREE.SkinnedMesh) {
  const skin = skinned(body);
  let worst = 0;
  for (const p of skinned(logo)) {
    let near = Infinity;
    for (const s of skin) near = Math.min(near, s.distanceToSquared(p));
    worst = Math.max(worst, near);
  }
  return Math.sqrt(worst);
}

describe.each(['avatar', 'garage', 'runner'])('%s.glb : l’écusson est peint sur le maillot', (name) => {
  it('couvre la poitrine et le dos', async () => {
    const { logo, bone } = await figure(name);
    const chest = bone('chest').matrixWorld.clone().invert();
    const z = skinned(logo).map((p) => p.applyMatrix4(chest).z);
    expect(z.filter((v) => v > 0.03).length).toBeGreaterThan(20);
    expect(z.filter((v) => v < -0.03).length).toBeGreaterThan(20);
  });

  it('suit la peau, buste plié ou tourné', async () => {
    const { root, body, logo, bone } = await figure(name);
    expect(farthest(body, logo)).toBeLessThan(0.003);
    bone('spine').rotateX(0.5);
    bone('chest').rotateX(-0.3);
    bone('chest').rotateY(0.2);
    bone('upperarm_l').rotateZ(1);
    root.updateMatrixWorld(true);
    expect(farthest(body, logo)).toBeLessThan(0.003);
  });
});
