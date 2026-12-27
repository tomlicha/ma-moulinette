import { describe, expect, it, vi } from 'vitest';
import { DeviceRegistry } from '../infra/sensors/device-registry';
import type { ConnectionState, Measurement } from '../infra/sensors/types';
import type { KeyValueStore } from '../shared/util/key-value-store';
import { PowerMeterLink, type PowerMeterDevice } from './power-meter-link';

class FakeMeter {
  private readonly states: ((s: ConnectionState) => void)[] = [];
  private readonly heard: ((m: Measurement) => void)[] = [];
  waitingForDevice = false;
  canZero = true;
  connect = vi.fn(async (_hint?: string) => {});
  connectDevice = vi.fn(async (_d: BluetoothDevice, _keep?: boolean) => {});
  disconnect = vi.fn(async () => {});
  zero = vi.fn(async (): Promise<number | undefined> => 12);
  constructor(public location?: 'left' | 'right' | 'spider', readonly name = 'PM', readonly deviceId = 'id-pm') {}
  on(ev: string, fn: never) {
    if (ev === 'state') this.states.push(fn);
    if (ev === 'measurement') this.heard.push(fn);
  }
  setState(s: ConnectionState) {
    for (const fn of this.states) fn(s);
  }
  send(m: Measurement) {
    for (const fn of this.heard) fn(m);
  }
}

const memory = (): KeyValueStore => {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
};

/** `null` : un capteur qui ne dit pas où il est monté. */
function setup(location: 'left' | 'right' | 'spider' | null = 'left', prefs = memory()) {
  let now = 0;
  const trainer: ((m: Measurement) => void)[] = [];
  const meter = new FakeMeter(location ?? undefined);
  const registry = new DeviceRegistry(memory());
  const link = new PowerMeterLink({
    hub: { on: ((_: string, fn: never) => (trainer.push(fn), () => {})) as never },
    registry,
    prefs,
    log: vi.fn(),
    now: () => now,
    createSensor: () => meter as unknown as PowerMeterDevice,
  });
  /** Une seconde de pédalage : le trainer puis le capteur disent leur puissance. */
  const pedal = (seconds: number, meterW: number, trainerW: number, leftPct?: number) => {
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      for (const fn of trainer) fn({ t: now, powerW: trainerW });
      meter.send({ t: now, powerW: meterW, ...(leftPct === undefined ? {} : { leftPct }) });
    }
  };
  const connect = async () => {
    await link.connect();
    meter.setState('connected');
  };
  return { link, meter, registry, prefs, pedal, connect, wait: (ms: number) => (now += ms) };
}

describe('PowerMeterLink', () => {
  it('retient le capteur connecté', async () => {
    const { registry, connect } = setup();
    await connect();
    expect(registry.get('power')).toMatchObject({ id: 'id-pm', name: 'PM' });
  });

  it('sans capteur, aucune donnée à afficher', () => {
    expect(setup().link.reading()).toBeUndefined();
  });

  it('capteur gauche : compare au trainer, perte de chaîne comprise', async () => {
    const { link, pedal, connect } = setup('left');
    await connect();
    expect(link.side).toBe('left');
    pedal(12, 196, 200);
    // 98 W × 0,975 = 95,55 W sur 200 W.
    expect(link.reading()!.leftPct).toBeCloseTo(47.8, 1);
  });

  it('capteur des deux côtés : affiche ce qu’il envoie', async () => {
    const { link, pedal, connect } = setup(null);
    await connect();
    pedal(4, 200, 210, 46);
    expect(link.side).toBe('both');
    expect(link.reading()).toEqual({ leftPct: 46 });
  });

  it('étoile de pédalier sans équilibre, ou emplacement inconnu : pas de valeur', async () => {
    for (const location of ['spider', null] as const) {
      const { link, pedal, connect } = setup(location);
      await connect();
      pedal(12, 200, 200);
      expect(link.side).toBeUndefined();
      expect(link.reading()).toEqual({ leftPct: undefined });
    }
  });

  it('le côté choisi à la main l’emporte et se garde', async () => {
    const prefs = memory();
    const first = setup('left', prefs);
    await first.connect();
    first.link.setSide('right');
    first.pedal(12, 200, 200);
    expect(first.link.reading()!.leftPct).toBeCloseTo(51.25);
    expect(setup('left', prefs).link.sideSetting).toBe('right');
  });

  it('coupé ou débranché, il ne montre plus rien', async () => {
    const { link, meter, pedal, connect, wait } = setup('left');
    await connect();
    pedal(12, 196, 200);
    wait(10_000);
    expect(link.reading()!.leftPct).toBeUndefined();
    meter.setState('disconnected');
    expect(link.reading()).toBeUndefined();
  });

  it('oublier efface le capteur connu et son côté choisi', async () => {
    const { link, registry, connect } = setup('left');
    await connect();
    link.setSide('right');
    link.forget();
    expect(registry.get('power')).toBeUndefined();
    expect(link.sideSetting).toBe('auto');
  });

  it('propose le zéro à la connexion, et ne le propose plus une fois fait', async () => {
    const { link, meter, connect } = setup('left');
    expect(link.zeroing().step).toBe('none');
    await connect();
    expect(link.zeroing().step).toBe('invite');
    const done = link.zero();
    expect(link.zeroing().step).toBe('running');
    await done;
    expect(meter.zero).toHaveBeenCalled();
    expect(link.zeroing()).toMatchObject({ step: 'done', offset: 12 });
    link.dismissZero();
    expect(link.zeroing().step).toBe('none');
  });

  it('pas de zéro à proposer à un capteur qui ne sait pas le faire', async () => {
    const { link, meter, connect } = setup('left');
    meter.canZero = false;
    await connect();
    expect(link.zeroing().step).toBe('none');
    expect(link.canZero).toBe(false);
  });

  it('un coup de pédale écarte l’invite : ce n’est plus le moment', async () => {
    const { link, pedal, connect } = setup('left');
    await connect();
    pedal(1, 150, 150);
    expect(link.zeroing().step).toBe('none');
    expect(link.pedaling).toBe(true);
  });

  it('dit pourquoi le zéro a échoué, et permet de recommencer', async () => {
    const { link, meter, connect } = setup('left');
    await connect();
    meter.zero.mockRejectedValueOnce(new Error('le capteur n’a pas répondu'));
    await link.zero();
    expect(link.zeroing()).toMatchObject({ step: 'failed', message: 'le capteur n’a pas répondu' });
    await link.zero();
    expect(link.zeroing().step).toBe('done');
  });

  it('après un zéro, les mesures d’avant ne comptent plus', async () => {
    const { link, pedal, connect, wait } = setup('left');
    await connect();
    pedal(12, 196, 200);
    pedal(1, 0, 0);
    wait(1000);
    await link.zero();
    expect(link.reading()!.leftPct).toBeUndefined();
  });
});
