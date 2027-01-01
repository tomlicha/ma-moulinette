import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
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

function runWorker(precache: string[], version = 'v2', shellHtml?: string, net: Record<string, NetworkAnswer> = {}, installed = true) {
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
    clients: { claim: async () => {}, matchAll: async () => [] },
    skipWaiting: () => void skipped.push(true),
    addEventListener: (type: string, fn: (e: unknown) => void) => (listeners[type] = fn),
  };
  const fetch = async (r: { url: string }) => (network.push(keyOf(r)), answer(keyOf(r)));
  new Function('self', 'caches', 'fetch', 'Request', serviceWorkerSource(version, precache))(self, caches, fetch, class { constructor(public url: string) {} });

  async function lifecycle(type: 'install' | 'activate') {
    let done: Promise<unknown> = Promise.resolve();
    listeners[type]!({ waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
  }
  /** Réponse du service worker, ou `undefined` s'il laisse passer la requête au réseau. */
  async function request(url: string, init: { method?: string; mode?: string } = {}) {
    let answer: Promise<unknown> | undefined;
    listeners.fetch!({ request: { url, method: init.method ?? 'GET', mode: init.mode ?? 'cors' }, respondWith: (p: Promise<unknown>) => (answer = p) });
    const response = (await answer) as { text?: () => Promise<string> } | undefined;
    return response && typeof response.text === 'function' ? response.text() : response;
  }
  function message(data: unknown) {
    listeners.message!({ data });
  }
  return { stores, network, skipped, lifecycle, request, message };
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
