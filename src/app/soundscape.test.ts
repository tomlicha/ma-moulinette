import { beforeEach, describe, expect, it } from 'vitest';
import type { SoundFrame } from '../domain/sound/sound-frame';
import { SoundSettings } from './sound-settings';
import { Soundscape } from './soundscape';

const store = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
const riding = { speedMs: 9, cadenceRpm: 85, ground: 'asphalt' as const };
const passer = { slot: 4, aheadM: -2, leftM: 1.2, speedMs: 11, relativeMs: 2 };

describe('Soundscape', () => {
  let calls: string[];
  let last: SoundFrame | undefined;
  let inView: boolean;
  let scape: Soundscape;
  let settings: SoundSettings;

  beforeEach(() => {
    calls = [];
    last = undefined;
    inView = true;
    settings = new SoundSettings(store());
    scape = new Soundscape(
      {
        play: (f) => {
          calls.push('play');
          last = f;
        },
        hush: () => void calls.push('hush'),
        setVolume: (v) => void calls.push(`volume ${v}`),
      },
      settings,
      () => inView,
    );
    calls.length = 0;
  });

  it('joue le joueur et ceux qui l’entourent', () => {
    scape.traffic([passer]);
    scape.step(riding);
    expect(last!.ride.pedal).toBeGreaterThan(0);
    expect(last!.passers.filter(Boolean)).toHaveLength(1);
  });

  it('ajoute l’endroit que la vue montre, et l’oublie dans le silence', () => {
    scape.surroundings({ trees: 1, city: 0, water: 0, waterPan: 0, winter: 0, night: false });
    scape.step(riding);
    expect(last!.places.birds.level).toBe(1);
    scape.silence();
    scape.step(riding);
    expect(last!.places.birds.level).toBe(0);
  });

  it('à l’arrêt, on entend encore un coureur qui passe', () => {
    scape.traffic([passer]);
    scape.step({ ...riding, speedMs: 0, cadenceRpm: 0 });
    expect(last!.ride.pedal).toBe(0);
    expect(last!.passers[0]!.level).toBeGreaterThan(0);
  });

  it('se tait une seule fois quand on quitte l’écran, et reprend au retour', () => {
    scape.step(riding);
    inView = false;
    scape.step(riding);
    scape.step(riding);
    inView = true;
    scape.step(riding);
    expect(calls).toEqual(['play', 'hush', 'play']);
  });

  it('la pause oublie les coureurs d’avant', () => {
    scape.traffic([passer]);
    scape.step(riding);
    scape.silence();
    scape.step(riding);
    expect(last!.passers.filter(Boolean)).toHaveLength(0);
  });

  it('coupé, il ne joue rien ; rallumé, il reprend au pas suivant', () => {
    scape.step(riding);
    scape.setOn(false);
    scape.step(riding);
    expect(calls).toEqual(['play', 'hush']);
    scape.setOn(true);
    scape.step(riding);
    expect(calls).toEqual(['play', 'hush', 'play']);
    expect(settings.on).toBe(true);
  });

  it('le volume va au réglage et à la sortie audio', () => {
    scape.setVolume(0.2);
    expect(settings.volume).toBe(0.2);
    expect(calls).toEqual(['volume 0.2']);
  });
});
