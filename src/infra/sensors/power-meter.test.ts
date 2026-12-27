import { afterEach, describe, expect, it, vi } from 'vitest';
import { PowerMeter } from './power-meter';
import { FakeChar, FakeDevice, FakeService, install, uuid } from './testing/fake-gatt';
import type { Measurement } from './types';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Un capteur Cycling Power ; `location` : l'octet de Sensor Location (0x2A5D). */
function meter(location?: number, trainer = false) {
  const measurement = new FakeChar(uuid(0x2a63));
  const chars = [measurement];
  if (location !== undefined) chars.push(new FakeChar(uuid(0x2a5d), undefined, new DataView(Uint8Array.from([location]).buffer)));
  const services = [new FakeService(uuid(0x1818), chars)];
  if (trainer) services.push(new FakeService(uuid(0x1826), []));
  return { measurement, device: new FakeDevice(services) };
}

async function connected(location?: number) {
  const { measurement, device } = meter(location);
  install(device);
  const sensor = new PowerMeter(() => 1234);
  const out: Measurement[] = [];
  sensor.on('measurement', (m) => out.push(m));
  await sensor.connect();
  return { sensor, out, measurement };
}

describe('PowerMeter', () => {
  it('publie la puissance, et l’équilibre quand le capteur l’envoie', async () => {
    const { out, measurement } = await connected();
    measurement.emit(0x00, 0x00, 0xc8, 0x00);
    measurement.emit(0x03, 0x00, 0xc8, 0x00, 96);
    expect(out).toEqual([
      { t: 1234, powerW: 200 },
      { t: 1234, powerW: 200, leftPct: 48 },
    ]);
  });

  it.each([
    [5, 'left'],
    [7, 'left'],
    [6, 'right'],
    [8, 'right'],
    [15, 'spider'],
    [0, undefined],
    [undefined, undefined],
  ])('lit où il est monté (Sensor Location %s → %s)', async (byte, location) => {
    const { sensor } = await connected(byte as number | undefined);
    expect(sensor.location).toBe(location);
  });

  it('refuse un home trainer choisi à sa place', async () => {
    const { device } = meter(undefined, true);
    install(device);
    await expect(new PowerMeter().connect()).rejects.toThrow(/home trainer/);
  });
});

/** Un capteur avec Control Point (0x2A66) : `answer` est le code de résultat rendu à la commande de zéro. */
function zeroable(answer?: number) {
  const measurement = new FakeChar(uuid(0x2a63));
  const control = new FakeChar(uuid(0x2a66), (data, self) => {
    if (answer !== undefined) queueMicrotask(() => self.emit(0x20, data[0]!, answer, 0x0c, 0x00));
  });
  const device = new FakeDevice([new FakeService(uuid(0x1818), [measurement, control])]);
  install(device);
  const sensor = new PowerMeter();
  return { sensor, control };
}

describe('PowerMeter : zéro', () => {
  it('envoie Start Offset Compensation et rend le décalage mesuré', async () => {
    const { sensor, control } = zeroable(1);
    await sensor.connect();
    expect(sensor.canZero).toBe(true);
    await expect(sensor.zero()).resolves.toBe(12);
    expect(control.writes).toEqual([[0x0c]]);
  });

  it('dit que le capteur refuse, ou ne sait pas faire', async () => {
    const refused = zeroable(4);
    await refused.sensor.connect();
    await expect(refused.sensor.zero()).rejects.toThrow(/échoué/);
    const unsupported = zeroable(2);
    await unsupported.sensor.connect();
    await expect(unsupported.sensor.zero()).rejects.toThrow(/application du fabricant/);
  });

  it('renonce quand le capteur ne répond pas', async () => {
    const { sensor } = zeroable();
    sensor.zeroTimeoutMs = 5;
    await sensor.connect();
    await expect(sensor.zero()).rejects.toThrow(/pas répondu/);
  });

  it('sans Control Point, pas de zéro à proposer', async () => {
    const { sensor } = await connected();
    expect(sensor.canZero).toBe(false);
    await expect(sensor.zero()).rejects.toThrow(/application du fabricant/);
  });
});
