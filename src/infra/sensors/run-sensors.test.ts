import { afterEach, describe, expect, it, vi } from 'vitest';
import { Emitter } from './emitter';
import { FOOTPOD_PRESENT_MS, RunSensors, RUN_FRESH_MS } from './run-sensors';
import { SimulatedTreadmill } from './simulated-treadmill';
import type { Measurement } from './types';

class FakeSource extends Emitter {
  send(m: Measurement) {
    this.emit('measurement', m);
  }
}

function setup() {
  let now = 0;
  const sensors = new RunSensors(() => now);
  const mill = new FakeSource();
  const pod = new FakeSource();
  sensors.attachTreadmill(mill);
  sensors.attachFootpod(pod);
  return { sensors, mill, pod, at: (t: number) => (now = t) };
}

describe('RunSensors : coefficient du profil', () => {
  it('corrige la vitesse du tapis comme celle du capteur de foulée', () => {
    let now = 0;
    const sensors = new RunSensors(() => now, () => 0.9);
    const mill = new FakeSource();
    const pod = new FakeSource();
    sensors.attachTreadmill(mill);
    mill.send({ t: 0, speedKmh: 10 });
    expect(sensors.reading(0).speedMs).toBeCloseTo((10 / 3.6) * 0.9, 6);
    sensors.attachFootpod(pod);
    sensors.setCalibration(1.1);
    now = 100;
    pod.send({ t: 100, speedKmh: 10 });
    expect(sensors.reading(100).speedMs).toBeCloseTo((10 / 3.6) * 1.1 * 0.9, 6);
  });
});

describe('RunSensors', () => {
  it('sans mesure, la vitesse est nulle et sans source', () => {
    expect(new RunSensors(() => 0).reading()).toEqual({ t: 0, speedMs: 0 });
  });

  it('le capteur de foulée dit si le coureur fait des pas, même quand il se tait un moment ; le tapis seul ne le dit pas', () => {
    const { sensors, mill, pod } = setup();
    mill.send({ t: 0, speedKmh: 10 });
    expect(sensors.reading(0).steps).toBeUndefined();
    pod.send({ t: 0, speedKmh: 0 });
    expect(sensors.reading(0).steps).toBe(false);
    pod.send({ t: 100, speedKmh: 9, stepCadenceSpm: 168 });
    expect(sensors.reading(100).steps).toBe(true);
    mill.send({ t: 20_000, speedKmh: 10 });
    expect(sensors.reading(20_000).steps).toBe(false);
    expect(sensors.reading(100 + FOOTPOD_PRESENT_MS + 1).steps).toBeUndefined();
  });

  it('tapis seul : vitesse, inclinaison et cadence du tapis', () => {
    const { sensors, mill } = setup();
    mill.send({ t: 0, speedKmh: 10.8, inclinePct: 3, stepCadenceSpm: 165 });
    expect(sensors.reading(100)).toEqual({ t: 100, speedMs: 3, speedSource: 'treadmill', inclinePct: 3, cadenceSpm: 165 });
  });

  it('le capteur de foulée prime pour la vitesse, la cadence et la puissance, étalonné ; l’inclinaison reste au tapis', () => {
    const { sensors, mill, pod } = setup();
    sensors.setCalibration(1.02);
    mill.send({ t: 0, speedKmh: 10.8, inclinePct: 2, stepCadenceSpm: 160 });
    pod.send({ t: 0, speedKmh: 10.8, stepCadenceSpm: 174 });
    pod.send({ t: 0, powerW: 270 });
    const r = sensors.reading(0);
    expect(r.speedMs).toBeCloseTo(3.06, 9);
    expect(r).toMatchObject({ speedSource: 'footpod', cadenceSpm: 174, inclinePct: 2, powerW: 270 });
  });

  it('un capteur de foulée qui se tait cède la place au tapis, puis plus rien', () => {
    const { sensors, mill, pod } = setup();
    pod.send({ t: 0, speedKmh: 12 });
    mill.send({ t: 2000, speedKmh: 10.8 });
    expect(sensors.reading(RUN_FRESH_MS).speedSource).toBe('footpod');
    expect(sensors.reading(RUN_FRESH_MS + 1).speedSource).toBe('treadmill');
    expect(sensors.reading(2000 + RUN_FRESH_MS + 1)).toEqual({ t: 2000 + RUN_FRESH_MS + 1, speedMs: 0, steps: false });
  });

  it('publie une lecture à chaque mesure', () => {
    const { sensors, mill, at } = setup();
    const got: number[] = [];
    sensors.on('reading', (r) => got.push(r.speedMs));
    at(500);
    mill.send({ t: 500, speedKmh: 7.2 });
    expect(got).toEqual([2]);
  });

  it('oublie un appareil retiré ou remplacé', () => {
    const { sensors, mill, pod } = setup();
    pod.send({ t: 0, speedKmh: 12 });
    sensors.detach('footpod');
    pod.send({ t: 0, speedKmh: 12 });
    expect(sensors.reading(0).speedMs).toBe(0);
    const other = new FakeSource();
    sensors.attachTreadmill(other);
    mill.send({ t: 0, speedKmh: 10 });
    expect(sensors.reading(0).speedMs).toBe(0);
    other.send({ t: 0, speedKmh: 7.2 });
    expect(sensors.reading(0).speedMs).toBeCloseTo(2, 9);
  });

  it('écarte une valeur illisible', () => {
    const { sensors, mill } = setup();
    mill.send({ t: 0, speedKmh: NaN });
    expect(sensors.reading(0).speedSource).toBeUndefined();
  });
});

describe('SimulatedTreadmill', () => {
  afterEach(() => vi.useRealTimers());

  it('la bande rejoint la vitesse demandée, inclinaison comprise', async () => {
    vi.useFakeTimers();
    const sim = new SimulatedTreadmill(() => Date.now());
    const got: Measurement[] = [];
    sim.on('measurement', (m) => got.push(m));
    await sim.connect();
    sim.setSpeed(8);
    sim.setIncline(4);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(got.at(-1)).toMatchObject({ speedKmh: 8, inclinePct: 4 });
    expect(got.at(-1)!.distanceM).toBeGreaterThan(10);
    await sim.disconnect();
    const n = got.length;
    await vi.advanceTimersByTimeAsync(2000);
    expect(got).toHaveLength(n);
  });

  it('suit le temps écoulé, même quand la page ne laisse passer qu’une minuterie de temps en temps', async () => {
    vi.useFakeTimers();
    let now = 0;
    const sim = new SimulatedTreadmill(() => now);
    const got: Measurement[] = [];
    sim.on('measurement', (m) => got.push(m));
    await sim.connect();
    sim.setSpeed(11);
    now = 20_000; // vingt secondes, et une seule minuterie servie
    await vi.advanceTimersByTimeAsync(250);
    expect(got.at(-1)).toMatchObject({ speedKmh: 11 });
    // La bande est montée de 1 km/h par seconde pendant 11 s, puis a tourné à 11 km/h pendant 9 s.
    expect(got.at(-1)!.distanceM).toBeGreaterThanOrEqual(44);
    expect(got.at(-1)!.distanceM).toBeLessThanOrEqual(45);
    sim.setSpeed(5);
    now += 3000;
    await vi.advanceTimersByTimeAsync(250);
    expect(got.at(-1)).toMatchObject({ speedKmh: 8 });
    await sim.disconnect();
  });
});
