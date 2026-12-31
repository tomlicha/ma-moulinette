/**
 * Génère les modèles 3D du projet dans `src/assets/` (fichiers versionnés ; Vite les publie sous un nom à empreinte).
 * Lancer : `npm run assets` (tous), ou `npm run assets -- runner` (seulement ceux nommés : bike, bike-tri, bike-classic, wheels-deep, avatar, runner, garage, shoes, helmet-climb, helmet-chrono, helmet-screen, helmet-leather, helmet-retro, helmet-tt89).
 */
import { mkdir } from 'node:fs/promises';
import { buildAvatar } from './avatar.ts';
import { buildBike } from './bike.ts';
import { buildClassicBike } from './bike-classic.ts';
import { GlbWriter } from './gltf.ts';
import { buildHelmet } from './helmet-glb.ts';
import { LEATHER } from './helmet-cage.ts';
import { CHRONO, CLIMB, PURSUIT, RETRO, SCREEN, helmetShell } from './helmet.ts';
import { shoePair } from './running-shoe.ts';
import { buildTriBike } from './tri-bike.ts';
import { buildDeepWheels } from './wheels-deep.ts';

const OUT = new URL('../../src/assets/', import.meta.url);
await mkdir(OUT, { recursive: true });

const kb = (n: number) => `${(n / 1024).toFixed(0)} Ko`;
const path = (name: string) => new URL(name, OUT).pathname.replace(/^\/(\w:)/, '$1');
const only = process.argv.slice(2);
const wanted = (name: string) => only.length === 0 || only.includes(name);

if (wanted('bike')) {
  const bike = await buildBike(path('bike.glb'));
  const bikeTris = Object.values(bike.parts).reduce((a, b) => a + b, 0);
  console.log(`bike.glb    ${kb(bike.bytes)}  ${bikeTris} triangles`, bike.parts);
}

// Le vélo de triathlon, au choix au vestiaire : chargé seulement quand on le porte.
if (wanted('bike-tri')) {
  const tri = await buildTriBike(path('bike-tri.glb'));
  const triTris = Object.values(tri.parts).reduce((a, b) => a + b, 0);
  console.log(`bike-tri.glb ${kb(tri.bytes)}  ${triTris} triangles`, tri.parts);
}

// « La Classique », en vente à la boutique : chargé seulement quand on le porte.
if (wanted('bike-classic')) {
  const classic = await buildClassicBike(path('bike-classic.glb'));
  const classicTris = Object.values(classic.parts).reduce((a, b) => a + b, 0);
  console.log(`bike-classic.glb ${kb(classic.bytes)}  ${classicTris} triangles`, classic.parts);
}

// Les roues « Carbone profondes », en vente à la boutique : chargées seulement quand on les porte.
if (wanted('wheels-deep')) {
  const deep = await buildDeepWheels(path('wheels-deep.glb'));
  const deepTris = Object.values(deep.parts).reduce((a, b) => a + b, 0);
  console.log(`wheels-deep.glb ${kb(deep.bytes)}  ${deepTris} triangles`, deep.parts);
}

if (wanted('avatar')) {
  const avatar = await buildAvatar(path('avatar.glb'));
  console.log(`avatar.glb  ${kb(avatar.bytes)}  ${avatar.triangles} triangles, buste à ${avatar.torsoAngleDeg.toFixed(1)}°, corps ${avatar.implicit.dense} → ${avatar.implicit.simplified} triangles`);
}

// Le coureur à pied : même corps, lié debout, casquette et chaussures de course (chargé à la première course).
if (wanted('runner')) {
  const runner = await buildAvatar(path('runner.glb'), { runner: true });
  console.log(`runner.glb  ${kb(runner.bytes)}  ${runner.triangles} triangles, corps ${runner.implicit.dense} → ${runner.implicit.simplified} triangles`);
}

// Le personnage du garage de l'accueil : le cycliste lié debout, en tenue de vélo (docs/design/accueil-garage.md).
if (wanted('garage')) {
  const garage = await buildAvatar(path('garage.glb'), { standing: true });
  console.log(`garage.glb  ${kb(garage.bytes)}  ${garage.triangles} triangles, corps ${garage.implicit.dense} → ${garage.implicit.simplified} triangles`);
}

// La cycliste (tools/assets/figure.ts) : mêmes trois modèles, seuls le visage, les cheveux et le torse changent.
for (const [name, opts] of [['avatar-f', {}], ['runner-f', { runner: true }], ['garage-f', { standing: true }]] as const) {
  if (!wanted(name)) continue;
  const built = await buildAvatar(path(`${name}.glb`), { ...opts, figure: 'f' });
  console.log(`${name}.glb  ${kb(built.bytes)}  ${built.triangles} triangles, corps ${built.implicit.dense} → ${built.implicit.simplified} triangles`);
}

// Les autres modèles de casque, au choix au vestiaire : chargés seulement quand on les porte.
if (wanted('helmet-climb')) {
  const climb = await buildHelmet(path('helmet-climb.glb'), helmetShell(CLIMB));
  console.log(`helmet-climb.glb ${kb(climb.bytes)}  ${climb.triangles} triangles`);
}
if (wanted('helmet-chrono')) {
  const chrono = await buildHelmet(path('helmet-chrono.glb'), helmetShell(CHRONO));
  console.log(`helmet-chrono.glb ${kb(chrono.bytes)}  ${chrono.triangles} triangles`);
}

if (wanted('helmet-screen')) {
  const screen = await buildHelmet(path('helmet-screen.glb'), helmetShell(SCREEN));
  console.log(`helmet-screen.glb ${kb(screen.bytes)}  ${screen.triangles} triangles`);
}

if (wanted('helmet-leather')) {
  const leather = await buildHelmet(path('helmet-leather.glb'), LEATHER);
  console.log(`helmet-leather.glb ${kb(leather.bytes)}  ${leather.triangles} triangles`);
}
if (wanted('helmet-retro')) {
  const retro = await buildHelmet(path('helmet-retro.glb'), helmetShell(RETRO));
  console.log(`helmet-retro.glb ${kb(retro.bytes)}  ${retro.triangles} triangles`);
}
if (wanted('helmet-tt89')) {
  const tt89 = await buildHelmet(path('helmet-tt89.glb'), helmetShell(PURSUIT));
  console.log(`helmet-tt89.glb ${kb(tt89.bytes)}  ${tt89.triangles} triangles`);
}

// La paire de chaussures du paillasson : la chaussure du coureur à pied, posée.
if (wanted('shoes')) {
  const pair = shoePair();
  const w = new GlbWriter();
  const scene = w.doc.createScene('shoes');
  scene.addChild(w.doc.createNode('shoes').setMesh(w.mesh('shoes', pair)));
  const glb = await w.write(path('shoes.glb'));
  console.log(`shoes.glb   ${kb(glb.byteLength)}  ${pair.triangleCount} triangles`);
}
