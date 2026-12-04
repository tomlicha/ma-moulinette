/**
 * Publie le catalogue des nouveautés en `dist/nouveautes.json` (plugin Vite). Une page encore servie par l'ancienne
 * version le lit sur le réseau pour dire, dans l'invitation à mettre à jour, ce que la nouvelle apporte.
 */
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { runnerImport, type Plugin } from 'vite';

const CATALOG = 'src/domain/whatsnew/catalog';

/** Les entrées du catalogue, chacune avec son `id` (le nom du fichier), triées. */
export async function readCatalog(dir = CATALOG): Promise<Record<string, unknown>[]> {
  const files = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).sort();
  return Promise.all(
    files.map(async (file) => {
      const { module } = await runnerImport<{ default: object }>(resolve(dir, file));
      return { id: file.slice(0, -'.ts'.length), ...module.default };
    }),
  );
}

export function newsJson(): Plugin {
  return {
    name: 'news-json',
    apply: 'build',
    async generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'nouveautes.json', source: JSON.stringify(await readCatalog()) });
    },
  };
}
