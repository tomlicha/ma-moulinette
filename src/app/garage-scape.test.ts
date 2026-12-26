import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GarageHeard } from '../domain/sound/garage-mix';
import { placeMix } from '../domain/sound/places';
import type { SoundFrame } from '../domain/sound/sound-frame';
import { FADE_MS, GarageScape, REST_MS } from './garage-scape';

const still: GarageHeard = { lift: 1, footfall: 0, x: 0, unhooking: false, leaving: 0 };
const step = { ...still, footfall: 1 };
const forest = () => placeMix({ trees: 1, city: 0, water: 0, waterPan: 0, winter: 0, night: false }, 'asphalt');

describe('GarageScape', () => {
  let calls: string[];
  let last: SoundFrame | undefined;
  let audible: boolean;
  let scape: GarageScape;

  beforeEach(() => {
    vi.useFakeTimers();
    [calls, last, audible] = [[], undefined, true];
    scape = new GarageScape(
      {
        play: (f) => {
          calls.push('play');
          last = f;
        },
        hush: () => void calls.push('hush'),
      },
      { audible: () => audible, setTimer: (cb, ms) => setTimeout(cb, ms), clearTimer: (id) => clearTimeout(id as ReturnType<typeof setTimeout>) },
    );
  });
  afterEach(() => vi.useRealTimers());

  it('se tait tant que rien ne bouge ; un pas fait entrer le dehors', () => {
    scape.frame(still, forest);
    expect(calls).toEqual([]);
    scape.frame(step, forest);
    expect(last!.garage!.hits).toHaveLength(1);
    expect(last!.places.birds.level).toBeGreaterThan(0);
    expect(last!.places.birds.level).toBeLessThan(1);
    expect(last!.ride.pedal).toBe(0);
  });

  it('porte baissée, ou décor peint : pas de dehors', () => {
    const asked = vi.fn(forest);
    scape.frame({ ...step, lift: 0 }, asked);
    expect(asked).not.toHaveBeenCalled();
    expect(last!.places.birds.level).toBe(0);
    scape.frame(step, () => undefined);
    expect(last!.places.birds.level).toBe(0);
  });

  it('au calme, le dehors s’efface puis le son se rend ; un coup d’œil ne le rappelle pas', () => {
    scape.frame(step, forest);
    vi.advanceTimersByTime(REST_MS);
    expect(last!.places.birds.level).toBe(0);
    scape.frame(still, forest);
    expect(last!.places.birds.level).toBe(0);
    expect(calls.at(-1)).toBe('play');
    vi.advanceTimersByTime(FADE_MS);
    expect(calls.at(-1)).toBe('hush');
    expect(scape.playing).toBeUndefined();
  });

  it('un pas pendant l’effacement ramène le dehors', () => {
    scape.frame(step, forest);
    vi.advanceTimersByTime(REST_MS + 100);
    scape.frame(step, forest);
    vi.advanceTimersByTime(FADE_MS);
    expect(calls).not.toContain('hush');
    expect(last!.places.birds.level).toBeGreaterThan(0);
  });

  it('quand la sortie prend le relais, il ne la fait plus taire', () => {
    scape.frame({ ...still, leaving: 1 }, forest);
    expect(scape.out).toBe(true);
    expect(last!.places.birds.level).toBe(1);
    scape.handOver();
    vi.advanceTimersByTime(REST_MS + FADE_MS);
    expect(calls).toEqual(['play']);
  });

  it('inaudible (coupé, ou aucun geste encore) : rien ne se joue, et ce qui jouait se tait', () => {
    scape.frame(step, forest);
    audible = false;
    scape.frame(step, forest);
    scape.frame(step, forest);
    expect(calls).toEqual(['play', 'hush']);
  });
});
