import { mergeConfig, type ConfigEnv } from 'vite';
import base from '../../vite.config.ts';

/**
 * Le banc de la sortie (`ride-bench.html`) compilé comme l'application en production : code minifié, three.js en
 * morceau à part, monde précalculé servi comme en ligne. `BENCH_OUT` donne le dossier de sortie ; on le sert ensuite par
 * `vite preview --outDir` (voir `tools/perf/run-bench.mjs`, `ANDROID=1`).
 *
 *   BENCH_OUT=dist-bench npx vite build -c tools/perf/vite.bench.config.ts
 */
export default (env: ConfigEnv) =>
  mergeConfig(typeof base === 'function' ? (base as (e: ConfigEnv) => object)(env) : base, {
    build: { outDir: process.env.BENCH_OUT ?? 'dist-bench', emptyOutDir: true, rolldownOptions: { input: 'tools/perf/ride-bench.html' } },
  });
