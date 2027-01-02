/**
 * Publie le catalogue des nouveautés en `dist/nouveautes.json` (plugin Vite). Une page encore servie par l'ancienne
 * version le lit sur le réseau pour dire, dans l'invitation à mettre à jour, ce que la nouvelle apporte.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runnerImport, type Plugin } from 'vite';
import { LANGS } from '../../src/shared/i18n/lang.ts';
import type { Dictionary } from '../../src/shared/i18n/tr.ts';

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

/**
 * Chaque entrée avec son titre et son texte dans les langues où elle est traduite (`i18n`) : la page qui annonce la mise à
 * jour est celle d'avant, son dictionnaire ne les a pas.
 */
export function withTranslations(entries: Record<string, unknown>[], dictionaries: Record<string, Dictionary>): Record<string, unknown>[] {
  return entries.map((entry) => {
    const i18n = Object.entries(dictionaries).flatMap(([lang, dict]) => {
      const title = dict[entry.title as string];
      const text = dict[entry.text as string];
      return title !== undefined && text !== undefined ? [[lang, { title, text }] as const] : [];
    });
    return i18n.length ? { ...entry, i18n: Object.fromEntries(i18n) } : entry;
  });
}

const dictionaries = (): Record<string, Dictionary> =>
  Object.fromEntries(LANGS.filter((l) => l !== 'fr').map((l) => [l, JSON.parse(readFileSync(`src/shared/i18n/${l}.json`, 'utf8')) as Dictionary]));

export function newsJson(): Plugin {
  return {
    name: 'news-json',
    apply: 'build',
    async generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'nouveautes.json', source: JSON.stringify(withTranslations(await readCatalog(), dictionaries())) });
    },
  };
}
