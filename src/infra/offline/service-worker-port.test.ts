import { describe, expect, it } from 'vitest';
import { browserUpdatePort } from './service-worker-port';

type Listener = () => void;
class Target {
  private readonly listeners = new Map<string, Listener[]>();
  addEventListener(type: string, fn: Listener) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  dispatch(type: string) {
    for (const fn of this.listeners.get(type) ?? []) fn();
  }
}

function setup(opts: { controller: boolean; waiting?: boolean }) {
  const container = Object.assign(new Target(), { controller: opts.controller ? {} : null });
  const worker = Object.assign(new Target(), { state: 'installing' });
  const sent: unknown[] = [];
  const registration = Object.assign(new Target(), {
    waiting: opts.waiting ? { postMessage: (m: unknown) => void sent.push(m) } : null,
    installing: worker as typeof worker | null,
    unregistered: false,
    update: async () => {},
    unregister: async () => {
      registration.unregistered = true;
      return true;
    },
  });
  const stores = new Map([['ma-moulinette-app-a', 1], ['ma-moulinette-app-b', 1], ['ma-moulinette-portrait', 1]]);
  const cacheStorage = { keys: async () => [...stores.keys()], delete: async (k: string) => stores.delete(k) };
  const port = browserUpdatePort(container as never, registration as never, cacheStorage as never);
  return { container, worker, registration, port, sent, stores };
}

describe('browserUpdatePort', () => {
  it('annonce une version installée pendant que la page a déjà un service worker', () => {
    const t = setup({ controller: true });
    let waiting = 0;
    t.port.onWaiting(() => waiting++);
    t.registration.dispatch('updatefound');
    t.worker.state = 'installed';
    t.worker.dispatch('statechange');
    expect(waiting).toBe(1);
  });

  it('annonce une version dont le téléchargement avait commencé avant la mise à l’écoute', () => {
    const t = setup({ controller: true });
    let waiting = 0;
    t.port.onWaiting(() => waiting++);
    t.worker.state = 'installed';
    t.worker.dispatch('statechange');
    expect(waiting).toBe(1);
  });

  it('n’annonce qu’une fois une version vue en téléchargement puis par `updatefound`', () => {
    const t = setup({ controller: true });
    let waiting = 0;
    t.port.onWaiting(() => waiting++);
    t.registration.dispatch('updatefound');
    t.registration.dispatch('updatefound');
    t.worker.state = 'installed';
    t.worker.dispatch('statechange');
    expect(waiting).toBe(1);
  });

  it('annonce une version déjà en attente au lancement', () => {
    const t = setup({ controller: true, waiting: true });
    let waiting = 0;
    t.port.onWaiting(() => waiting++);
    expect(waiting).toBe(1);
  });

  it('ne prend pas la première installation pour une mise à jour', () => {
    const t = setup({ controller: false });
    let waiting = 0;
    t.port.onWaiting(() => waiting++);
    t.registration.dispatch('updatefound');
    t.worker.state = 'installed';
    t.worker.dispatch('statechange');
    expect(waiting).toBe(0);
  });

  it('ne prend pas la première installation pour une mise à jour, même si WebKit donne déjà un contrôleur à `installed`', () => {
    const t = setup({ controller: false });
    let waiting = 0;
    t.port.onWaiting(() => waiting++);
    t.registration.dispatch('updatefound');
    t.container.controller = {};
    t.worker.state = 'installed';
    t.worker.dispatch('statechange');
    expect(waiting).toBe(0);
  });

  it('activate écrit « skip-waiting » à la version en attente', () => {
    const t = setup({ controller: true, waiting: true });
    t.port.activate();
    expect(t.sent).toEqual(['skip-waiting']);
  });

  it('purge désinscrit le service worker et vide les caches de l’application, pas celui du portrait', async () => {
    const t = setup({ controller: true });
    await t.port.purge();
    expect(t.registration.unregistered).toBe(true);
    expect([...t.stores.keys()]).toEqual(['ma-moulinette-portrait']);
  });

  it('prise de relais : relaie controllerchange', () => {
    const t = setup({ controller: true });
    let n = 0;
    t.port.onTakeover(() => n++);
    t.container.dispatch('controllerchange');
    expect(n).toBe(1);
  });
});
