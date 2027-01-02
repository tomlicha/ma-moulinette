// Lu par Vitest avant chaque fichier de test (vite.config.ts, `setupFiles`) : les tests construisent des mondes d'un coup
// (`new WorldLayout(...)`), donc le relief des régions doit déjà être là. Il vient du disque, pas du réseau.
import { readFileSync } from 'node:fs';
import { unpackHeightmaps } from '../src/domain/course/heightmap-file';
import { REAL_TERRAIN_IDS, registerRealTerrain } from '../src/render/world/real-terrain';

for (const id of REAL_TERRAIN_IDS) {
  const bytes = readFileSync(new URL(`../src/assets/terrain/${id}.bin`, import.meta.url));
  registerRealTerrain(id, unpackHeightmaps(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)));
}
