import { describe, expect, it } from 'vitest';
import { DEPARTURE_WORKER } from './departure.mjs';

type Handler = (event: { data?: string; waitUntil(work: Promise<unknown>): void }) => void;

function load(cacheNames: string[]) {
  const on: Record<string, Handler> = {};
  const done = { skipped: 0, unregistered: 0, deleted: [] as string[] };
  const self = {
    addEventListener: (type: string, fn: Handler) => void (on[type] = fn),
    skipWaiting: () => void done.skipped++,
    registration: { unregister: async () => void done.unregistered++ },
  };
  const caches = { keys: async () => cacheNames, delete: async (k: string) => void done.deleted.push(k) };
  new Function('self', 'caches', DEPARTURE_WORKER)(self, caches);
  return { on, done };
}

describe('script de départ', () => {
  it('ne prend pas la main de lui-même et n’intercepte aucune requête', () => {
    const { on, done } = load([]);
    on.install?.({ waitUntil() {} });
    expect(done.skipped).toBe(0);
    expect(on.fetch).toBeUndefined();
  });

  it('prend la main quand la page le demande', () => {
    const { on, done } = load([]);
    on.message!({ data: 'skip-waiting', waitUntil() {} });
    expect(done.skipped).toBe(1);
  });

  it('vide les caches de l’application, garde les autres, et se désinscrit', async () => {
    const { on, done } = load(['ma-moulinette-app-abc', 'portrait']);
    let work: Promise<unknown> = Promise.resolve();
    on.activate!({ waitUntil: (p) => void (work = p) });
    await work;
    expect(done.deleted).toEqual(['ma-moulinette-app-abc']);
    expect(done.unregistered).toBe(1);
  });
});
