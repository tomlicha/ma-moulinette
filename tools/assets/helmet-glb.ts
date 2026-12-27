/**
 * Une coque de casque dans son propre fichier (`helmet-climb.glb`), chargé seulement quand on porte ce modèle. Ses
 * sommets sont dans le repère de l'os `head` : posée en enfant de cet os, elle suit la tête de tous les personnages.
 */
import { Vector3 } from 'three';
import { SKELETON } from '../../src/render/riders/rider-pose.ts';
import { solveBindPose } from '../../src/render/riders/run-pose.ts';
import { bakeAo } from './ao.ts';
import { boneWorld } from './avatar.ts';
import { GlbWriter } from './gltf.ts';
import { extractShell, headFrame } from './head.ts';
import { helmetShell, type HelmetDesign } from './helmet.ts';
import { MeshBuilder } from './mesh.ts';

/** La coque maillée, dans le repère de la scène, avec son ombre cuite. */
export async function helmetMesh(design: HelmetDesign, pose = solveBindPose()) {
  const b = new MeshBuilder();
  await extractShell(b, headFrame(pose), helmetShell(design), { joints: [0], weights: [1] });
  bakeAo({ mesh: b }, [{ mesh: b }], { radius: 0.11, strength: design.shade });
  return b;
}

export async function buildHelmet(out: string, design: HelmetDesign) {
  const pose = solveBindPose();
  const b = await helmetMesh(design, pose);

  const toBone = boneWorld(pose, SKELETON.find((def) => def.bone === 'head')!).invert();
  const v = new Vector3();
  for (let i = 0; i < b.positions.length; i += 3) {
    v.fromArray(b.positions, i).applyMatrix4(toBone).toArray(b.positions, i);
    v.fromArray(b.normals, i).transformDirection(toBone).toArray(b.normals, i);
  }

  const w = new GlbWriter();
  w.doc.createScene('helmet').addChild(w.doc.createNode('helmet').setMesh(w.mesh('helmet', b)));
  const glb = await w.write(out);
  return { triangles: b.triangleCount, bytes: glb.byteLength };
}
