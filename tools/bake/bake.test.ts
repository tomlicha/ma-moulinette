/**
 * `npm run bake` : écrit le monde précalculé de chaque saison dans `src/assets/baked/<variante>-<clé>.bin` (gzip). Inactif
 * sans `BAKE_WRITE=1` : il ne vérifie rien, c'est un outil. Les fichiers d'un autre code sont effacés d'abord.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import * as THREE from 'three/webgpu';
import { describe, it } from 'vitest';
import { COL_DES_ERABLES } from '../../src/domain/course/courses/col-des-erables';
import { WORLDS } from '../../src/domain/course/courses/worlds';
import { Journey } from '../../src/domain/sim/journey';
import { bakeStartTerrain } from '../../src/render/world/baked-start-terrain';
import { Terrain } from '../../src/render/world/terrain';
import { bakeSink } from '../../src/render/world/baked-writer';
import { BAKED_VARIANTS, packBaked, startFileName, type BakedWorld } from '../../src/render/world/baked-world';
import { buildWorldSteps, NEAR_TERRAIN_M, WORLD_HIGH } from '../../src/render/world/world';
import { WorldLayout } from '../../src/render/world/world-layout';
import { drain } from '../../src/shared/util/background';

declare const __BAKE_KEY__: string;
const OUT = new URL('../../src/assets/baked/', import.meta.url);

describe.skipIf(!process.env.BAKE_WRITE)('monde précalculé', () => {
  it('écrit un fichier par saison', { timeout: 900_000 }, () => {
    mkdirSync(OUT, { recursive: true });
    for (const f of readdirSync(OUT)) rmSync(new URL(f, OUT));
    const layout = drain(WorldLayout.build(COL_DES_ERABLES));
    for (const variant of BAKED_VARIANTS) {
      const [season, xmas] = variant.split('-');
      const capture: BakedWorld = {};
      drain(buildWorldSteps(layout, new THREE.Scene(), { ...WORLD_HIGH, winter: season === 'winter', christmas: xmas === 'xmas', capture: bakeSink(capture) }));
      const packed = gzipSync(packBaked(capture), { level: 9 });
      writeFileSync(new URL(`${variant}-${__BAKE_KEY__}.bin`, OUT), packed);
      console.log(`${variant} : ${Object.keys(capture).join(', ')} — ${(packed.byteLength / 1024).toFixed(0)} Kio`);
    }
    // Le sol des abords du départ de chaque course : un fichier par course, valable pour toutes les saisons.
    const layouts = new Map<unknown, WorldLayout>();
    for (const course of WORLDS.courses) {
      const journey = new Journey(WORLDS, course.id);
      const start = journey.pointAt(0);
      const world = journey.world;
      if (!layouts.has(world)) layouts.set(world, world === COL_DES_ERABLES ? layout : drain(WorldLayout.build(world)));
      const terrain = drain(Terrain.build(layouts.get(world)!, WORLD_HIGH.terrainRadiusM));
      const samples = terrain.recordSamples();
      drain(terrain.primeSteps(start.x, start.z, NEAR_TERRAIN_M));
      const packed = gzipSync(packBaked({ startTerrain: bakeStartTerrain(samples) }), { level: 9 });
      writeFileSync(new URL(`${startFileName(course.id)}-${__BAKE_KEY__}.bin`, OUT), packed);
      console.log(`${startFileName(course.id)} : ${samples.size} morceaux — ${(packed.byteLength / 1024).toFixed(0)} Kio`);
    }
  });
});
