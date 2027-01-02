import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { precacheManifest, serviceWorkerSource } from './service-worker';

function publicDir(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'public-'));
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(join(dir, name, '..'), { recursive: true });
    writeFileSync(join(dir, name), body);
  }
  return dir;
}

const BUNDLE = {
  'index.html': '<html>v1</html>',
  'assets/index-abc.js': 'code',
  'assets/index-abc.js.map': '{}',
  'assets/barlow-latin-500-normal-x.woff2': 'f',
  'assets/barlow-latin-500-normal-y.woff': 'f',
  'assets/bike-123.glb': 'glb',
  'assets/birds-9.mp3': 'mp3',
};

describe('precacheManifest', () => {
  const pub = publicDir({ 'favicon.svg': '<svg/>', 'strava/logo.svg': '<svg/>', _headers: 'x', 'robots.txt': 'x', 'og-image.jpg': 'x', 'confidentialite.html': 'x', 'conditions.html': 'x', 'home-trainers-compatibles.html': 'x', 'seances-zwo-erg-mrc.html': 'x', 'home-trainer-ipad-iphone.html': 'x', 'application-home-trainer-gratuite.html': 'x', 'pages.css': 'x' });

  it('liste la page, les fichiers du paquet et ceux de public/, sans cartes de sources, polices .woff ni sons des lieux', () => {
    const { urls } = precacheManifest(BUNDLE, pub);
    expect(urls).toEqual(['/', '/assets/barlow-latin-500-normal-x.woff2', '/assets/bike-123.glb', '/assets/index-abc.js', '/favicon.svg', '/strava/logo.svg']);
  });

  it('change de version quand index.html ou un fichier de public/ change, pas sinon', () => {
    const v1 = precacheManifest(BUNDLE, pub).version;
    expect(precacheManifest({ ...BUNDLE }, pub).version).toBe(v1);
    expect(precacheManifest({ ...BUNDLE, 'index.html': '<html>v2</html>' }, pub).version).not.toBe(v1);
    expect(precacheManifest(BUNDLE, publicDir({ 'favicon.svg': '<svg>2</svg>', 'strava/logo.svg': '<svg/>' })).version).not.toBe(v1);
  });
});

/** Exécute sw.js dans un faux contexte de service worker : caches en mémoire, réseau simulé. */
/** Entrée de cache : le texte seul (script, ou page pour « / »), ou le texte avec son Content-Type. */
type Stored = string | { body: string; type: string };
/** `net` : réponses du réseau qui diffèrent du cas normal (un script qui répond, la page pour « / »). */
type NetworkAnswer = { body: string; type: string; ok?: boolean };

function runWorker(precache: string[], version = 'v2', shellHtml?: string, net: Record<string, NetworkAnswer> = {}, installed = true, languages: Record<string, string[]> = {}, open_tabs: string[] = []) {
  const stores = new Map<string, Map<string, Stored>>();
  const network: string[] = [];
  const skipped: boolean[] = [];
  const keyOf = (r: string | { url: string }) => new URL(typeof r === 'string' ? r : r.url, 'https://app.test').pathname;
  const typeOf = (path: string) => (path === '/' || path.endsWith('.html') ? 'text/html' : 'text/javascript');
  const reply = (path: string, stored: Stored, ok = true) => {
    const { body, type } = typeof stored === 'string' ? { body: stored, type: typeOf(path) } : stored;
    return { ok, text: async () => body, headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? type : null) } };
  };
  const answer = (path: string) => {
    const n = net[path];
    if (n) return reply(path, n, n.ok ?? true);
    return reply(path, path === '/' && shellHtml !== undefined ? shellHtml : `réseau ${path}`);
  };
  const open = async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name)!;
    return {
      put: async (r: string | { url: string }, response: ReturnType<typeof reply>) =>
        void store.set(keyOf(r), { body: await response.text(), type: response.headers.get('content-type') ?? '' }),
      delete: async (r: string | { url: string }) => store.delete(keyOf(r)),
      match: async (r: string | { url: string }) => {
        const stored = store.get(keyOf(r));
        return stored === undefined ? undefined : reply(keyOf(r), stored);
      },
    };
  };
  const caches = {
    open,
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  };
  const listeners: Record<string, (e: unknown) => void> = {};
  const self = {
    location: { origin: 'https://app.test' },
    registration: { active: installed ? {} : null },
    clients: { claim: async () => {}, matchAll: async () => open_tabs.map((url) => ({ url })) },
    skipWaiting: () => void skipped.push(true),
    addEventListener: (type: string, fn: (e: unknown) => void) => (listeners[type] = fn),
  };
  const offline = { on: false };
  const fetch = async (r: { url: string }) => {
    if (offline.on) throw new TypeError('hors ligne');
    network.push(keyOf(r));
    return answer(keyOf(r));
  };
  new Function('self', 'caches', 'fetch', 'Request', serviceWorkerSource(version, precache, languages))(self, caches, fetch, class { constructor(public url: string) {} });

  async function lifecycle(type: 'install' | 'activate') {
    let done: Promise<unknown> = Promise.resolve();
    listeners[type]!({ waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
  }
  /** Réponse du service worker, ou `undefined` s'il laisse passer la requête au réseau. */
  async function request(url: string, init: { method?: string; mode?: string } = {}) {
    let answer: Promise<unknown> | undefined;
    let later: Promise<unknown> = Promise.resolve();
    listeners.fetch!({ request: { url, method: init.method ?? 'GET', mode: init.mode ?? 'cors' }, respondWith: (p: Promise<unknown>) => (answer = p), waitUntil: (p: Promise<unknown>) => (later = p) });
    const response = (await answer) as { text?: () => Promise<string> } | undefined;
    await later;
    return response && typeof response.text === 'function' ? response.text() : response;
  }
  function message(data: unknown) {
    listeners.message!({ data });
  }
  return { stores, network, skipped, offline, lifecycle, request, message };
}

describe('sw.js', () => {
  it('précache tout à l’installation, puis sert la page et les fichiers depuis le cache, sans réseau', async () => {
    const w = runWorker(['/', '/assets/index-abc.js']);
    await w.lifecycle('install');
    expect([...w.stores.get('ma-moulinette-app-v2')!.keys()]).toEqual(['/', '/assets/index-abc.js']);
    w.network.length = 0; // l'installation a utilisé le réseau ; ensuite, plus rien
    expect(await w.request('https://app.test/?renderer=webgl2#sortie', { mode: 'navigate' })).toBe('réseau /');
    expect(await w.request('https://app.test/seances', { mode: 'navigate' })).toBe('réseau /');
    expect(await w.request('https://app.test/assets/index-abc.js')).toBe('réseau /assets/index-abc.js');
    expect(w.network).toEqual([]);
  });

  it('laisse les pages légales et de contenu au réseau, sous leurs deux adresses', async () => {
    const w = runWorker(['/']);
    await w.lifecycle('install');
    const pages = ['confidentialite', 'conditions', 'application-home-trainer-gratuite', 'home-trainer-ipad-iphone', 'home-trainers-compatibles', 'seances-zwo-erg-mrc'];
    for (const path of pages.flatMap((p) => [p, `${p}.html`])) {
      expect(await w.request(`https://app.test/${path}`, { mode: 'navigate' })).toBeUndefined();
    }
  });

  it('va au réseau pour un fichier hors précache', async () => {
    const w = runWorker(['/']);
    await w.lifecycle('install');
    w.network.length = 0;
    expect(await w.request('https://app.test/assets/autre.js')).toBe('réseau /assets/autre.js');
    expect(w.network).toEqual(['/assets/autre.js']);
  });

  it('ne touche ni à /api/, ni aux autres sites, ni à ce qui n’est pas GET', async () => {
    const w = runWorker(['/']);
    await w.lifecycle('install');
    expect(await w.request('https://app.test/api/auth/me')).toBeUndefined();
    expect(await w.request('https://app.test/api/logs/ingest', { method: 'POST' })).toBeUndefined();
    expect(await w.request('https://www.strava.com/oauth/authorize', { mode: 'navigate' })).toBeUndefined();
    expect(await w.request('https://app.test/assets/index-abc.js', { method: 'POST' })).toBeUndefined();
  });

  it('à l’activation, supprime les versions précédentes mais garde le portrait du coureur', async () => {
    const w = runWorker(['/']);
    w.stores.set('ma-moulinette-app-v1', new Map());
    w.stores.set('ma-moulinette-portrait', new Map());
    await w.lifecycle('install');
    await w.lifecycle('activate');
    expect([...w.stores.keys()].sort()).toEqual(['ma-moulinette-app-v2', 'ma-moulinette-portrait']);
  });

  it('ne prend le relais qu’à la demande de la page (message « skip-waiting »)', async () => {
    const w = runWorker(['/']);
    await w.lifecycle('install');
    expect(w.skipped).toEqual([]);
    w.message('autre chose');
    expect(w.skipped).toEqual([]);
    w.message('skip-waiting');
    expect(w.skipped).toEqual([true]);
  });
});

describe('sw.js : page cassée par un déploiement', () => {
  it('refuse d’installer une version dont la page demande un fichier hors de sa liste', async () => {
    const w = runWorker(['/', '/assets/index-new.js'], 'v2', '<script src="/assets/index-old.js"></script>');
    await expect(w.lifecycle('install')).rejects.toThrow();
    expect(w.stores.has('ma-moulinette-app-v2')).toBe(false);
  });

  it('installe une version cohérente sans forcer le relais', async () => {
    const w = runWorker(['/', '/assets/index-new.js'], 'v2', '<script src="/assets/index-new.js"></script>');
    w.stores.set('ma-moulinette-app-v1', new Map([['/', '<script src="/assets/a.js"></script>'], ['/assets/a.js', 'x']]));
    await w.lifecycle('install');
    expect(w.skipped).toEqual([]);
  });

  // Le serveur renvoie index.html en 200 pour tout fichier absent (page unique) : cache.addAll l'aurait rangée sous le
  // nom du script, et l'application ne démarrait plus (« Expected a JavaScript-or-Wasm module script… text/html »).
  it('refuse d’installer quand un fichier absent du serveur reçoit la page à la place', async () => {
    const page = '<script src="/assets/index-new.js"></script>';
    const w = runWorker(['/', '/assets/index-new.js'], 'v2', page, { '/assets/index-new.js': { body: page, type: 'text/html; charset=utf-8' } });
    await expect(w.lifecycle('install')).rejects.toThrow(/index-new\.js/);
    expect(w.stores.has('ma-moulinette-app-v2')).toBe(false);
  });

  it('refuse d’installer sur une réponse en erreur', async () => {
    const w = runWorker(['/', '/assets/index-new.js'], 'v2', '<script src="/assets/index-new.js"></script>', {
      '/assets/index-new.js': { body: 'x', type: 'text/javascript', ok: false },
    });
    await expect(w.lifecycle('install')).rejects.toThrow();
  });

  it('accepte les pages .html de public/ (conditions, hors ligne) comme du HTML légitime', async () => {
    const w = runWorker(['/', '/offline.html', '/assets/index-new.js'], 'v2', '<script src="/assets/index-new.js"></script>');
    await w.lifecycle('install');
    expect([...w.stores.get('ma-moulinette-app-v2')!.keys()]).toContain('/offline.html');
  });

  it('prend le relais tout de suite quand une version installée a rangé la page sous le nom d’un script', async () => {
    const w = runWorker(['/', '/assets/index-new.js'], 'v2', '<script src="/assets/index-new.js"></script>');
    w.stores.set(
      'ma-moulinette-app-v1',
      new Map<string, Stored>([
        ['/', '<script src="/assets/index-old.js"></script>'],
        ['/assets/index-old.js', { body: '<!doctype html>', type: 'text/html' }],
      ]),
    );
    await w.lifecycle('install');
    expect(w.skipped).toEqual([true]);
  });

  it('prend le relais tout de suite quand la version installée a une page cassée', async () => {
    const w = runWorker(['/', '/assets/index-new.js'], 'v2', '<script src="/assets/index-new.js"></script>');
    w.stores.set('ma-moulinette-app-v1', new Map([['/', '<script src="/assets/index-gone.js"></script>']]));
    await w.lifecycle('install');
    expect(w.skipped).toEqual([true]);
  });

  // Une installation coupée (application fermée pendant le téléchargement) laisse un cache à moitié rempli : le prendre pour
  // la version en service rechargeait la page d'elle-même, sans jamais montrer « Mettre à jour ».
  it('attend la demande de la page quand seul un reste d’installation coupée est incomplet', async () => {
    const page = '<script src="/assets/index-new.js"></script>';
    const w = runWorker(['/', '/assets/index-new.js'], 'v3', page);
    w.stores.set('ma-moulinette-app-v1', new Map([['/', '<script src="/assets/a.js"></script>'], ['/assets/a.js', 'x']]));
    w.stores.set('ma-moulinette-app-v2', new Map([['/assets/b.js', 'x']]));
    await w.lifecycle('install');
    expect(w.skipped).toEqual([]);
  });

  it('ne force rien à la première installation, même après une tentative coupée', async () => {
    const w = runWorker(['/', '/assets/index-new.js'], 'v2', '<script src="/assets/index-new.js"></script>', {}, false);
    w.stores.set('ma-moulinette-app-v1', new Map());
    await w.lifecycle('install');
    expect(w.skipped).toEqual([]);
  });
});

describe('sw.js : les autres langues', () => {
  const precache = ['/', '/assets/index.js'];
  const languages = { en: ['/en/', '/assets/i18n-en.js'], de: ['/de/', '/assets/i18n-de.js'] };
  const page = (lang: string) => ({ body: `<script src="/assets/i18n-${lang}.js"></script><script src="/assets/index.js"></script>`, type: 'text/html' });
  const net = { '/': { body: '<script src="/assets/index.js"></script>', type: 'text/html' }, '/en/': page('en'), '/de/': page('de') };
  const start = (tabs: string[] = []) => runWorker(precache, 'v2', undefined, net, true, languages, tabs);
  const cached = (w: ReturnType<typeof start>) => [...w.stores.get('ma-moulinette-app-v2')!.keys()].sort();
  const go = (w: ReturnType<typeof start>, path: string) => w.request(`https://app.test${path}`, { mode: 'navigate' });

  it('en français, ne télécharge rien des autres langues', async () => {
    const w = start(['https://app.test/']);
    await w.lifecycle('install');
    expect(cached(w)).toEqual(['/', '/assets/index.js']);
  });

  it('garde d’emblée la langue d’un onglet ouvert : hors ligne, elle s’ouvre', async () => {
    const w = start(['https://app.test/en/#accueil']);
    await w.lifecycle('install');
    expect(cached(w)).toEqual(['/', '/assets/i18n-en.js', '/assets/index.js', '/en/']);
    w.offline.on = true;
    expect(await go(w, '/en/?a=1')).toBe(net['/en/'].body);
  });

  it('à la mise à jour, garde les langues de la version d’avant', async () => {
    const w = start();
    w.stores.set('ma-moulinette-app-v1', new Map([['/de/', 'ancienne']]));
    await w.lifecycle('install');
    expect(cached(w)).toContain('/de/');
    expect(cached(w)).not.toContain('/en/');
  });

  it('une langue choisie en cours de route vient du réseau, puis reste disponible', async () => {
    const w = start();
    await w.lifecycle('install');
    expect(await go(w, '/de/')).toBe(net['/de/'].body);
    expect(cached(w)).toEqual(['/', '/assets/i18n-de.js', '/assets/index.js', '/de/']);
    w.offline.on = true;
    expect(await go(w, '/de/')).toBe(net['/de/'].body);
  });

  it('ne garde pas la page d’une autre version, qui demande des fichiers inconnus', async () => {
    const w = runWorker(precache, 'v2', undefined, { ...net, '/en/': { body: '<script src="/assets/index-neuf.js"></script>', type: 'text/html' } }, true, languages);
    await w.lifecycle('install');
    await go(w, '/en/');
    expect(cached(w)).toEqual(['/', '/assets/index.js']);
  });

  it('hors ligne sur une langue jamais gardée, ouvre l’application en français', async () => {
    const w = start();
    await w.lifecycle('install');
    w.offline.on = true;
    expect(await go(w, '/de/')).toBe(net['/'].body);
  });

  it('laisse au réseau les guides et pages légales traduits', async () => {
    const w = start();
    await w.lifecycle('install');
    expect(await go(w, '/en/privacy')).toBeUndefined();
    expect(await go(w, '/de/kompatible-smarttrainer.html')).toBeUndefined();
  });
});

describe('precacheManifest : les autres langues', () => {
  const pub = publicDir({ 'favicon.svg': '<svg/>', 'en/privacy.html': 'x' });
  const bundle = { ...BUNDLE, 'en/index.html': '<html>en</html>', 'en/manifest.webmanifest': '{}', 'assets/i18n-en-1234abcd.js': 'window.__mmLang={}' };

  it('les range à part du précache, page, dictionnaire et manifeste', () => {
    const { urls, languages } = precacheManifest(bundle, pub);
    expect(urls.filter((u) => /\/en\/|i18n/.test(u))).toEqual([]);
    expect(languages).toEqual({ en: ['/assets/i18n-en-1234abcd.js', '/en/', '/en/manifest.webmanifest'] });
  });

  it('une traduction retouchée change la version', () => {
    expect(precacheManifest({ ...bundle, 'en/index.html': '<html>2</html>' }, pub).version).not.toBe(precacheManifest(bundle, pub).version);
  });
});

// Le scénario « demenagement » sert sw.js avec ses propres constantes : il en manque une, et le worker ne s'installe pas.
it('le scénario « demenagement » déclare toutes les constantes que sw.js attend', () => {
  const expected = /\/\* global (.+) \*\//.exec(readFileSync('tools/offline/sw.js', 'utf8'))![1]!.split(', ');
  const scenario = readFileSync('tools/e2e/scenarios/demenagement.cjs', 'utf8');
  expect(expected.filter((name) => !scenario.includes(`const ${name} = `))).toEqual([]);
});
