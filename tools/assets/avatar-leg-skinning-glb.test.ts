import { readFile } from 'node:fs/promises';
import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { createIO } from './gltf.ts';

/** Charge le vrai GLB comme un SkinnedMesh, en reconstruisant la pose de liaison depuis les matrices inverses. */
async function avatar(name: string) {
  const io = await createIO();
  const bytes = new Uint8Array(await readFile(new URL(`../../src/assets/${name}.glb`, import.meta.url)));
  const doc = await io.readBinary(bytes);
  const skin = doc.getRoot().listSkins()[0]!;
  const inverseBind = skin.getInverseBindMatrices()!;
  const joints = skin.listJoints();
  const bones = joints.map((joint) => Object.assign(new THREE.Bone(), { name: joint.getName() }));
  const inverse = bones.map((_, i) => new THREE.Matrix4().fromArray(inverseBind.getElement(i, []) as number[]));
  const world = inverse.map((matrix) => matrix.clone().invert());
  const root = new THREE.Group();

  joints.forEach((joint, i) => {
    const parent = joints.indexOf(joint.getParentNode() as never);
    const local = parent < 0 ? world[i]!.clone() : inverse[parent]!.clone().multiply(world[i]!);
    local.decompose(bones[i]!.position, bones[i]!.quaternion, bones[i]!.scale);
    (parent < 0 ? root : bones[parent]!).add(bones[i]!);
  });

  const primitive = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
  const geometry = new THREE.BufferGeometry();
  const copy = (semantic: string, attribute: string, Type: Float32ArrayConstructor | Uint16ArrayConstructor) => {
    const source = primitive.getAttribute(semantic)!;
    const size = source.getElementSize();
    const values = new Type(source.getCount() * size);
    for (let i = 0; i < source.getCount(); i++) values.set(source.getElement(i, []) as number[], i * size);
    geometry.setAttribute(attribute, new THREE.BufferAttribute(values, size));
  };
  copy('POSITION', 'position', Float32Array);
  copy('JOINTS_0', 'skinIndex', Uint16Array);
  copy('WEIGHTS_0', 'skinWeight', Float32Array);

  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones, inverse), new THREE.Matrix4());

  return { root, mesh, bones };
}

const LEG_BONES = ['thigh_l', 'shin_l', 'thigh_r', 'shin_r'];

describe.each(['avatar', 'avatar-f'])('%s.glb : le skinning des jambes est conservé après export', (name) => {
  it.each(LEG_BONES)('%s déforme réellement les sommets du maillage', async (boneName) => {
    const { root, mesh, bones } = await avatar(name);
    const boneIndex = bones.findIndex((bone) => bone.name === boneName);
    expect(boneIndex, `os ${boneName} absent du GLB`).toBeGreaterThanOrEqual(0);

    const indices = mesh.geometry.getAttribute('skinIndex');
    const weights = mesh.geometry.getAttribute('skinWeight');
    const affected: number[] = [];
    for (let vertex = 0; vertex < indices.count; vertex++) {
      let influence = 0;
      for (let slot = 0; slot < 4; slot++) {
        if (indices.getComponent(vertex, slot) === boneIndex) influence += weights.getComponent(vertex, slot);
      }
      if (influence > 0.05) affected.push(vertex);
    }
    expect(affected.length, `aucun sommet n'est pondéré par ${boneName}`).toBeGreaterThan(20);

    const before = affected.map((vertex) => mesh.getVertexPosition(vertex, new THREE.Vector3()));
    const original = bones[boneIndex]!.quaternion.clone();
    bones[boneIndex]!.rotateZ(0.35);
    root.updateMatrixWorld(true);
    const movement = affected.map((vertex, i) =>
      mesh.getVertexPosition(vertex, new THREE.Vector3()).distanceTo(before[i]!),
    );
    bones[boneIndex]!.quaternion.copy(original);
    root.updateMatrixWorld(true);

    expect(Math.max(...movement), `les sommets pondérés par ${boneName} ne bougent pas`).toBeGreaterThan(0.01);
    expect(movement.filter((distance) => distance > 0.001).length).toBeGreaterThan(10);
  });
});
