import { describe, expect, it } from 'vitest';
import { athleticsBands, PITCH_MAX_W, insideAthletics } from './athletics-infield';

describe('la piste d’athlétisme dans le vélodrome', () => {
  it('a sa bande rouge, ses 5 traits de couloir et sa ligne d’arrivée', () => {
    const bands = athleticsBands();
    expect(bands.surface.length).toBeGreaterThan(0);
    expect(bands.lines).toHaveLength(5);
  });

  it('laisse la pelouse de rugby à l’intérieur de la corde', () => {
    expect(insideAthletics(0, PITCH_MAX_W / 2)).toBe(true);
    expect(insideAthletics(55, PITCH_MAX_W / 2)).toBe(true);
    expect(insideAthletics(0, 37)).toBe(false);
    expect(insideAthletics(79, 0)).toBe(false);
  });
});
