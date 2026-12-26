import { afterEach, describe, expect, it, vi } from 'vitest';
import { CadenceSensor } from './cadence-sensor';
import { SimulatedCadenceSensor } from './simulated-cadence-sensor';
import { FakeChar, FakeDevice, FakeService, install, uuid } from './testing/fake-gatt';
import type { Measurement } from './types';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Un capteur CSC : `features` est le premier octet de CSC Feature (bit0 roue, bit1 manivelle). */
function csc(features?: number) {
  const measurement = new FakeChar(uuid(0x2a5b));
  const chars = [measurement];
  if (features !== undefined) chars.push(new FakeChar(uuid(0x2a5c), undefined, new DataView(Uint8Array.from([features, 0]).buffer)));
  return { measurement, device: new FakeDevice([new FakeService(uuid(0x1816), chars)]) };
}

async function connected(features?: number) {
  let now = 0;
  const { measurement, device } = csc(features);
  install(device);
  const sensor = new CadenceSensor(() => now);
  const out: Measurement[] = [];
  sensor.on('measurement', (m) => out.push(m));
  await sensor.connect();
  /** Trame « manivelle seule » : tours et heure du dernier tour (1/1024 s). */
  const crank = (revs: number, time: number, after = 1000) => {
    now += after;
    measurement.emit(0x02, revs & 0xff, revs >> 8, time & 0xff, time >> 8);
  };
  const wheel = () => measurement.emit(0x01, 1, 0, 0, 0, 0, 0);
  return { sensor, out, crank, wheel };
}

describe('CadenceSensor', () => {
  it('calcule la cadence à partir de deux trames de manivelle', async () => {
    const { out, crank } = await connected(0x02);
    crank(10, 1024);
    crank(11, 1792);
    expect(out.map((m) => m.cadenceRpm)).toEqual([80]);
  });

  it('dit 0 quand les pédales ne tournent plus depuis 2 s', async () => {
    const { out, crank } = await connected(0x02);
    crank(10, 1024);
    crank(11, 1792);
    crank(11, 1792); // 1 s sans nouveau tour : la dernière cadence tient
    crank(11, 1792);
    crank(11, 1792);
    expect(out.map((m) => m.cadenceRpm)).toEqual([80, 0]);
  });

  it('dit 0 quand les pédales ne tournent pas depuis la connexion', async () => {
    const { out, crank } = await connected(0x02);
    crank(10, 1024);
    crank(10, 1024, 2500);
    expect(out.map((m) => m.cadenceRpm)).toEqual([0]);
  });

  it('signale un capteur annoncé en vitesse seule', async () => {
    const { sensor } = await connected(0x01);
    expect(sensor.speedOnly).toBe(true);
  });

  it('sans CSC Feature, trois trames de roue seule le disent en vitesse seule, et il le signale', async () => {
    const { sensor, out, wheel } = await connected();
    const states: string[] = [];
    sensor.on('state', (s) => states.push(s));
    wheel();
    wheel();
    expect(sensor.speedOnly).toBe(false);
    wheel();
    wheel();
    expect(sensor.speedOnly).toBe(true);
    expect(states).toEqual(['connected']);
    expect(out).toEqual([]);
  });

  it('des données de manivelle l’emportent sur ce qu’annonce CSC Feature', async () => {
    const { sensor, out, crank } = await connected(0x01);
    crank(10, 1024);
    crank(11, 1792);
    expect(sensor.speedOnly).toBe(false);
    expect(out.map((m) => m.cadenceRpm)).toEqual([80]);
  });

  it('sans CSC Feature, le capteur est pris pour un capteur de cadence', async () => {
    const { sensor } = await connected();
    expect(sensor.speedOnly).toBe(false);
  });

  it('refuse un appareil sans le service Cycling Speed and Cadence', async () => {
    install(new FakeDevice([]));
    await expect(new CadenceSensor().connect()).rejects.toThrow('ce n’est pas un capteur de cadence');
  });
});

describe('SimulatedCadenceSensor', () => {
  it('émet 92 tr/min chaque seconde, puis se tait débranché', async () => {
    vi.useFakeTimers();
    const sensor = new SimulatedCadenceSensor();
    const out: (number | undefined)[] = [];
    const states: string[] = [];
    sensor.on('measurement', (m) => out.push(m.cadenceRpm));
    sensor.on('state', (s) => states.push(s));
    await sensor.connect();
    vi.advanceTimersByTime(2000);
    await sensor.disconnect();
    vi.advanceTimersByTime(2000);
    expect(out).toEqual([92, 92]);
    expect(states).toEqual(['connected', 'disconnected']);
  });
});
