import { afterEach, describe, expect, it, vi } from 'vitest';
import { adoptBluetooth, hasExtensionBluetooth, watchForBluetooth } from './safari-extension';

const beacio = { __beacio: true, requestDevice: async () => {} };

afterEach(() => void vi.useRealTimers());

describe('Bluetooth ajouté à Safari par une extension', () => {
  it('garde le Bluetooth standard tel quel', () => {
    const own = {};
    const nav = { bluetooth: own, beacio };
    expect(adoptBluetooth(nav)).toBe(true);
    expect(nav.bluetooth).toBe(own);
  });

  it('range celui de beacio sous navigator.bluetooth', () => {
    const nav: { bluetooth?: unknown; beacio: object } = { beacio };
    expect(adoptBluetooth(nav)).toBe(true);
    expect(nav.bluetooth).toBe(beacio);
    expect(hasExtensionBluetooth(nav)).toBe(true);
  });

  it('sans extension, ou avec un objet sans sa marque : pas de Bluetooth', () => {
    expect(adoptBluetooth({})).toBe(false);
    expect(adoptBluetooth({ beacio: {} })).toBe(false);
  });

  it('guette une extension arrivée après le chargement, et ne le dit qu’une fois', () => {
    vi.useFakeTimers();
    const nav: { beacio?: object } = {};
    const ready = vi.fn();
    watchForBluetooth(nav, ready);
    vi.advanceTimersByTime(1000);
    expect(ready).not.toHaveBeenCalled();
    nav.beacio = beacio;
    vi.advanceTimersByTime(3000);
    expect(ready).toHaveBeenCalledTimes(1);
  });
});
