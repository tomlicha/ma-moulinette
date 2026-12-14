import { describe, expect, it } from 'vitest';
import { SmoothDistance } from './smooth-distance';

const V = 7.6; // m/s, environ 27 km/h

/**
 * La simulation publie sa position exacte toutes les 100 ms environ (le minuteur gigue), l'écran dessine toutes les
 * `frameMs`. Rend la vitesse apparente de chaque image, en m/s, une fois le démarrage passé.
 */
function apparentSpeeds(frameMs: number): number[] {
  const s = new SmoothDistance();
  const speeds: number[] = [];
  let tick = 0;
  let last = 0;
  for (let i = 1; i * frameMs < 6000; i++) {
    const now = i * frameMs;
    while (tick <= now) {
      s.sync((V * tick) / 1000, tick);
      tick += 95 + ((tick * 7) % 17);
    }
    s.step(now, frameMs / 1000, V);
    if (now > 3000) speeds.push((s.distanceM - last) / (frameMs / 1000));
    last = s.distanceM;
  }
  return speeds;
}

describe('SmoothDistance', () => {
  it.each([1000 / 60, 1000 / 30, 1000 / 144])('avance à vitesse constante entre deux positions (image de %d ms)', (frameMs) => {
    for (const speed of apparentSpeeds(frameMs)) expect(Math.abs(speed - V) / V).toBeLessThan(0.02);
  });

  it('se recale en douceur sur la position reçue', () => {
    const s = new SmoothDistance();
    s.sync(5, 0);
    for (let i = 1; i <= 180; i++) s.step((i * 1000) / 60, 1 / 60, 0);
    expect(s.distanceM).toBeCloseTo(5, 2);
  });

  it('saute au nouvel endroit quand il est loin', () => {
    const s = new SmoothDistance();
    s.sync(500, 0);
    expect(s.distanceM).toBe(500);
  });

  it('ne file pas quand plus aucune position n’arrive', () => {
    const s = new SmoothDistance();
    s.sync(0, 0);
    for (let i = 1; i <= 600; i++) s.step((i * 1000) / 60, 1 / 60, V);
    expect(s.distanceM).toBeLessThan(V); // pas 10 s de route sans nouvelles
  });
});
