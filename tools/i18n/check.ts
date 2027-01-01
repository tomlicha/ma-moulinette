/** Ce qui ne va pas dans le dictionnaire d'une langue. */
import type { Dictionary } from '../../src/shared/i18n/tr.ts';

const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort().join();

export function problems(dict: Dictionary, codeKeys: readonly string[], pageKeys: readonly string[], published: boolean): string[] {
  const needed = published ? [...codeKeys, ...pageKeys] : codeKeys;
  const used = new Set([...codeKeys, ...pageKeys]);
  return [
    ...needed.filter((k) => dict[k] === undefined).map((k) => `sans traduction : ${k}`),
    ...Object.entries(dict).filter(([k, v]) => used.has(k) && holes(k) !== holes(v)).map(([k, v]) => `valeurs différentes : ${k} → ${v}`),
    ...Object.keys(dict).filter((k) => !used.has(k)).map((k) => `entrée inutilisée : ${k}`),
  ];
}
