/** Aucun texte oublié : ceux du code pour les langues en cours de traduction, ceux des pages en plus pour les langues publiées. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PUBLISHED, TRANSLATING } from '../../src/shared/i18n/lang.ts';
import { problems } from './check.ts';
import { translateHtml } from './html.ts';
import { keysIn } from './keys.ts';

const root = new URL('../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
const code = readdirSync(new URL('src/', root), { recursive: true, encoding: 'utf8' })
  .map((f) => f.replaceAll('\\', '/'))
  .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !f.startsWith('shared/i18n/'))
  .map((f) => keysIn(read(`src/${f}`), f));
const codeKeys = [...new Set(code.flatMap((c) => c.keys))];
const home = read('index.html');
const pageKeys = translateHtml(home, {}, 'fr').keys;

describe('traductions', () => {
  it('chaque texte à traduire est écrit en toutes lettres', () => {
    expect(code.flatMap((c) => c.unreadable)).toEqual([]);
  });

  it.each(TRANSLATING)('« %s » : rien ne manque, rien de trop', (lang) => {
    const path = `src/shared/i18n/${lang}.json`;
    const dict = existsSync(new URL(path, root)) ? (JSON.parse(read(path)) as Record<string, string>) : {};
    expect(problems(dict, codeKeys, pageKeys, PUBLISHED.includes(lang))).toEqual([]);
  });

  // Ce qui prouve que rien n'échappe à la traduction de la page : une fois tout traduit, il ne reste aucun accent français.
  it('l’accueil entier passe par la traduction', () => {
    const all = Object.fromEntries(pageKeys.map((k) => [k, 'x']));
    const left = translateHtml(home, all, 'en').html.replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1>/g, '');
    expect(left.split('\n').filter((line) => /[àâçéèêëîïôùûœ]/i.test(line)).map((line) => line.trim().slice(0, 120))).toEqual([]);
  });
});
