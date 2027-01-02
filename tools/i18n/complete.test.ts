/**
 * Aucun texte oublié, dans le code comme dans la page, pour les langues en cours de traduction ou publiées : ni traduction
 * manquante, ni texte français écrit hors de `tr`.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TRANSLATING } from '../../src/shared/i18n/lang.ts';
import { problems } from './check.ts';
import { plainNewsTexts } from './news.ts';
import { frenchOutsideTr, textsOutsideTr, vocabulary } from './french.ts';
import { translateHtml } from './html.ts';
import { keysIn } from './keys.ts';

const root = new URL('../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
/** Les sources qui écrivent des textes : l'application et le Worker, sans les tests, leurs doublures ni les nouveautés. */
const sources = ['src', 'worker'].flatMap((dir) =>
  readdirSync(new URL(`${dir}/`, root), { recursive: true, encoding: 'utf8' })
    .map((f) => `${dir}/${f.replaceAll('\\', '/')}`)
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !/\/(testing|__tests__)\/|^src\/shared\/i18n\//.test(f))
    .map((f) => ({ file: f, source: read(f) })),
);
const code = sources.map((s) => keysIn(s.source, s.file));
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
    expect(problems(dict, codeKeys, pageKeys)).toEqual([]);
  });

  // Ce qui prouve que rien n'échappe à la traduction de la page : une fois tout traduit, il ne reste aucun accent français.
  it('l’accueil entier passe par la traduction', () => {
    const all = Object.fromEntries(pageKeys.map((k) => [k, 'x']));
    const left = translateHtml(home, all, 'en').html.replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1>/g, '');
    expect(left.split('\n').filter((line) => /[àâçéèêëîïôùûœ]/i.test(line)).map((line) => line.trim().slice(0, 120))).toEqual([]);
  });
});

describe('textes français hors de `tr`', () => {
  // Les exceptions connues, fichier par fichier : journaux passés par un autre chemin, noms de lieux, décor, erreurs internes.
  const kept = JSON.parse(read('tools/i18n/french-kept.json')) as Record<string, string[]>;
  // Les anciennes nouveautés ne se traduisent pas (design des langues).
  const checked = sources.filter((s) => !s.file.startsWith('src/domain/whatsnew/catalog/'));
  const words = vocabulary(JSON.parse(read('src/shared/i18n/en.json')) as Record<string, string>);

  it('aucun nouveau : passe-le à `tr`, ou, si le cycliste ne le lit jamais, ajoute-le à tools/i18n/french-kept.json', () => {
    const added = checked.flatMap(({ file, source }) => frenchOutsideTr(source, file, words).filter((t) => !kept[file]?.includes(t)).map((t) => `${file} : « ${t} »`));
    expect([...new Set(added)]).toEqual([]);
  });

  it('aucune exception périmée : retire de french-kept.json ce qui n’est plus dans le code', () => {
    const texts = new Map(checked.map(({ file, source }) => [file, new Set(textsOutsideTr(source, file))]));
    expect(Object.entries(kept).flatMap(([file, list]) => list.filter((t) => !texts.get(file)?.has(t)).map((t) => `${file} : « ${t} »`))).toEqual([]);
  });
});

describe('nouveautés', () => {
  // Les entrées écrites avant cette règle restent en français (design des langues) : cette liste ne s'allonge pas.
  const old = new Set(JSON.parse(read('src/domain/whatsnew/french-only.json')) as string[]);
  const added = sources.filter((s) => s.file.startsWith('src/domain/whatsnew/catalog/') && !old.has(s.file.slice('src/domain/whatsnew/catalog/'.length, -'.ts'.length)));

  it('toute nouvelle entrée écrit son titre, son texte et son bouton avec `tr` : ils sont alors exigés dans les trois langues', () => {
    expect(added.flatMap((s) => plainNewsTexts(s.source, s.file).map((name) => `${s.file} : ${name}`))).toEqual([]);
  });
});
