/**
 * Génère les modèles 3D du projet dans `src/assets/` (fichiers versionnés ; Vite les publie sous un nom à empreinte).
 * Lancer : `npm run assets` (tous), ou `npm run assets -- runner` (seulement ceux nommés : bike, avatar, runner, garage).
 */
import { mkdir } from 'node:fs/promises';
import { buildAvatar } from './avatar.ts';
import { buildBike } from './bike.ts';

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
