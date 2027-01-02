/**
 * Génération du service worker au build (plugin Vite) : `dist/sw.js` = constantes de la version + gabarit `sw.js`.
 * Comportement du service worker : voir l'en-tête de `tools/offline/sw.js`.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Plugin } from 'vite';

/** Fichiers de public/ inutiles hors ligne : aperçu de partage, robots, configuration de l'hébergeur, pages légales et de contenu (réseau). */
const PUBLIC_SKIP = new Set([
  '_headers', 'robots.txt', 'og-image.jpg', 'confidentialite.html', 'conditions.html', 'pages.css',
  'application-home-trainer-gratuite.html', 'home-trainer-ipad-iphone.html', 'home-trainers-compatibles.html', 'seances-zwo-erg-mrc.html',
]);

const TEMPLATE = new URL('./sw.js', import.meta.url);

/** Les fichiers propres à une langue : son dictionnaire, sa page, son manifeste (tools/i18n/vite.ts). */
const LANGUAGE_FILE = /^(?:assets\/i18n-(en|de|es)-[^/]+|(en|de|es)\/.+)$/;

/** Les adresses de chaque langue, gardées hors ligne seulement chez qui s'en sert. */
export type LanguageFiles = Record<string, string[]>;

/** Source de sw.js pour une version, sa liste d'adresses et celles de chaque langue. */
export function serviceWorkerSource(version: string, precache: readonly string[], languages: LanguageFiles = {}): string {
  const constants = { VERSION: version, PRECACHE: precache, LANGUAGES: languages };
  const head = Object.entries(constants).map(([name, value]) => `const ${name} = ${JSON.stringify(value, null, 1)};\n`);
  return head.join('') + readFileSync(TEMPLATE, 'utf8');
}

function listFiles(dir: string, root = dir): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listFiles(path, root) : [relative(root, path).split('\\').join('/')];
  });
}

/**
 * Adresses à précacher et empreinte de la version. `bundle` : fichiers produits par Vite (noms à empreinte, plus
 * index.html) ; `publicDir` : copiés tels quels, donc leur contenu entre dans l'empreinte.
 */
export function precacheManifest(bundle: Record<string, string | Uint8Array>, publicDir: string): { version: string; urls: string[]; languages: LanguageFiles } {
  const hash = createHash('sha256');
  const urls = ['/'];
  const languages: LanguageFiles = {};
  for (const name of Object.keys(bundle).sort()) {
    if (name.endsWith('.map')) continue;
    const own = LANGUAGE_FILE.exec(name);
    if (own) {
      const lang = own[1] ?? own[2]!;
      hash.update(name).update(bundle[name]!);
      (languages[lang] ??= []).push(name === `${lang}/index.html` ? `/${lang}/` : `/${name}`);
      continue;
    }
    // Polices .woff : seulement pour les navigateurs sans woff2 (aucun de ceux que l'application accepte).
    if (name.endsWith('.woff')) continue;
    // Les sons des lieux (≈ 1 Mo) : chargés là où l'on roule, gardés un an par le navigateur. Hors ligne, un lieu jamais entendu reste muet.
    if (name.endsWith('.mp3')) continue;
    hash.update(name);
    if (name === 'index.html') hash.update(bundle[name]!);
    else urls.push(`/${name}`);
  }
  for (const name of listFiles(publicDir).sort()) {
    // Guides et pages légales traduits (public/en/…) : au réseau, comme en français.
    if (PUBLIC_SKIP.has(name) || /^(en|de|es)\//.test(name)) continue;
    hash.update(name).update(readFileSync(join(publicDir, name)));
    urls.push(`/${name}`);
  }
  return { version: hash.digest('hex').slice(0, 12), urls, languages };
}

export function serviceWorker(): Plugin {
  let publicDir = 'public';
  return {
    name: 'service-worker',
    apply: 'build',
    enforce: 'post', // après le plugin HTML de Vite, qui ajoute index.html au paquet
    configResolved(config) {
      publicDir = config.publicDir;
    },
    generateBundle: {
      // Après les pages des langues (tools/i18n/vite.ts), émises dans cette même étape.
      order: 'post',
      handler(_, bundle) {
        const files: Record<string, string | Uint8Array> = {};
        for (const [name, out] of Object.entries(bundle)) files[name] = out.type === 'chunk' ? out.code : out.source;
        const { version, urls, languages } = precacheManifest(files, publicDir);
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: serviceWorkerSource(version, urls, languages) });
      },
    },
  };
}
