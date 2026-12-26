/**
 * `npm run bake` : fabrique le monde précalculé (voir `src/render/world/baked-world.ts`) en lançant l'outil `bake.test.ts`
 * sous Vitest, qui sait lire le code de `src/` comme Vite. Appelé par `npm run build`.
 */
import { spawnSync } from 'node:child_process';

const result = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', 'tools/bake/bake.test.ts', '--fsModuleCache=false'], {
  stdio: 'inherit',
  env: { ...process.env, BAKE_WRITE: '1' },
});
process.exit(result.status ?? 1);
