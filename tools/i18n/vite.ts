/**
 * Au build, une page par langue publiée : `/en/index.html`, traduite, précédée du dictionnaire que lit `tr`
 * (src/shared/i18n/tr.ts). `MM_LANGUES=en npm run build` produit une langue pas encore publiée, pour l'essayer.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { LANGS, PUBLISHED, type Lang } from '../../src/shared/i18n/lang.ts';
import type { Dictionary } from '../../src/shared/i18n/tr.ts';
import { translateHtml } from './html.ts';

interface Asset {
  fileName: string;
  source: string;
}

export function localisedPage(html: string, lang: Lang, dict: Dictionary): { page: Asset; script: Asset } {
  const source = `window.__mmLang=${JSON.stringify({ lang, dict })};`;
  const script = { fileName: `assets/i18n-${lang}-${createHash('sha256').update(source).digest('hex').slice(0, 8)}.js`, source };
  const at = html.indexOf('<script type="module"');
  if (at < 0) throw new Error('page sans script d’application : le dictionnaire ne peut pas le précéder');
  const withDict = `${html.slice(0, at)}<script src="/${script.fileName}"></script>\n${html.slice(at)}`;
  const page = translateHtml(withDict, dict, lang).html
    .replace(/(<link rel="canonical" href="[^"]*?)\/"/, `$1/${lang}/"`)
    .replace(/(<meta property="og:url" content="[^"]*?)\/"/, `$1/${lang}/"`);
  return { page: { fileName: `${lang}/index.html`, source: page }, script };
}

export function languages(extra = process.env.MM_LANGUES ?? ''): Plugin {
  const wanted = LANGS.filter((l) => l !== 'fr' && (PUBLISHED.includes(l) || extra.split(',').includes(l)));
  return {
    name: 'mamoulinette-languages',
    apply: 'build',
    generateBundle: {
      // Après Vite, qui écrit index.html (avec ses fichiers) dans cette même étape.
      order: 'post',
      handler(_options, bundle) {
        const index = bundle['index.html'];
        if (!wanted.length || index?.type !== 'asset') return;
        for (const lang of wanted) {
          const dict = JSON.parse(readFileSync(new URL(`../../src/shared/i18n/${lang}.json`, import.meta.url), 'utf8')) as Dictionary;
          for (const asset of Object.values(localisedPage(String(index.source), lang, dict))) this.emitFile({ type: 'asset', ...asset });
        }
      },
    },
  };
}
