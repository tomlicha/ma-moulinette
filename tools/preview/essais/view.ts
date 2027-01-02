/** Essai (jetable) : planche de vues des modèles d'essai. `?spec=<json>` */
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { createRenderer } from '../../../src/render/core/renderer';
import { lightRunnerModel } from '../../../src/render/riders/light-assets';
import { RegionMaterial, type Kit } from '../../../src/render/core/region-material';

interface Cell { glb: string; x: number; y: number; w: number; h: number; yaw: number; up?: number; dist: number; kit: Record<string, number>; dy?: number; dz?: number; front?: boolean }
const spec = JSON.parse(new URLSearchParams(location.search).get('spec')!) as Cell[];
const canvas = document.getElementById('view') as HTMLCanvasElement;
const { renderer } = await createRenderer(canvas, true);
renderer.setPixelRatio(devicePixelRatio);
renderer.setSize(innerWidth, innerHeight, false);
renderer.shadowMap.enabled = false;
const ESSAIS = import.meta.glob<string>(['./*.glb', '../../../src/assets/runner*.glb', '../../../src/assets/avatar*.glb'], { query: '?url', import: 'default', eager: true });
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

const scenes = await Promise.all(spec.map(async (c) => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe9e6df);
  const [file, light] = c.glb.split(':');
  let g = (await loader.loadAsync(ESSAIS[`./${file}.glb`] ?? ESSAIS[`../../../src/assets/${file}.glb`]!)).scene;
  if (light) g = await lightRunnerModel(g);
  const kit: Kit = {};
  for (const [k, v] of Object.entries(c.kit)) (kit as Record<string, unknown>)[k] = { color: v, ...(k === 'lens' ? {} : { roughness: 0.86 }) };
  const material = new RegionMaterial(kit);
  // `front` : comme dans le jeu, seul l'avant des faces se dessine.
  material.side = c.front ? THREE.FrontSide : THREE.DoubleSide;
  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.material = material; });
  scene.add(g);
  g.updateMatrixWorld(true);
  scene.add(new THREE.HemisphereLight(0xf2f6ff, 0x8d8478, 1.5));
  const camera = new THREE.PerspectiveCamera(24, c.w / c.h, 0.02, 20);
  const node = (n: string) => g.getObjectByName(n)?.getWorldPosition(new THREE.Vector3());
  const focus = node('focus') ?? new THREE.Vector3(0, 0.075, 0);
  const face = node('face')?.sub(focus).normalize() ?? new THREE.Vector3(1, 0, 0);
  const up = node('up')?.sub(focus).normalize() ?? new THREE.Vector3(0, 1, 0);
  const left = up.clone().cross(face).normalize();
  const yaw = (c.yaw * Math.PI) / 180, el = ((c.up ?? 8) * Math.PI) / 180;
  const target = focus.clone().addScaledVector(up, c.dy ?? 0).addScaledVector(face, c.dz ?? 0);
  const d = face.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(left, Math.sin(yaw)).multiplyScalar(Math.cos(el)).addScaledVector(up, Math.sin(el));
  camera.up.copy(up);
  camera.position.copy(target).addScaledVector(d, c.dist);
  camera.lookAt(target);
  // Lumières liées à la vue : clé en haut à gauche, débouchage à droite.
  const right = new THREE.Vector3().crossVectors(up, d).normalize();
  const key = new THREE.DirectionalLight(0xfff1dd, 2.2);
  key.position.copy(d).addScaledVector(up, 1.1).addScaledVector(right, -0.7);
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.7);
  fill.position.copy(d).addScaledVector(right, 1.4);
  const rim = new THREE.DirectionalLight(0xffffff, 0.9);
  rim.position.copy(d).multiplyScalar(-1).addScaledVector(up, 1);
  scene.add(key, fill, rim);
  return { scene, camera, c };
}));

renderer.setScissorTest(true);
const draw = () => {
  for (const { scene, camera, c } of scenes) {
    renderer.setViewport(c.x, c.y, c.w, c.h);
    renderer.setScissor(c.x, c.y, c.w, c.h);
    renderer.render(scene, camera);
  }
};
let n = 0;
renderer.setAnimationLoop(() => { draw(); if (++n === 12) document.title = 'ready'; });
