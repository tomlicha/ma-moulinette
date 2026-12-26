/**
 * `npm run bake` : écrit le monde précalculé de chaque saison dans `src/assets/baked/<variante>-<clé>.bin` (gzip). Inactif
 * sans `BAKE_WRITE=1` : il ne vérifie rien, c'est un outil. Les fichiers d'un autre code sont effacés d'abord.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import * as THREE from 'three/webgpu';
import { describe, it } from 'vitest';
import { COL_DES_ERABLES } from '../../src/domain/course/courses/col-des-erables';
import { bakeSink } from '../../src/render/world/baked-writer';
import { BAKED_VARIANTS, packBaked, type BakedWorld } from '../../src/render/world/baked-world';
import { buildWorldSteps, WORLD_HIGH } from '../../src/render/world/world';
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
  });
});
