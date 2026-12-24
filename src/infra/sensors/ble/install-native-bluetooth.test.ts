import { afterEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ value: true }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native.value } }));

import { installNativeBluetooth } from './install-native-bluetooth';

afterEach(() => {
  vi.unstubAllGlobals();
  delete (globalThis as Record<string, unknown>).BluetoothUUID;
});

type Installed = { requestDevice(o?: unknown): Promise<unknown>; getDevices(): Promise<unknown> };
const installed = () => (navigator as unknown as { bluetooth: Installed }).bluetooth;

/** Le module du pont, tel qu'il est chargé à la demande. */
function fakeModule() {
  const bridge = { requestDevice: vi.fn(async () => 'choisi'), getDevices: vi.fn(async () => ['connu']) };
  const createAppBluetooth = vi.fn(() => bridge);
  const load = vi.fn(async () => ({ createAppBluetooth }) as never);
  return { bridge, createAppBluetooth, load };
}

describe('installNativeBluetooth', () => {
  it('dans la coquille native : fournit navigator.bluetooth et BluetoothUUID sans attendre le chargement du pont', () => {
    native.value = true;
    vi.stubGlobal('navigator', {});
    expect(installNativeBluetooth(undefined, fakeModule().load)).toBe(true);
    expect(typeof installed().requestDevice).toBe('function');
    expect(typeof installed().getDevices).toBe('function');
    const uuid = (globalThis as unknown as { BluetoothUUID: { getService(u: number): string } }).BluetoothUUID;
    expect(uuid.getService(0x1826)).toBe('00001826-0000-1000-8000-00805f9b34fb');
  });

  it('charge le pont dès l’installation, puis lui passe les demandes', async () => {
    native.value = true;
    vi.stubGlobal('navigator', {});
    const { bridge, createAppBluetooth, load } = fakeModule();
    const chooser = vi.fn();
    installNativeBluetooth(chooser, load);
    expect(load).toHaveBeenCalledTimes(1);

    const options = { acceptAllDevices: true };
    await expect(installed().requestDevice(options)).resolves.toBe('choisi');
    await expect(installed().getDevices()).resolves.toEqual(['connu']);
    expect(bridge.requestDevice).toHaveBeenCalledWith(options);
    expect(createAppBluetooth).toHaveBeenCalledExactlyOnceWith(chooser);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('si le chargement échoue (réseau coupé) : la demande suivante le retente', async () => {
    native.value = true;
    vi.stubGlobal('navigator', {});
    const { load } = fakeModule();
    load.mockRejectedValueOnce(new Error('hors ligne'));
    installNativeBluetooth(undefined, load);
    await expect(installed().getDevices()).rejects.toThrow('hors ligne');
    await expect(installed().getDevices()).resolves.toEqual(['connu']);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('dans un navigateur : ne touche à rien et ne charge pas le pont', () => {
    native.value = false;
    vi.stubGlobal('navigator', {});
    const { load } = fakeModule();
    expect(installNativeBluetooth(undefined, load)).toBe(false);
    expect('bluetooth' in navigator).toBe(false);
    expect(load).not.toHaveBeenCalled();
  });

  it('si Web Bluetooth existe déjà : le garde', () => {
    native.value = true;
    const real = {};
    vi.stubGlobal('navigator', { bluetooth: real });
    const { load } = fakeModule();
    expect(installNativeBluetooth(undefined, load)).toBe(false);
    expect(navigator.bluetooth).toBe(real);
    expect(load).not.toHaveBeenCalled();
  });
});
