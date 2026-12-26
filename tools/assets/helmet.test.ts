import { describe, expect, it } from 'vitest';
import { FIGURE } from './figure.ts';
import { hairCover, hairPoints } from './head.ts';
import { AERO, CLIMB, helmetShell } from './helmet.ts';

// Les cheveux des modèles sont tassés pour l'aéro : toute autre coque portée par-dessus doit les couvrir de même.
describe('les autres coques de casque', () => {
  const aero = helmetShell(AERO);
  const climb = helmetShell(CLIMB);

  for (const [name, face] of Object.entries(FIGURE)) {
    it(`le grimpeur couvre les cheveux tassés sous l’aéro (${name}), même au fond de ses fenêtres`, () => {
      const under = hairPoints(face.face, hairCover).filter((p) => aero.cover(...p) < 0);
      expect(under.length).toBeGreaterThan(500);
      expect(under.filter((p) => climb.solid(...p) >= 0)).toEqual([]);
    });
  }

  it('ses fenêtres s’ouvrent là où l’aéro est plein', () => {
    let open = 0;
    for (let x = -0.08; x <= 0.08; x += 0.004) for (let z = -0.1; z <= 0.1; z += 0.004) if (climb.vents(x, 0.13, z) < 0 && climb.region(x, 0.13, z) !== 0) open++;
    expect(open).toBeGreaterThan(200);
  });
});
