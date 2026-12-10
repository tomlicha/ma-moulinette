import { describe, expect, it } from 'vitest';
import { IntegrationStatuses, type IntegrationId, type IntegrationStatus } from './integration-statuses';

function memory() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
}

/** Un service dont la réponse est donnée à la main, appel par appel. */
function service() {
  const calls: { resolve(s: IntegrationStatus): void; reject(e: Error): void }[] = [];
  const status = () => new Promise<IntegrationStatus>((resolve, reject) => calls.push({ resolve, reject }));
  return { status, calls };
}

function setup(store = memory()) {
  const services = { 'final-surge': service(), trainingpeaks: service(), garmin: service(), intervals: service(), nolio: service() };
  const sources = Object.fromEntries(Object.entries(services).map(([id, s]) => [id, s.status])) as Record<IntegrationId, () => Promise<IntegrationStatus>>;
  const answer = (connected: boolean, call = 0) => Object.values(services).forEach((s) => s.calls[call]!.resolve({ connected }));
  return { statuses: new IntegrationStatuses(sources, store), services, answer, store };
}

describe('états des services reliés au compte', () => {
  it('ne rend rien tant que tous les services n’ont pas répondu', async () => {
    const t = setup();
    let done = false;
    const refresh = t.statuses.refresh('u1').then((s) => { done = true; return s; });
    t.services['final-surge'].calls[0]!.resolve({ connected: true });
    await new Promise((r) => setTimeout(r));
    expect(done).toBe(false);
    for (const id of ['trainingpeaks', 'garmin', 'intervals', 'nolio'] as const) t.services[id].calls[0]!.resolve({ connected: false });
    expect(await refresh).toMatchObject({ 'final-surge': { connected: true }, nolio: { connected: false } });
  });

  it('garde le dernier état connu pour la visite suivante, compte par compte', async () => {
    const first = setup();
    const refresh = first.statuses.refresh('u1');
    first.answer(true);
    await refresh;
    const next = setup(first.store);
    expect(next.statuses.known('u1').nolio).toEqual({ connected: true });
    expect(next.statuses.known('u2')).toEqual({});
  });

  it('garde le dernier état d’un service qui ne répond pas', async () => {
    const t = setup();
    const first = t.statuses.refresh('u1');
    t.answer(true);
    await first;
    const second = t.statuses.refresh('u1');
    t.services.garmin.calls[1]!.reject(new Error('503'));
    for (const id of ['final-surge', 'trainingpeaks', 'intervals', 'nolio'] as const) t.services[id].calls[1]!.resolve({ connected: false });
    expect(await second).toMatchObject({ garmin: { connected: true }, nolio: { connected: false } });
  });

  it('ne demande qu’une fois pendant qu’une demande est en route', () => {
    const t = setup();
    void t.statuses.refresh('u1');
    void t.statuses.refresh('u1');
    expect(t.services.nolio.calls).toHaveLength(1);
  });

  it('une connexion faite pendant la demande l’emporte sur sa réponse', async () => {
    const t = setup();
    const refresh = t.statuses.refresh('u1');
    t.statuses.set('u1', 'nolio', true);
    t.answer(false);
    expect((await refresh).nolio).toEqual({ connected: true });
    expect(t.statuses.known('u1').nolio).toEqual({ connected: true });
  });

  it('ignore une mémoire illisible', () => {
    const store = memory();
    store.setItem('mm:integration-statuses', '{oups');
    expect(setup(store).statuses.known('u1')).toEqual({});
  });
});
