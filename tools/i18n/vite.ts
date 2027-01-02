/**
 * Au build, une page par langue publiée : `/en/index.html`, traduite, précédée du dictionnaire que lit `tr`
 * (src/shared/i18n/tr.ts), avec son manifeste d'installation. En développement, la même page est servie à `/en/`.
 * `MM_LANGUES=xx npm run build` produit une langue pas encore publiée, pour l'essayer.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { addressOf, LANGS, PUBLISHED, type Lang } from '../../src/shared/i18n/lang.ts';
import { pageAddress, PAGES, type Page } from '../../src/shared/i18n/pages.ts';
import type { Dictionary } from '../../src/shared/i18n/tr.ts';
import { removeAll } from '../../src/shared/util/remove-all.ts';
import { translateHtml } from './html.ts';

interface Asset {
  fileName: string;
  source: string;
}

/** Ce que lisent les aperçus de liens (`og:locale`). */
const OG_LOCALES: Readonly<Record<Lang, string>> = { fr: 'fr_CA', en: 'en_GB', de: 'de_DE', es: 'es_ES' };

const dictionary = (lang: Lang): Dictionary => JSON.parse(readFileSync(new URL(`../../src/shared/i18n/${lang}.json`, import.meta.url), 'utf8')) as Dictionary;
const dictionaryScript = (lang: Lang, dict: Dictionary): string => `window.__mmLang=${JSON.stringify({ lang, dict })};`;

const plain = (html: string) => removeAll(html, /<[^>]*>/g).replace(/\s+/g, ' ').trim();
const metaContent = (html: string, name: string) => new RegExp(`<meta\\s+name="${name}"\\s+content="([^"]*)"`).exec(html)?.[1]?.replaceAll('&quot;', '"');

/**
 * Les données structurées (`ld+json`) ne passent pas par la traduction des textes : on les refait depuis la page traduite,
 * pour ne pas dire aux moteurs en français ce que la page dit dans une autre langue.
 */
function structuredData(page: string, lang: Lang): string {
  const questions = [...page.matchAll(/<summary>([\s\S]*?)<\/summary>\s*<p>([\s\S]*?)<\/p>/g)].map(([, question, answer]) => ({
    '@type': 'Question',
    name: plain(question!),
    acceptedAnswer: { '@type': 'Answer', text: plain(answer!) },
  }));
  return page.replace(/(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/g, (all, open: string, json: string, close: string) => {
    const data = JSON.parse(json) as Record<string, unknown>;
    if (data['@type'] === 'FAQPage') data.mainEntity = questions;
    else if (data['@type'] === 'SoftwareApplication') {
      // Listes écrites en français, sans équivalent dans la page : mieux vaut ne rien dire.
      for (const key of ['browserRequirements', 'operatingSystem', 'featureList']) delete data[key];
      Object.assign(data, { url: String(data.url).replace(/\/$/, addressOf(lang)), description: metaContent(page, 'description'), inLanguage: lang });
    } else return all;
    return `${open}${JSON.stringify(data)}${close}`;
  });
}

/** La page traduite, adresses comprises : la sienne, celles des guides et des pages légales. */
export function translatedIndex(html: string, lang: Lang, dict: Dictionary): string {
  let page = translateHtml(html, dict, lang).html
    .replace(/(<link rel="canonical" href="[^"]*?)\/"/, `$1/${lang}/"`)
    .replace(/(<meta property="og:url" content="[^"]*?)\/"/, `$1/${lang}/"`)
    .replace(/(<meta property="og:locale" content=")[^"]*"/, `$1${OG_LOCALES[lang]}"`);
  for (const name of Object.keys(PAGES) as Page[]) page = page.replaceAll(`href="/${name}"`, `href="${pageAddress(name, lang)}"`);
  return structuredData(page, lang);
}

export function localisedPage(html: string, lang: Lang, dict: Dictionary, manifest: string): { page: Asset; script: Asset; webmanifest: Asset } {
  const source = dictionaryScript(lang, dict);
  const script = { fileName: `assets/i18n-${lang}-${createHash('sha256').update(source).digest('hex').slice(0, 8)}.js`, source };
  const at = html.indexOf('<script type="module"');
  if (at < 0) throw new Error('page sans script d’application : le dictionnaire ne peut pas le précéder');
  const withDict = `${html.slice(0, at)}<script src="/${script.fileName}"></script>\n${html.slice(at)}`;
  const page = translatedIndex(withDict, lang, dict).replace('href="/manifest.webmanifest"', `href="/${lang}/manifest.webmanifest"`);
  const installed = { ...(JSON.parse(manifest) as object), lang, start_url: addressOf(lang), description: metaContent(page, 'description') };
  return {
    page: { fileName: `${lang}/index.html`, source: page },
    script,
    webmanifest: { fileName: `${lang}/manifest.webmanifest`, source: JSON.stringify(installed, null, 2) },
  };
}

export function languages(extra = process.env.MM_LANGUES ?? ''): Plugin {
  const wanted = LANGS.filter((l): l is Exclude<Lang, 'fr'> => l !== 'fr' && (PUBLISHED.includes(l) || extra.split(',').includes(l)));
  return {
    name: 'mamoulinette-languages',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (!ctx.server) return;
        const lang = wanted.find((l) => ctx.originalUrl?.split(/[?#]/)[0] === addressOf(l));
        if (!lang) return;
        const dict = dictionary(lang);
        const script = `<script>${dictionaryScript(lang, dict).replaceAll('<', '\\u003c')}</script>\n`;
        const at = html.indexOf('<script type="module"');
        return translatedIndex(html.slice(0, at) + script + html.slice(at), lang, dict);
      },
    },
    generateBundle: {
      // Après Vite, qui écrit index.html (avec ses fichiers) dans cette même étape.
      order: 'post',
      handler(_options, bundle) {
        const index = bundle['index.html'];
        if (!wanted.length || index?.type !== 'asset') return;
        const manifest = readFileSync(new URL('../../public/manifest.webmanifest', import.meta.url), 'utf8');
        for (const lang of wanted) {
          for (const asset of Object.values(localisedPage(String(index.source), lang, dictionary(lang), manifest))) this.emitFile({ type: 'asset', ...asset });
        }
      },
    },
  };
}
