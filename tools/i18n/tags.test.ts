/** Dans chaque dictionnaire, une entrée garde les `{valeurs}` et les balises de son texte français. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PUBLISHED } from '../../src/shared/i18n/lang.ts';
import type { Dictionary } from '../../src/shared/i18n/tr.ts';

const parts = (s: string, pattern: RegExp) => (s.match(pattern) ?? []).sort().join();

describe.each(PUBLISHED)('dictionnaire « %s »', (lang) => {
  const dict = () => JSON.parse(readFileSync(new URL(`../../src/shared/i18n/${lang}.json`, import.meta.url), 'utf8')) as Dictionary;

  it('garde les mêmes valeurs entre accolades et les mêmes balises', () => {
    const wrong = Object.entries(dict()).filter(([key, value]) => {
      const source = key.split('|', 1)[0]!;
      return parts(source, /\{\w+\}/g) !== parts(value, /\{\w+\}/g) || parts(source, /<\/?[a-z]+/g) !== parts(value, /<\/?[a-z]+/g);
    });
    expect(wrong).toEqual([]);
  });
});
