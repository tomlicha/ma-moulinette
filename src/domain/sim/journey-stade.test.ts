import { describe, expect, it } from 'vitest';
import { WORLDS } from '../course/courses/worlds';
import { Journey } from './journey';

describe('le trajet sur la piste d’athlétisme', () => {
  it('tourne en rond sur 400 m, sans carrefour annoncé ni sortie de piste', () => {
    const j = new Journey(WORLDS);
    j.setCourse('stade');
    for (let d = 0; d <= 1300; d += 10) {
      j.update(d);
      expect(j.pendingJunction(d)).toBeUndefined();
      expect(j.onTrack(d)).toBe(false);
    }
    expect(j.riddenRoads(1200)).toEqual(['>stade-1', '>stade-2', '>stade-1', '>stade-2', '>stade-1', '>stade-2']);
    expect(j.pointAt(1200).x).toBeCloseTo(j.pointAt(0).x, 1);
    expect(j.pointAt(1200).z).toBeCloseTo(j.pointAt(0).z, 1);
  });
});
