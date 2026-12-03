import { describe, expect, it } from 'vitest';
import { Ride } from './ride';
import type { Course } from '../course/course';

const climb: Course = { gradeAt: () => 8, altitudeAt: () => 0 } as unknown as Course;

describe('Ride à plat (palier en roue libre)', () => {
  const ride = (flat: boolean) => {
    const r = new Ride(climb);
    r.setFlat(flat);
    let s = r.snapshot();
    for (let i = 0; i < 600; i++) s = r.advance(0.1, 200); // 60 s à 200 W
    return s;
  };

  it('publie une pente nulle et roule plus vite que dans la côte', () => {
    const up = ride(false);
    const flat = ride(true);
    expect(up.gradePct).toBe(8);
    expect(flat.gradePct).toBe(0);
    expect(flat.speedKmh).toBeGreaterThan(up.speedKmh * 2);
  });

  it('retrouve la pente du parcours quand on quitte le mode à plat', () => {
    const r = new Ride(climb);
    r.setFlat(true);
    r.advance(1, 200);
    expect(r.snapshot().gradePct).toBe(0);
    r.setFlat(false);
    expect(r.snapshot().gradePct).toBe(8);
  });
});
