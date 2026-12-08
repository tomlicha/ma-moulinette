import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { START_RUN_S, type StartSigns } from '../domain/run/start-detector';
import { FirstStride, STRIDE_POLL_MS } from './first-stride';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup(signs: StartSigns) {
  return new FirstStride({
    reading: () => signs,
    setInterval: (cb, ms) => setInterval(cb, ms),
    clearInterval: (id) => clearInterval(id as ReturnType<typeof setInterval>),
  });
}

describe('FirstStride', () => {
  it('FirstStride attend une vraie course', () => {
    const cb = vi.fn();
    setup({ speedMs: 3, cadenceSpm: 160 }).watch(cb);
    vi.advanceTimersByTime(START_RUN_S * 1000 - STRIDE_POLL_MS);
    expect(cb).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2 * STRIDE_POLL_MS);
    expect(cb).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10_000);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('la marche jusqu’au tapis n’est pas un départ', () => {
    const cb = vi.fn();
    setup({ speedMs: 1, cadenceSpm: 100 }).watch(cb);
    vi.advanceTimersByTime(10_000);
    expect(cb).not.toHaveBeenCalled();
  });

  it('le désabonnement arrête la sonde', () => {
    const cb = vi.fn();
    const off = setup({ speedMs: 3, cadenceSpm: 160 }).watch(cb);
    off();
    vi.advanceTimersByTime(10_000);
    expect(cb).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
