import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LastRideBackup } from '../app/last-ride-backup';
import { RideExport } from '../app/ride-export';
import type { SavedRide } from '../domain/progress/last-ride';
import type { StravaPort } from '../infra/export/strava/port';
import type { Measurement } from '../infra/sensors/types';

// L'export et la sauvegarde ensemble : ce que le compte garde après les gestes d'un coureur.

const T0 = 1_700_000_000_000;
const u1 = { kind: 'signed-in' as const, id: 'u1' };

async function app() {
  const handlers: ((m: Measurement) => void)[] = [];
  const hub = { on: (ev: string, fn: (m: Measurement) => void) => void (ev === 'measurement' && handlers.push(fn)) };
  const loadEncoder = async () => ({ encodeActivity: () => new Uint8Array([1]), fitFileName: () => 'sortie.fit' });
  const strava = {
    status: async () => ({ configured: true, connected: true }),
    isNative: () => false,
    send: async () => {
      throw new Error('réseau coupé');
    },
  } as unknown as StravaPort;
  const exporter = new RideExport({ hub: hub as never, route: () => ({ name: 'Col', emoji: '🍁' }), log: () => {}, platform: {} as never, strava, loadEncoder });
  const saved: SavedRide[] = [];
  const store = new Map<string, string>();
  const backup = new LastRideBackup({
    api: { save: async (r) => (saved.push(r), 'done'), meta: async () => undefined, fit: async () => undefined },
    store: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v), removeItem: (k) => void store.delete(k) },
    log: () => {},
    loadEncoder,
  });
  exporter.on('recorded', (rec, names, outing) => void backup.record(rec, names, outing));
  exporter.start();
  await vi.advanceTimersByTimeAsync(0);
  await backup.setAccount(u1);
  const pedal = async (seconds: number, powerW = 200) => {
    for (let i = 0; i < seconds; i++) {
      for (const h of handlers) h({ t: Date.now(), powerW, cadenceRpm: powerW ? 90 : 0 });
      vi.advanceTimersByTime(1000);
    }
    await vi.advanceTimersByTimeAsync(0);
  };
  const goHome = async () => {
    exporter.endOuting();
    await vi.advanceTimersByTimeAsync(0);
  };
  return { exporter, backup, saved, pedal, goHome };
}

describe('la sauvegarde de la dernière sortie après un envoi raté', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
  });
  afterEach(() => vi.useRealTimers());

  async function failedSend() {
    const ctx = await app();
    await ctx.pedal(600);
    ctx.exporter.onRideStopped();
    await vi.advanceTimersByTimeAsync(0);
    expect((await ctx.exporter.sendToStrava()).ok).toBe(false);
    return ctx;
  }

  it('quelques coups de pédale puis des allers-retours à l’accueil ne l’effacent pas', async () => {
    const { backup, pedal, goHome } = await failedSend();
    await pedal(5);
    await goHome();
    await pedal(150, 0);
    await goHome();
    expect(backup.latest()?.timerS).toBe(600);
  });

  it('un retour au calme publié à chaque passage à l’accueil ne l’efface pas', async () => {
    const { backup, pedal, goHome } = await failedSend();
    await pedal(180);
    await goHome();
    await pedal(30);
    await goHome();
    expect(backup.latest()?.timerS).toBe(600);
  });

  it('un autre compte sur le même appareil ne reçoit pas la sortie du premier', async () => {
    const { exporter, backup, saved, pedal, goHome } = await app();
    await pedal(600);
    exporter.onRideStopped();
    await vi.advanceTimersByTimeAsync(0);
    await backup.setAccount({ kind: 'signed-out' });
    await backup.setAccount({ kind: 'signed-in', id: 'u2' });
    await goHome();
    expect(saved).toHaveLength(1);
    expect(backup.latest()).toBeUndefined();
  });
});
