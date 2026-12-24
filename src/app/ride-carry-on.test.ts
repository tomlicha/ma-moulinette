import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RideCarryOn } from './ride-carry-on';

describe('RideCarryOn', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const setup = () => {
    const state = { pedaling: true };
    const carry = new RideCarryOn({ pedaling: () => state.pedaling });
    const counts: (number | undefined)[] = [];
    const carried = vi.fn();
    carry.on('countdown', (s) => counts.push(s));
    carry.on('carried', carried);
    const wait = (s: number) => vi.advanceTimersByTime(s * 1000);
    return { carry, state, counts, carried, wait };
  };

  it('annonce la reprise après 5 s pédalées d’affilée, une seule fois', () => {
    const { carry, counts, carried, wait } = setup();
    carry.watch();
    expect(counts).toEqual([5]);
    wait(4);
    expect(carried).not.toHaveBeenCalled();
    wait(1);
    expect(carried).toHaveBeenCalledTimes(1);
    expect(counts).toEqual([5, 4, 3, 2, 1, undefined]);
    wait(10);
    expect(carried).toHaveBeenCalledTimes(1);
  });

  it('un arrêt efface le décompte, qui repart de 5', () => {
    const { carry, state, counts, carried, wait } = setup();
    carry.watch();
    wait(2);
    state.pedaling = false;
    wait(3);
    expect(counts).toEqual([5, 4, 3, undefined]);
    state.pedaling = true;
    wait(1);
    expect(counts.at(-1)).toBe(5);
    expect(carried).not.toHaveBeenCalled();
  });

  it('retenu (on touche l’écran) : rien ne se ferme avant le prochain arrêt', () => {
    const { carry, state, counts, carried, wait } = setup();
    carry.watch();
    carry.hold();
    expect(counts.at(-1)).toBeUndefined();
    wait(30);
    expect(carried).not.toHaveBeenCalled();
    state.pedaling = false;
    wait(1);
    state.pedaling = true;
    wait(6);
    expect(carried).toHaveBeenCalledTimes(1);
  });

  it('arrêté : plus rien', () => {
    const { carry, counts, carried, wait } = setup();
    carry.watch();
    carry.stop();
    wait(10);
    expect(carried).not.toHaveBeenCalled();
    expect(counts).toEqual([5, undefined]);
  });

  it('regarder à nouveau repart de 5', () => {
    const { carry, counts, wait } = setup();
    carry.watch();
    wait(3);
    carry.watch();
    expect(counts.at(-1)).toBe(5);
  });
});
