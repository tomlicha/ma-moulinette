import { describe, expect, it } from 'vitest';
import { installId } from './install-id';
import type { PerfReport, PerfSummary, StoredPerf } from './perf';
import { createPerfReporter } from './perf-reporter';
import { createLogReceiver, type LogStore, type PerfStore } from './receiver';

const summary: PerfSummary = {
  course: 'col', quality: 'low', christmas: true, backend: 'webgl2', seconds: 300, samples: 600, frameP50Ms: 33.3, frameP95Ms: 36, frameP95WorstMs: 80, frameMaxMs: 400,
  slowShare: 0.1, drawCalls: 180, triangles: 1_235_000, resolution: { start: 1.5, min: 1, max: 1.5, end: 1.25, changes: 3 }, slowSpots: [{ m: 4000, p95: 80 }],
};
const device = { dpr: 2, width: 915, height: 412, cores: 8 };
const noLogs: LogStore = { append: async () => {}, read: async () => [] };
const memory = () => {
  const mem = new Map<string, string>();
  return { mem, storage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) } };
};

describe('identifiant d’installation', () => {
  it('est tiré une fois, gardé, et partagé avec la fiche du trainer (même clé)', () => {
    const { mem, storage } = memory();
    expect(installId(storage, () => 'a')).toBe('a');
    expect(installId(storage, () => 'b')).toBe('a');
    expect(mem.get('mm.install')).toBe('a');
  });

  it('tient sans stockage', () => {
    expect(installId(undefined, () => 'z')).toBe('z');
    const refused = { getItem: () => { throw new Error('refusé'); }, setItem: () => { throw new Error('refusé'); } };
    expect(installId(refused, () => 'y')).toBe('y');
  });
});

describe('envoi des mesures de fluidité', () => {
  it('poste le résumé avec l’identifiant, le jeton et l’appareil', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const { storage } = memory();
    const reporter = createPerfReporter({
      endpoint: 'https://l/api/logs/perf', token: 't', storage, newId: () => 'inst', userAgent: 'UA', device: () => device,
      fetch: (async (url: string, init: RequestInit) => (calls.push({ url, init }), { ok: true })) as unknown as typeof fetch,
    });
    expect(await reporter.send(summary)).toBe(true);
    expect(calls[0]!.url).toBe('https://l/api/logs/perf');
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe('Bearer t');
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ install: 'inst', userAgent: 'UA', device, perf: summary });
  });

  it('ne lève jamais : réseau coupé ou refus du serveur', async () => {
    const base = { endpoint: 'x', storage: memory().storage, device: () => device };
    expect(await createPerfReporter({ ...base, fetch: (async () => { throw new Error('hors ligne'); }) as unknown as typeof fetch }).send(summary)).toBe(false);
    expect(await createPerfReporter({ ...base, fetch: (async () => ({ ok: false })) as unknown as typeof fetch }).send(summary)).toBe(false);
  });
});

describe('récepteur : route perf', () => {
  const perfStore = () => {
    const rows: StoredPerf[] = [];
    const store: PerfStore = { append: async (r: PerfReport, now) => void rows.unshift({ ...r, receivedAt: now }), list: async ({ limit }) => rows.slice(0, limit) };
    return { rows, store };
  };
  const post = (body: unknown, h: Record<string, string> = {}) => new Request('http://h/api/logs/perf', { method: 'POST', body: JSON.stringify(body), headers: h });
  const good = { install: 'i', device, perf: summary };

  it('enregistre un rapport valide', async () => {
    const { rows, store } = perfStore();
    const r = createLogReceiver({ store: noLogs, perf: store, now: () => 42 });
    expect((await r(post(good)))!.status).toBe(200);
    expect(rows).toEqual([{ ...good, receivedAt: 42 }]);
  });

  it('refuse un corps invalide, un jeton faux, un corps énorme, et répond « non configuré » sans magasin', async () => {
    const { rows, store } = perfStore();
    const r = createLogReceiver({ store: noLogs, perf: store, ingestToken: 't' });
    expect((await r(post({ nope: 1 }, { authorization: 'Bearer t' })))!.status).toBe(400);
    expect((await r(post(good, { authorization: 'Bearer x' })))!.status).toBe(403);
    expect((await r(post({ ...good, pad: 'x'.repeat(9000) }, { authorization: 'Bearer t' })))!.status).toBe(413);
    expect(rows).toEqual([]);
    expect((await createLogReceiver({ store: noLogs })(post(good)))!.status).toBe(503);
  });

  it('relit les mesures avec le jeton de lecture seulement', async () => {
    const { store } = perfStore();
    const r = createLogReceiver({ store: noLogs, perf: store, readToken: 'r' });
    expect((await r(new Request('http://h/api/logs/perfs')))!.status).toBe(403);
    expect((await r(new Request('http://h/api/logs/perfs', { headers: { authorization: 'Bearer r' } })))!.status).toBe(200);
  });
});
