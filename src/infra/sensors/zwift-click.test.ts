import { afterEach, describe, expect, it, vi } from 'vitest';
import { ZwiftClick } from './zwift-click';
import { FakeChar, FakeDevice, FakeService, install } from './testing/fake-gatt';
import { ZWIFT_CONTROL_CHAR, ZWIFT_DATA_CHAR, ZWIFT_RESPONSE_CHAR, ZWIFT_SERVICE } from './protocols/zwift';

const RIDE_ON = [0x52, 0x69, 0x64, 0x65, 0x4f, 0x6e];

/** Une manette qui répond « RideOn » à la forme que `accepts` retient. */
function fakeClick(accepts: (written: number[]) => boolean = () => true, service = ZWIFT_SERVICE) {
  const data = new FakeChar(ZWIFT_DATA_CHAR);
  const response = new FakeChar(ZWIFT_RESPONSE_CHAR);
  const control = new FakeChar(ZWIFT_CONTROL_CHAR, (written) => {
    if (accepts(written)) queueMicrotask(() => response.emit(...RIDE_ON));
  });
  const device = new FakeDevice([new FakeService(service, [data, control, response])]);
  device.name = 'Zwift Click';
  return { device, data, control };
}

function setup(fake: ReturnType<typeof fakeClick>) {
  install(fake.device);
  const click = new ZwiftClick();
  click.handshakeTimeoutMs = 10;
  const shifts: number[] = [];
  const logs: string[] = [];
  click.onShift = (by) => shifts.push(by);
  click.on('log', (m) => logs.push(m));
  return { click, shifts, logs };
}

afterEach(() => vi.unstubAllGlobals());

describe('ZwiftClick', () => {
  it('salue la manette, puis compte un cran par appui, même tenu', async () => {
    const fake = fakeClick();
    const { click, shifts } = setup(fake);
    await click.connect();
    expect(fake.control.writes).toEqual([RIDE_ON]);

    fake.data.emit(0x37, 0x08, 0x00, 0x10, 0x01);
    fake.data.emit(0x37, 0x08, 0x00, 0x10, 0x01); // toujours tenu
    fake.data.emit(0x37, 0x08, 0x01, 0x10, 0x01); // relâché
    fake.data.emit(0x37, 0x08, 0x00, 0x10, 0x01);
    fake.data.emit(0x37, 0x08, 0x01, 0x10, 0x00);
    expect(shifts).toEqual([1, 1, -1]);
  });

  it('essaie la forme de la v2 quand « RideOn » reste sans réponse', async () => {
    const fake = fakeClick((written) => written.length === 8);
    const { click } = setup(fake);
    await click.connect();
    expect(fake.control.writes).toEqual([RIDE_ON, [...RIDE_ON, 0x02, 0x03]]);
  });

  it('garde la manette sans réponse, et le note', async () => {
    const { click, logs } = setup(fakeClick(() => false));
    await click.connect();
    expect(logs).toContain('Zwift Click : pas de réponse à « RideOn »');
  });

  it('refuse une manette qui cache le service Zwift', async () => {
    const { click } = setup(fakeClick(() => true, '0000180a-0000-1000-8000-00805f9b34fb'));
    await expect(click.connect()).rejects.toThrow(/verrouillée/);
  });

  it('note un message inconnu une fois par type, en simple information', async () => {
    const fake = fakeClick();
    const { click } = setup(fake);
    const unknown: [string, string | undefined][] = [];
    click.on('log', (m, level) => m.includes('message inconnu') && unknown.push([m, level]));
    await click.connect();
    fake.data.emit(0x3c, 0x01);
    fake.data.emit(0x3c, 0x02);
    fake.data.emit(0x19, 0x10, 0x50);
    expect(unknown).toEqual([['Zwift Click : message inconnu, type 0x3c (3c 01)', 'info']]);
  });

  it('ne recopie chaque trame au journal qu’une fois, et pas les trames de repos', async () => {
    const fake = fakeClick();
    const { click, logs } = setup(fake);
    await click.connect();
    logs.length = 0;
    fake.data.emit(0x15);
    fake.data.emit(0x37, 0x08, 0x00, 0x10, 0x01);
    fake.data.emit(0x37, 0x08, 0x00, 0x10, 0x01);
    expect(logs).toEqual(['Zwift Click : trame 37 08 00 10 01']);
  });
});
