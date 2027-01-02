import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { loadEnv, type Plugin } from 'vite';
import { configDefaults, defineConfig } from 'vitest/config';
import { createFileDeviceStore } from './tools/logs/device-store.ts';
import { bootVeil } from './tools/dev/boot-veil.ts';
import { createFilePerfStore } from './tools/logs/perf-store.ts';
import { createFileStore } from './tools/logs/file-store.ts';
import { serveWith } from './tools/logs/node-http.ts';
import { createLogReceiver, PREFIX as LOGS_PREFIX } from './src/infra/telemetry/receiver.ts';
import { LIMITS } from './src/infra/telemetry/report.ts';
import { languages } from './tools/i18n/vite.ts';
import { newsJson } from './tools/news/news-json.ts';
import { serviceWorker } from './tools/offline/service-worker.ts';

/**
 * Empreinte de ce qui dessine le portrait du coureur : les modèles, tout le code de rendu et la version de three.js.
 * Elle sert de clé au portrait gardé dans le navigateur (`src/render/riders/rider-portrait.ts`) : un nouveau modèle ou un
 * changement de rendu le refait une fois, sinon il est relu tel quel. Tout `src/render/` plutôt qu'une liste de
 * fichiers à tenir à jour : au pire, un portrait refait pour rien après une mise à jour du décor.
 */
function riderPortraitKey(): string {
  const hash = createHash('sha256');
  // `recursive` : le rendu est rangé en sous-dossiers (core, world, riders). Chemins en `/`, quel que soit le système.
  const render = readdirSync('src/render', { recursive: true, encoding: 'utf8' })
    .map((f) => f.replaceAll('\\', '/'))
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
    .sort();
  for (const f of ['src/assets/avatar.glb', 'src/assets/bike.glb', 'src/assets/bike-tri.glb', ...render.map((f) => `src/render/${f}`), 'node_modules/three/package.json']) {
    hash.update(f).update(readFileSync(f));
  }
  return hash.digest('hex').slice(0, 16);
}

/**
 * La clé du monde précalculé (`src/render/world/baked-world.ts`) : l'empreinte de tout le code dont dépend ce que le monde
 * décide, et de three.js. Un fichier précalculé par un autre code porte une autre clé et n'est jamais relu.
 */
function bakeKey(): string {
  const hash = createHash('sha256');
  const sources = readdirSync('src', { recursive: true, encoding: 'utf8' })
    .map((f) => f.replaceAll('\\', '/'))
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && /^(render|domain|shared)\//.test(f))
    .sort();
  for (const f of [...sources.map((f) => `src/${f}`), 'node_modules/three/package.json']) hash.update(f).update(readFileSync(f));
  return hash.digest('hex').slice(0, 12);
}

/**
 * Récepteur de journaux du serveur de dev : les rapports de l'application arrivent dans `.logs/reports.jsonl`.
 * Pour les recevoir à distance, voir `tools/log-server.ts`.
 */
function logReceiver(env: Record<string, string>): Plugin {
  return {
    name: 'mamoulinette-log-receiver',
    async configureServer(server) {
      await mkdir('.logs', { recursive: true });
      const receiver = createLogReceiver({
        store: createFileStore('.logs/reports.jsonl'),
        devices: createFileDeviceStore('.logs/trainers.json'),
        perf: createFilePerfStore('.logs/perf.jsonl'),
        // Dépôt ouvert : le serveur de dev n'écoute que sur localhost. Seule la lecture exige un jeton.
        readToken: env.LOG_READ_TOKEN,
      });
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith(LOGS_PREFIX)) return next();
        try {
          if (!(await serveWith(receiver, req, res, LIMITS.bodyBytes))) next();
        } catch (e) {
          res.statusCode = 500;
          res.end(e instanceof Error ? e.message : 'erreur du récepteur');
        }
      });
    },
  };
}

/**
 * Adresse publique du site dans les balises de partage (`%SITE_URL%` dans index.html) : les aperçus de liens
 * (WhatsApp, Slack, Strava…) exigent une URL absolue pour l'image. Donnée par `SITE_URL` au build (variable
 * d'environnement ou `.env`) ; sans elle, les chemins restent relatifs, ce qui suffit aux navigateurs mais pas aux aperçus.
 */
function siteUrl(env: Record<string, string>): Plugin {
  const url = (env.SITE_URL ?? '').replace(/\/+$/, '');
  return {
    name: 'site-url',
    transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', url),
  };
}

/** Un plancher de couverture, en pourcents. */
const floor = (lines: number, branches: number, functions: number, statements: number) => ({ lines, branches, functions, statements });

export default defineConfig(({ mode }) => ({
  define: { __RIDER_PORTRAIT_KEY__: JSON.stringify(riderPortraitKey()), __BAKE_KEY__: JSON.stringify(bakeKey()) },
  plugins: [
    logReceiver(loadEnv(mode, process.cwd(), ['LOG_'])),
    siteUrl(loadEnv(mode, process.cwd(), ['SITE_'])),
    newsJson(),
    bootVeil(),
    languages(),
    serviceWorker(),
  ],
  server: {
    // Comptes, données synchronisées, envoi à Strava et salle temps réel : servis par le Worker lancé à côté (`npm run dev:api`, wrangler dev
    // sur le port 8787), comme en ligne. Sans lui, l'application tourne en mode sans compte (export FIT seulement).
    proxy: {
      '/api/auth': 'http://localhost:8787',
      '/api/account': 'http://localhost:8787',
      '/api/strava': 'http://localhost:8787',
      '/api/integrations': 'http://localhost:8787',
      '/api/garmin': 'http://localhost:8787',
      '/api/sync': 'http://localhost:8787',
      '/api/segments': 'http://localhost:8787',
      '/api/world': { target: 'ws://localhost:8787', ws: true },
    },
  },
  build: {
    // Le complément de `modulepreload` de Vite pèse sur le lancement ; Chrome, Edge et iOS 17 le font d'eux-mêmes, et un
    // navigateur plus ancien charge simplement le module à la demande.
    modulePreload: { polyfill: false },
    rolldownOptions: {
      // three.js à part, sous son nom : la vue 3D et le portrait le chargent à la demande (budget : tools/ci/bundle-budget.mjs).
      output: { codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }] } },
    },
    // three.js seul fait ~1 Mio, chargé après le premier affichage : l'avertissement de Vite ne dit plus rien d'utile.
    chunkSizeWarningLimit: 1100,
  },
  // Chargé à la demande par l'export : sans cela, Vite l'optimise au premier clic et recharge la page, ce qui efface la sortie en cours.
  optimizeDeps: { include: ['@garmin/fitsdk'] },
  test: {
    // Les worktrees d'agents vivent sous .claude/ : leurs copies du code ne sont pas à tester ici.
    exclude: [...configDefaults.exclude, '.claude/**'],
    // Le monde entier (l'Alpe comprise) se construit et se contrôle en quelques secondes : sur une machine chargée, les
    // 5 s par défaut ne suffisent plus.
    testTimeout: 20_000,
    // Le relief des régions réelles, lu sur disque (le navigateur le télécharge).
    setupFiles: ['./tools/test-setup-terrain.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts', 'worker/**/*.ts'],
      exclude: ['**/*.test.ts', '**/*.d.ts'],
      reporter: ['text-summary'],
      // Planchers, un point sous le niveau mesuré le 1er janvier 2027 : ils empêchent le recul. Pas de plancher propre à
      // `ui/` ni à `composition/`, tenus par les e2e (tools/e2e/). En abaisser un est la décision de Tom.
      thresholds: {
        ...floor(69, 66, 63, 68),
        'src/domain/**': floor(98, 92, 97, 97),
        'src/app/**': floor(97, 90, 95, 95),
        'src/shared/**': floor(95, 88, 93, 94),
        'src/server/**': floor(95, 84, 90, 91),
        'src/infra/**': floor(89, 79, 78, 84),
        'src/render/**': floor(85, 78, 83, 85),
        'worker/**': floor(69, 63, 76, 68),
      },
    },
  },
}));
