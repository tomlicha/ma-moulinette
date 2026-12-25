import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Le script de reprise tel qu'il est dans index.html (le premier <script> sans type). */
const SCRIPT = /<script>([\s\S]*?)<\/script>/.exec(readFileSync(new URL('../../index.html', import.meta.url), 'utf8'))![1]!;

type Listener = (e: unknown) => void;

/** Exécute le script dans un faux navigateur. `fetch` : ce que fait le re-téléchargement du fichier fautif. */
function run(opts: { lastRecovery?: number; fetch?: (url: string, init: { cache: string }) => Promise<void> } = {}) {
  const listeners: Record<string, Listener> = {};
  const log: string[] = [];
  const storage = new Map<string, string>();
  if (opts.lastRecovery !== undefined) storage.set('mm-recover', String(opts.lastRecovery));
  const caches = {
    keys: async () => ['ma-moulinette-app-v1', 'ma-moulinette-portrait'],
    delete: async (k: string) => void log.push(`cache supprimé : ${k}`),
  };
  const env = {
    window: { caches }, // le script teste `window.caches`
    caches,
    addEventListener: (type: string, fn: Listener) => (listeners[type] = fn),
    sessionStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v) },
    navigator: { serviceWorker: { getRegistrations: async () => [{ unregister: async () => void log.push('service worker oublié') }] } },
    fetch: opts.fetch ?? (async (url: string, init: { cache: string }) => void log.push(`re-téléchargé (${init.cache}) : ${url}`)),
    location: { reload: () => void log.push('rechargé') },
  };
  new Function(...Object.keys(env), SCRIPT)(...Object.values(env));
  return { listeners, log };
}

/** La reprise attend un peu avant d'agir : le temps de savoir si la page s'en va. */
const settle = () => vi.advanceTimersByTimeAsync(2500);
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const SAFARI = { reason: new TypeError('Importing a module script failed.') };
const CHUNK = 'https://app.test/assets/garage-AbCd1234.js';

describe('index.html : reprise quand un fichier de l’application n’est pas un script', () => {
  it('élément <script> en échec : oublie service worker et caches, re-télécharge le fichier, recharge', async () => {
    const { listeners, log } = run();
    listeners.error!({ target: { tagName: 'SCRIPT', src: CHUNK } });
    await settle();
    expect(log).toContain('service worker oublié');
    expect(log).toContain('cache supprimé : ma-moulinette-app-v1');
    expect(log).not.toContain('cache supprimé : ma-moulinette-portrait');
    expect(log).toContain(`re-téléchargé (reload) : ${CHUNK}`);
    expect(log.at(-1)).toBe('rechargé'); // en dernier : le fichier est refait avant le rechargement
  });

  it('import() dynamique refusé (page HTML reçue à la place du module) : même reprise', async () => {
    const { listeners, log } = run();
    listeners.unhandledrejection!({ reason: new TypeError(`Failed to fetch dynamically imported module: ${CHUNK}`) });
    await settle();
    expect(log).toContain('re-téléchargé (reload) : /assets/garage-AbCd1234.js');
    expect(log).toContain('service worker oublié');
    expect(log.at(-1)).toBe('rechargé');
  });

  it('Safari (« Importing a module script failed. », sans adresse) : recharge sans re-téléchargement ciblé', async () => {
    const { listeners, log } = run();
    listeners.unhandledrejection!({ reason: new TypeError('Importing a module script failed.') });
    await settle();
    expect(log.some((l) => l.startsWith('re-téléchargé'))).toBe(false);
    expect(log.at(-1)).toBe('rechargé');
  });

  it('vite:preloadError : retrouve le fichier dans le message', async () => {
    const { listeners, log } = run();
    listeners['vite:preloadError']!({ payload: new Error('Unable to preload CSS for /assets/index-xyz.css') });
    await settle();
    expect(log).toContain('re-téléchargé (reload) : /assets/index-xyz.css');
    expect(log.at(-1)).toBe('rechargé');
  });

  it('ignore les autres erreurs : réseau, code de l’application, script d’un autre site', async () => {
    const { listeners, log } = run();
    listeners.unhandledrejection!({ reason: new Error('Failed to fetch') });
    listeners.unhandledrejection!({ reason: 'oups' });
    listeners.error!({ target: { tagName: 'SCRIPT', src: 'https://cdn.example/lib.js' } });
    listeners.error!({ target: { tagName: 'IMG', src: 'https://app.test/assets/a.png' } });
    await settle();
    expect(log).toEqual([]);
  });

  it('une seule reprise par minute, pour ne jamais recharger en boucle', async () => {
    const recent = run({ lastRecovery: Date.now() - 10_000 });
    recent.listeners.error!({ target: { tagName: 'SCRIPT', src: CHUNK } });
    await settle();
    expect(recent.log).toEqual([]);

    const older = run({ lastRecovery: Date.now() - 61_000 });
    older.listeners.error!({ target: { tagName: 'SCRIPT', src: CHUNK } });
    await settle();
    expect(older.log.at(-1)).toBe('rechargé');
  });

  it('recharge quand même si le re-téléchargement échoue (hors ligne)', async () => {
    const { listeners, log } = run({
      fetch: async () => {
        throw new TypeError('Failed to fetch');
      },
    });
    listeners.error!({ target: { tagName: 'SCRIPT', src: CHUNK } });
    await settle();
    expect(log.at(-1)).toBe('rechargé');
  });

  // Ordre relevé sous WebKit (scénario e2e `reprise`) : beforeunload, les imports coupés, pagehide.
  it('page rechargée pendant ses import() : Safari les dit en échec, rien ne manque', async () => {
    const { listeners, log } = run();
    listeners.beforeunload!({});
    listeners.unhandledrejection!(SAFARI);
    listeners.unhandledrejection!(SAFARI);
    await settle();
    expect(log).toEqual([]);
  });

  it('iPhone, sans beforeunload : la page partie juste après l’échec l’explique aussi', async () => {
    const { listeners, log } = run();
    listeners.unhandledrejection!(SAFARI);
    await vi.advanceTimersByTimeAsync(500);
    listeners.pagehide!({});
    await settle(); // revenue par le bouton « Précédent », la page reprend ses minuteurs
    expect(log).toEqual([]);
  });

  it('un départ annulé (« Rester sur la page ») ne désarme pas la reprise pour la suite', async () => {
    const { listeners, log } = run();
    listeners.beforeunload!({});
    await vi.advanceTimersByTimeAsync(11_000);
    listeners.unhandledrejection!(SAFARI);
    await settle();
    expect(log.at(-1)).toBe('rechargé');
  });

  it('plusieurs échecs à la suite : une seule reprise, avec l’adresse dès que l’un la donne', async () => {
    const { listeners, log } = run();
    listeners.unhandledrejection!(SAFARI);
    listeners.error!({ target: { tagName: 'SCRIPT', src: CHUNK } });
    await settle();
    expect(log.filter((l) => l === 'rechargé')).toHaveLength(1);
    expect(log).toContain(`re-téléchargé (reload) : ${CHUNK}`);
  });
});
