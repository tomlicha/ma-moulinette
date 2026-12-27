import { describe, expect, it } from 'vitest';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { FIGURE } from './figure.ts';
import { hairCover, hairPoints } from './head.ts';
import { AERO, CHRONO, CLIMB, helmetShell } from './helmet.ts';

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

  const chrono = helmetShell(CHRONO);
  for (const [name, face] of Object.entries(FIGURE)) {
    it(`le chrono couvre les cheveux tassés sous l’aéro (${name})`, () => {
      const under = hairPoints(face.face, hairCover).filter((p) => aero.cover(...p) < 0);
      expect(under.filter((p) => chrono.cover(...p) >= 0)).toEqual([]);
    });
  }

  it('le chrono a sa visière devant les yeux, et rien de tel derrière la tête', () => {
    const front = Array.from({ length: 200 }, (_, i) => 0.2 - i * 0.001).filter((z) => z > 0).some((z) => chrono.region(0, -0.02, z) === REGION.visor);
    expect(front).toBe(true);
    expect(chrono.region(0, -0.02, -0.15)).not.toBe(REGION.visor);
  });

  // Autour d'un axe transversal au milieu de la coque : 0° vers le haut, positif vers l'avant.
  const holed = (turn: number, x: number) => {
    const a = (turn * Math.PI) / 180;
    let r = 0.2; // on descend jusqu'à la face extérieure
    while (r > 0.05 && climb.cover(x, 0.042 + r * Math.cos(a), -0.018 + r * Math.sin(a)) > 0) r -= 0.001;
    return climb.vents(x, 0.042 + (r - 0.002) * Math.cos(a), -0.018 + (r - 0.002) * Math.sin(a)) < 0;
  };
  const across = Array.from({ length: 71 }, (_, i) => -0.07 + 0.002 * i);

  it('ses fentes courent du front à la nuque : aucune bande pleine entre elles et les bouts', () => {
    const openings = (turn: number) => across.filter((x, i) => holed(turn, x) && !(i > 0 && holed(turn, across[i - 1]!))).length;
    const bare = [-100, -60, -40, -20, 0, 20, 60, 70].filter((turn) => openings(turn) < 3);
    expect(bare).toEqual([]);
  });

  it('une barre pleine ferme le haut de la nuque, entre les fentes du dessus et les sorties du bas', () => {
    expect(across.filter((x) => Math.abs(x) <= 0.035 && holed(-80, x))).toEqual([]);
  });

  it('ses fenêtres s’ouvrent là où l’aéro est plein', () => {
    let open = 0;
    for (let x = -0.08; x <= 0.08; x += 0.004) for (let z = -0.1; z <= 0.1; z += 0.004) if (climb.vents(x, 0.13, z) < 0 && climb.region(x, 0.13, z) !== 0) open++;
    expect(open).toBeGreaterThan(200);
  });
});
