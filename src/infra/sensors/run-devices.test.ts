import { afterEach, describe, expect, it, vi } from 'vitest';
import { dv, FakeChar, FakeDevice, FakeService, install, uuid } from './testing/fake-gatt';
import { Treadmill } from './treadmill';
import { Footpod } from './footpod';
import type { Measurement } from './types';
import { WALKINGPAD_ASK_STATS } from './protocols/walkingpad';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function collect(dev: Treadmill | Footpod): Measurement[] {
  const out: Measurement[] = [];
  dev.on('measurement', (m) => out.push(m));
  return out;
}

describe('Treadmill : tapis FTMS', () => {
  function ftmsTreadmill() {
    const data = new FakeChar(uuid(0x2acd));
    const cp = new FakeChar(uuid(0x2ad9));
    const feature = new FakeChar(uuid(0x2acc), undefined, dv(0x08, 0, 0, 0, 0x02, 0, 0, 0));
    const range = new FakeChar(uuid(0x2ad5), undefined, dv(0x00, 0x00, 0x96, 0x00, 0x05, 0x00));
    const device = new FakeDevice([new FakeService(uuid(0x1826), [feature, range, cp, data])]);
    return { data, cp, device };
  }

  it('publie vitesse, distance et inclinaison', async () => {
    const { data, device } = ftmsTreadmill();
    install(device);
    const mill = new Treadmill(() => 42);
    const got = collect(mill);
    await mill.connect();
    expect(mill.capabilities).toMatchObject({ protocol: 'ftms', incline: true, inclineControl: true, inclineRange: { min: 0, max: 15, step: 0.5 } });
    data.emit(0x0c, 0x00, 0xe8, 0x03, 0xd2, 0x04, 0x00, 0x19, 0x00, 0x00, 0x00);
    expect(got).toEqual([{ t: 42, speedKmh: 10, distanceM: 1234, inclinePct: 2.5 }]);
  });

  it('n’envoie aucune inclinaison sans permission, puis la borne à la plage du tapis', async () => {
    const { cp, device } = ftmsTreadmill();
    install(device);
    const mill = new Treadmill();
    await mill.connect();
    await expect(mill.setIncline(5)).rejects.toThrow(/non permise/);
    expect(cp.writes).toEqual([]);
    mill.allowInclineControl(true);
    await mill.setIncline(20);
    await mill.setIncline(-4);
    expect(cp.writes).toEqual([[0x00], [0x03, 0x96, 0x00], [0x03, 0x00, 0x00]]);
    mill.allowInclineControl(false);
    await expect(mill.setIncline(5)).rejects.toThrow(/non permise/);
  });

  it('refuse un home trainer FTMS : ce n’est pas un tapis', async () => {
    install(new FakeDevice([new FakeService(uuid(0x1826), [new FakeChar(uuid(0x2ad2))])]));
    await expect(new Treadmill().connect()).rejects.toThrow(/pas un tapis/);
  });
});

describe('Treadmill : WalkingPad', () => {
  it('demande l’état chaque seconde et publie vitesse, distance et cadence', async () => {
    vi.useFakeTimers();
    const notify = new FakeChar(uuid(0xfe01));
    const write = new FakeChar(uuid(0xfe02));
    install(new FakeDevice([new FakeService(uuid(0xfe00), [notify, write])]));
    let now = 0;
    const mill = new Treadmill(() => now);
    const got = collect(mill);
    await mill.connect();
    expect(mill.capabilities.protocol).toBe('walkingpad');
    expect(write.writes).toEqual([[...WALKINGPAD_ASK_STATS]]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(write.writes).toHaveLength(4);
    const status = (steps: number) => [0xf8, 0xa2, 1, 50, 1, 0, 0, 60, 0, 0, 10, 0, (steps >> 8) & 0xff, steps & 0xff, 0, 0, 0, 0, 0xfd];
    for (let i = 0; i <= 6; i++) {
      now = i * 1000;
      notify.emit(...status(1000 + i * 2));
    }
    expect(got[0]).toEqual({ t: 0, speedKmh: 5, distanceM: 100 });
    expect(got.at(-1)!.stepCadenceSpm).toBeCloseTo(120, 6);
    await mill.disconnect();
    const writes = write.writes.length;
    await vi.advanceTimersByTimeAsync(5000);
    expect(write.writes).toHaveLength(writes);
  });
});

describe('Treadmill : tapis qui ne parle que RSC', () => {
  it('lit vitesse et cadence', async () => {
    const rsc = new FakeChar(uuid(0x2a53));
    install(new FakeDevice([new FakeService(uuid(0x1814), [rsc])]));
    const mill = new Treadmill(() => 1);
    const got = collect(mill);
    await mill.connect();
    expect(mill.capabilities.protocol).toBe('rsc');
    rsc.emit(0x00, 0x00, 0x03, 85);
    expect(got[0]!.speedKmh).toBeCloseTo(10.8, 9);
    expect(got[0]!.stepCadenceSpm).toBe(170);
  });
});

describe('Footpod', () => {
  it('Stryd : vitesse, cadence, distance et puissance de course', async () => {
    const rsc = new FakeChar(uuid(0x2a53));
    const feature = new FakeChar(uuid(0x2a54), undefined, dv(0x07, 0x00));
    const power = new FakeChar(uuid(0x2a63));
    install(new FakeDevice([new FakeService(uuid(0x1814), [feature, rsc]), new FakeService(uuid(0x1818), [power])]));
    const pod = new Footpod(() => 7);
    const got = collect(pod);
    await pod.connect();
    expect(pod.hasPower).toBe(true);
    rsc.emit(0x06, 0x00, 0x03, 172, 0x39, 0x30, 0x00, 0x00);
    power.emit(0x00, 0x00, 0x18, 0x01);
    expect(got).toEqual([
      { t: 7, speedKmh: 10.8, stepCadenceSpm: 172, distanceM: 1234.5 },
      { t: 7, powerW: 280 },
    ]);
  });

  it('capteur qui compte des foulées : cadence ramenée à des pas', async () => {
    const rsc = new FakeChar(uuid(0x2a53));
    install(new FakeDevice([new FakeService(uuid(0x1814), [rsc])]));
    const pod = new Footpod(() => 0);
    const got = collect(pod);
    await pod.connect();
    expect(pod.hasPower).toBe(false);
    rsc.emit(0x00, 0x00, 0x03, 86);
    expect(got[0]!.stepCadenceSpm).toBe(172);
  });

  it('refuse un appareil sans RSC', async () => {
    install(new FakeDevice([new FakeService(uuid(0x180d), [])]));
    await expect(new Footpod().connect()).rejects.toThrow(/pas un capteur de foulée/);
  });
});
