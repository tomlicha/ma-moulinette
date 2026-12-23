import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PartyQueue } from './party-queue';

function setup() {
  const log: string[] = [];
  const state = { busy: false };
  const queue = new PartyQueue<number>({ show: (n) => log.push(`show ${n}`), hide: () => log.push('hide'), busy: () => state.busy, delayMs: 600, ms: 6000 });
  return { queue, log, state };
}

describe('les fêtes à la file', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('passe une fête après le remplissage de la barre, puis l’efface', () => {
    const { queue, log } = setup();
    queue.push([2]);
    vi.advanceTimersByTime(599);
    expect(log).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(log).toEqual(['show 2']);
    vi.advanceTimersByTime(6000);
    expect(log).toEqual(['show 2', 'hide']);
  });

  it('deux niveaux passent l’un après l’autre', () => {
    const { queue, log } = setup();
    queue.push([2, 3]);
    vi.advanceTimersByTime(20_000);
    expect(log).toEqual(['show 2', 'hide', 'show 3', 'hide']);
  });

  it('attend qu’un carrefour soit passé', () => {
    const { queue, log, state } = setup();
    state.busy = true;
    queue.push([2]);
    vi.advanceTimersByTime(10_000);
    expect(log).toEqual([]);
    state.busy = false;
    vi.advanceTimersByTime(500);
    expect(log).toEqual(['show 2']);
  });

  it('un carrefour arrivé pendant la fête : elle se retire, et revient entière ensuite', () => {
    const { queue, log, state } = setup();
    queue.push([2]);
    vi.advanceTimersByTime(2600);
    state.busy = true;
    vi.advanceTimersByTime(500);
    expect(log).toEqual(['show 2', 'hide']);
    vi.advanceTimersByTime(10_000);
    expect(log).toHaveLength(2);
    state.busy = false;
    vi.advanceTimersByTime(500);
    expect(log).toEqual(['show 2', 'hide', 'show 2']);
    vi.advanceTimersByTime(5999);
    expect(log).toHaveLength(3);
    vi.advanceTimersByTime(1);
    expect(log.at(-1)).toBe('hide');
  });

  it('la sortie arrêtée : tout disparaît, et la suivante refait une file neuve', () => {
    const { queue, log } = setup();
    queue.push([2, 3]);
    vi.advanceTimersByTime(1000);
    queue.clear();
    vi.advanceTimersByTime(20_000);
    expect(log).toEqual(['show 2', 'hide']);
    queue.push([4]);
    vi.advanceTimersByTime(600);
    expect(log.at(-1)).toBe('show 4');
  });
});
