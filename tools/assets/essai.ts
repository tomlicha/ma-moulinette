/**
 * Modèles d'essai pour l'aperçu (`tools/preview`), sans toucher aux modèles du jeu.
 *
 *   node --import ./tools/ts-resolve.mjs tools/assets/essai.ts <nom> [m|f] [bare] [runner|standing]
 *     → avatar complet, `avatar=<nom>` dans l'aperçu ; `bare` : tête nue (sans casque, sangles ni lunettes).
 *   node --import ./tools/ts-resolve.mjs tools/assets/essai.ts <nom> [m|f] head [standing]
 *     → la tête nue seule (avec son cou), en quelques secondes : `shot=head&head=<nom>` dans l'aperçu ; `standing` :
 *     posée sur le cou debout (coureur, garage) au lieu du cou du cycliste.
 */
import { mkdir } from 'node:fs/promises';
import { SEATED_STILL, solvePose, solveTorsoAngle, BIND_CRANK } from '../../src/render/riders/rider-pose.ts';
import { bakeAo } from './ao.ts';
import { buildAvatar, neckTube } from './avatar.ts';
import { solveBindPose } from '../../src/render/riders/run-pose.ts';
import { BIKE_FIT } from './bike.ts';
import { FIGURE } from './figure.ts';
import { GlbWriter } from './gltf.ts';
import { buildHead, headFrame } from './head.ts';
import { MeshBuilder } from './mesh.ts';
import { Tube } from './sdf.ts';

const [name, figure = 'm', ...flags] = process.argv.slice(2);
if (!name) throw new Error('essai.ts <nom> [m|f] [bare|head] [runner|standing]');
const fig = figure === 'f' ? 'f' : 'm';
const dir = new URL('../preview/essais/', import.meta.url);
await mkdir(dir, { recursive: true });
const out = new URL(`${name}.glb`, dir).pathname.replace(/^\/(\w:)/, '$1');

if (flags.includes('head')) {
  const t0 = performance.now();
  const pose = flags.includes('standing') ? solveBindPose() : solvePose(BIKE_FIT, BIND_CRANK, solveTorsoAngle(BIKE_FIT), undefined, SEATED_STILL);
  const shape = FIGURE[fig];
  const b = new MeshBuilder();
  await buildHead(b, pose, new Tube(neckTube(pose, false, shape.torso)), 0, { bare: true, face: shape.face });
  bakeAo({ mesh: b }, [{ mesh: b }], { radius: 0.11 });
  const w = new GlbWriter();
  const F = headFrame(pose);
  const scene = w.doc.createScene('tete');
  scene.addChild(w.doc.createNode('tete').setMesh(w.mesh('tete', b)));
  // Repères pour cadrer la vue : l'origine de la tête, et un point devant le visage, un autre vers le haut du crâne.
  const at = (v: { x: number; y: number; z: number }) => [v.x, v.y, v.z] as [number, number, number];
  scene.addChild(w.doc.createNode('focus').setTranslation(at(F.origin)));
  scene.addChild(w.doc.createNode('face').setTranslation(at(F.origin.clone().add(F.face))));
  scene.addChild(w.doc.createNode('up').setTranslation(at(F.origin.clone().add(F.axis))));
  const glb = await w.write(out);
  console.log(`${out}  ${(glb.byteLength / 1024).toFixed(0)} Ko  ${b.triangleCount} triangles  ${((performance.now() - t0) / 1000).toFixed(1)} s`);
} else {
  const built = await buildAvatar(out, {
    figure: fig,
    bare: flags.includes('bare'),
    runner: flags.includes('runner'),
    standing: flags.includes('standing'),
  });
  console.log(`${out}  ${(built.bytes / 1024).toFixed(0)} Ko  ${built.triangles} triangles`);
}
