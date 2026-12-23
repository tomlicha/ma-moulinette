import { describe, expect, it } from 'vitest';
import type { LastRideMeta, SavedRide } from '../domain/progress/last-ride';
import type { Recording } from '../infra/export/recorder';
import type { LastRideApi } from '../infra/net/last-ride';
import type { KeyValueStore } from '../shared/util/key-value-store';
import { LastRideBackup } from './last-ride-backup';

const PENDING = 'mamoulinette.lastride.pending';
const START = Date.UTC(2026, 11, 23, 8);
const u1 = { kind: 'signed-in' as const, id: 'u1' };
const u2 = { kind: 'signed-in' as const, id: 'u2' };

class MemStore implements KeyValueStore {
  data = new Map<string, string>();
  full = false;
  getItem = (k: string) => this.data.get(k) ?? null;
  setItem = (k: string, v: string) => {
    if (this.full) throw new Error('quota');
    this.data.set(k, v);
  };
  removeItem = (k: string) => void this.data.delete(k);
}

/** Une sortie de `minutes` partie `at` minutes après START ; son premier octet la distingue. */
function ride(at: number, minutes: number, tag = 1): SavedRide {
  const startMs = START + at * 60_000;
  return { startMs, endMs: startMs + minutes * 60_000, timerS: minutes * 60, name: 'n', description: 'd', fit: new Uint8Array([tag, 2, 3]) };
}

class FakeApi implements LastRideApi {
  saved: SavedRide[] = [];
  mode: 'done' | 'refused' | 'down' = 'done';
  remote: LastRideMeta | undefined;
  remoteFit: Uint8Array | undefined;
  /** Retient les envois tant qu'elle n'est pas tenue. */
  gate: Promise<void> | undefined;
  async save(r: SavedRide) {
    await this.gate;
    if (this.mode === 'down') throw new Error('HTTP 503');
    this.saved.push(r);
    return this.mode;
  }
  meta = async () => this.remote;
  fit = async () => this.remoteFit;
}

function setup(store = new MemStore()) {
  const api = new FakeApi();
  const log: string[] = [];
  const encoded: Recording[] = [];
  const loadEncoder = async () => ({ encodeActivity: (rec: Recording) => (encoded.push(rec), new Uint8Array([encoded.length])) });
  const backup = new LastRideBackup({ api, store, log: (m) => log.push(m), loadEncoder });
  return { api, store, log, backup, encoded };
}

/** Une sortie telle que l'export la publie (app/ride-export.ts). */
function recording(minutes: number, sport?: 'run'): Recording {
  return { ...(sport ? { sport } : {}), startMs: START, endMs: START + minutes * 60_000, elapsedS: minutes * 60, timerS: minutes * 60, samples: [], pauses: [] };
}
const names = { name: 'Ma Moulinette - Col', description: '🍁 Col' };

describe('sauvegarde de la dernière sortie', () => {
  it('encode et envoie la sortie publiée, avec son nom et son sport', async () => {
    const { api, backup } = setup();
    await backup.setAccount(u1);
    await backup.record(recording(60, 'run'), names, 0);
    expect(api.saved).toEqual([{ startMs: START, endMs: START + 3_600_000, timerS: 3600, ...names, sport: 'run', fit: new Uint8Array([1]) }]);
  });

  it('n’encode rien sous 2 minutes, sans compte, ni deux fois la même sortie', async () => {
    const { api, backup, encoded } = setup();
    await backup.record(recording(60), names, 0); // pas encore de compte
    await backup.setAccount(u1);
    await backup.record(recording(1), names, 0);
    expect(encoded).toHaveLength(0);
    await backup.record(recording(60), names, 0);
    await backup.record(recording(60), names, 0);
    expect(encoded).toHaveLength(1);
    expect(api.saved).toHaveLength(1);
  });

  it('journalise un encodage impossible', async () => {
    const store = new MemStore();
    const log: string[] = [];
    const backup = new LastRideBackup({ api: new FakeApi(), store, log: (m) => log.push(m), loadEncoder: async () => Promise.reject(new Error('hors ligne')) });
    await backup.setAccount(u1);
    await backup.record(recording(60), names, 0);
    expect(log.join()).toContain('encodage impossible');
  });

  it('envoie la sortie puis vide l’attente', async () => {
    const { api, store, backup } = setup();
    await backup.setAccount(u1);
    await backup.offer(ride(0, 60), 0);
    expect(api.saved).toHaveLength(1);
    expect(store.getItem(PENDING)).toBeNull();
    expect(backup.latest()?.startMs).toBe(START);
  });

  it('garde la sortie si l’envoi échoue, et la renvoie au flush suivant ou au lancement suivant', async () => {
    const a = setup();
    await a.backup.setAccount(u1);
    a.api.mode = 'down';
    await a.backup.offer(ride(0, 60, 7), 0);
    expect(a.store.getItem(PENDING)).not.toBeNull();
    a.api.mode = 'done';
    await a.backup.flush();
    expect(a.api.saved.map((r) => r.fit[0])).toEqual([7]);

    a.api.mode = 'down';
    await a.backup.offer(ride(90, 60, 8), 1);
    const b = setup(a.store); // application rouverte
    await b.backup.setAccount(u1);
    expect(b.api.saved).toEqual([ride(90, 60, 8)]);
    expect(b.store.getItem(PENDING)).toBeNull();
  });

  it('abandonne une sortie refusée par le serveur', async () => {
    const { api, store, backup } = setup();
    await backup.setAccount(u1);
    api.mode = 'refused';
    await backup.offer(ride(0, 60), 0);
    expect(store.getItem(PENDING)).toBeNull();
    expect(backup.latest()).toBeUndefined();
  });

  it('ne garde ni n’envoie une sortie de moins de 2 minutes', async () => {
    const { api, store, backup } = setup();
    await backup.setAccount(u1);
    await backup.offer({ ...ride(0, 2), timerS: 119 }, 0);
    expect(api.saved).toHaveLength(0);
    expect(store.getItem(PENDING)).toBeNull();
  });

  it('ne garde rien sans compte', async () => {
    const { api, store, backup } = setup();
    await backup.setAccount({ kind: 'signed-out' });
    await backup.offer(ride(0, 60), 0);
    expect(api.saved).toHaveLength(0);
    expect(store.getItem(PENDING)).toBeNull();
    expect(backup.latest()).toBeUndefined();
    expect(await backup.load()).toBeUndefined();
  });

  it('garde la sortie quand le serveur est injoignable au lancement', async () => {
    const a = setup();
    await a.backup.setAccount(u1);
    const b = setup(a.store);
    await b.backup.setAccount({ kind: 'unknown' });
    await b.backup.offer(ride(0, 60, 5), 0);
    expect(b.api.saved).toHaveLength(0);
    expect(b.backup.latest()?.startMs).toBe(START);
    expect((await b.backup.load())?.fit[0]).toBe(5); // téléchargeable hors ligne
    await b.backup.setAccount(u1);
    expect(b.api.saved).toHaveLength(1);
  });

  it('n’envoie jamais l’attente d’un compte à un autre', async () => {
    const a = setup();
    await a.backup.setAccount(u1);
    a.api.mode = 'down';
    await a.backup.offer(ride(0, 60), 0);
    const b = setup(a.store);
    await b.backup.setAccount(u2);
    expect(b.api.saved).toHaveLength(0);
    expect(b.store.getItem(PENDING)).toBeNull();
    expect(b.backup.latest()).toBeUndefined();
  });

  it('n’envoie plus quand un autre onglet a changé de compte', async () => {
    const a = setup();
    await a.backup.setAccount(u1);
    a.api.mode = 'down';
    await a.backup.offer(ride(0, 60), 0);
    const other = setup(a.store);
    await other.backup.setAccount({ kind: 'signed-out' });
    a.api.mode = 'done';
    await a.backup.flush();
    expect(a.api.saved).toHaveLength(0);
  });

  it('ne laisse pas un retour au calme remplacer la sortie', async () => {
    const { api, backup } = setup();
    await backup.setAccount(u1);
    api.mode = 'down'; // l'envoi a raté
    await backup.offer(ride(0, 60, 1), 1);
    await backup.offer(ride(61, 3, 2), 1);
    expect(backup.latest()?.startMs).toBe(START);
    api.mode = 'done';
    await backup.offer(ride(120, 3, 3), 2); // une autre sortie
    expect(api.saved.map((r) => r.fit[0])).toEqual([3]);
  });

  it('remplace la sortie par sa version complète après une reprise', async () => {
    const { api, backup } = setup();
    await backup.setAccount(u1);
    await backup.offer(ride(0, 60, 1), 1);
    await backup.offer(ride(0, 70, 2), 1);
    expect(api.saved.map((r) => r.fit[0])).toEqual([1, 2]);
  });

  it('envoie aussi la sortie proposée pendant un envoi', async () => {
    const { api, store, backup } = setup();
    await backup.setAccount(u1);
    let open!: () => void;
    api.gate = new Promise<void>((r) => (open = r));
    const first = backup.offer(ride(0, 60, 1), 1);
    const second = backup.offer(ride(90, 60, 2), 2);
    open();
    await Promise.all([first, second]);
    expect(api.saved.map((r) => r.fit[0])).toEqual([1, 2]);
    expect(store.getItem(PENDING)).toBeNull();
  });

  it('envoie depuis la mémoire si le stockage refuse l’écriture', async () => {
    const store = new MemStore();
    store.full = true;
    const { api, backup } = setup(store);
    await backup.setAccount(u1);
    await backup.offer(ride(0, 60), 0);
    expect(api.saved).toHaveLength(1);
  });

  it('latest et load prennent la plus récente, attente ou serveur', async () => {
    const { api, backup } = setup();
    api.remote = { startMs: START + 600_000, endMs: START + 4_200_000, timerS: 3600, name: 'serveur', description: 'd' };
    api.remoteFit = new Uint8Array([9]);
    await backup.setAccount(u1);
    expect(backup.latest()?.name).toBe('serveur');
    expect(await backup.load()).toEqual({ ...api.remote, fit: new Uint8Array([9]) });
    api.mode = 'down';
    await backup.offer(ride(120, 60, 4), 0);
    expect(backup.latest()?.startMs).toBe(START + 120 * 60_000);
    expect((await backup.load())?.fit[0]).toBe(4);
    api.remote = { ...api.remote, startMs: START + 240 * 60_000, endMs: START + 300 * 60_000 }; // roulée sur un autre appareil
    expect((await backup.load())?.fit[0]).toBe(9);
  });
});
