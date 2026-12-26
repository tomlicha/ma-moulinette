import { describe, expect, it, vi } from 'vitest';
import { DeviceRegistry } from '../infra/sensors/device-registry';
import type { ConnectionState } from '../infra/sensors/types';
import type { KeyValueStore } from '../shared/util/key-value-store';
import { CadenceLink, type CadenceDevice } from './cadence-link';

class FakeSensor {
  private readonly states: ((s: ConnectionState) => void)[] = [];
  private readonly heard: ((m: { cadenceRpm?: number }) => void)[] = [];
  waitingForDevice = false;
  connect = vi.fn(async (_hint?: string) => {});
  connectDevice = vi.fn(async (_d: BluetoothDevice, _keep?: boolean) => {});
  disconnect = vi.fn(async () => {});
  constructor(readonly name: string, readonly deviceId?: string) {}
  on(ev: string, fn: never) {
    if (ev === 'state') this.states.push(fn);
    if (ev === 'measurement') this.heard.push(fn);
  }
  setState(s: ConnectionState) {
    for (const fn of this.states) fn(s);
  }
  measure(cadenceRpm: number) {
    for (const fn of this.heard) fn({ t: 0, cadenceRpm } as never);
  }
}

const memory = (): KeyValueStore => {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
};

function setup(sensors: FakeSensor[] = [new FakeSensor('CAD', 'id-cad')]) {
  const announce = vi.fn();
  let read: () => number | undefined = () => undefined;
  const hub = { attachCadence: vi.fn((r: () => number | undefined) => ((read = r), announce)) };
  const registry = new DeviceRegistry(memory());
  const link = new CadenceLink({ hub, registry, log: vi.fn(), createSensor: () => sensors.shift()! as unknown as CadenceDevice });
  const changed = vi.fn();
  link.on('changed', changed);
  return { link, hub, registry, changed, announce, read: () => read() };
}

describe('CadenceLink', () => {
  it('branche le capteur au hub, le retient une fois connecté et lâche l’ancien', async () => {
    const first = new FakeSensor('CAD', 'id-cad');
    const second = new FakeSensor('CAD 2', 'id-cad2');
    const { link, changed } = setup([first, second]);
    await link.connect('CAD');
    expect(first.connect).toHaveBeenCalledWith('CAD');
    first.setState('connected');
    expect(link.state).toBe('connected');
    expect(link.known).toMatchObject({ role: 'cadence', id: 'id-cad', name: 'CAD' });
    expect(changed).toHaveBeenCalled();
    await link.connect();
    expect(first.disconnect).toHaveBeenCalled();
    first.setState('error');
    expect(link.state).toBe('connected'); // l'ancien ne parle plus
  });

  it('retrouve au lancement un capteur connu, en l’attendant', async () => {
    const sensor = new FakeSensor('CAD', 'id-cad');
    const { link } = setup([sensor]);
    const device = { name: 'CAD' } as BluetoothDevice;
    link.recall(device);
    expect(sensor.connectDevice).toHaveBeenCalledWith(device, true);
  });

  it('branche un capteur simulé sans le retenir', () => {
    const { link } = setup();
    const sim = new FakeSensor('Capteur simulé');
    link.attach(sim as unknown as CadenceDevice);
    sim.setState('connected');
    expect(link.name).toBe('Capteur simulé');
    expect(link.known).toBeUndefined();
    link.disconnect();
    expect(sim.disconnect).toHaveBeenCalled();
  });

  it('donne sa cadence au hub et le prévient à chaque mesure ; remplacé, il se tait', async () => {
    const first = new FakeSensor('CAD', 'id-cad');
    const second = new FakeSensor('CAD 2', 'id-cad2');
    const { link, announce, read } = setup([first, second]);
    await link.connect();
    first.setState('connected');
    first.measure(88);
    expect(read()).toBe(88);
    expect(announce).toHaveBeenCalledTimes(1);
    await link.connect();
    first.measure(70);
    expect(read()).toBeUndefined();
    expect(announce).toHaveBeenCalledTimes(1);
  });

  it('publie sa cadence, et l’oublie quand il se déconnecte', async () => {
    const sensor = new FakeSensor('CAD', 'id-cad');
    const { link } = setup([sensor]);
    const heard: (number | undefined)[] = [];
    link.on('cadence', (rpm) => heard.push(rpm));
    await link.connect();
    sensor.setState('connected');
    sensor.measure(88);
    expect(link.rpm).toBe(88);
    sensor.setState('disconnected');
    expect(link.rpm).toBeUndefined();
    expect(heard).toEqual([88]);
  });

  it('oublié, il n’est plus attendu : sinon il reviendrait se faire retenir', async () => {
    const sensor = new FakeSensor('CAD', 'id-cad');
    const { link, changed } = setup([sensor]);
    await link.connect();
    sensor.setState('connected');
    sensor.setState('connecting');
    changed.mockClear();
    link.forget();
    expect(sensor.disconnect).toHaveBeenCalled();
    expect(link.known).toBeUndefined();
    expect(changed).toHaveBeenCalled();
  });

  it('un capteur connecté qui se tait ne laisse pas sa dernière cadence affichée', async () => {
    vi.useFakeTimers();
    const sensor = new FakeSensor('CAD', 'id-cad');
    const { link } = setup([sensor]);
    const heard: (number | undefined)[] = [];
    link.on('cadence', (rpm) => heard.push(rpm));
    await link.connect();
    sensor.setState('connected');
    sensor.measure(88);
    vi.advanceTimersByTime(3001);
    expect(link.rpm).toBeUndefined();
    expect(heard).toEqual([88, undefined]);
    vi.useRealTimers();
  });
});
