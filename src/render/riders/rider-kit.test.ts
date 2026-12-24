import { describe, expect, it } from 'vitest';
import { PIECES } from '../../domain/progress/wardrobe/pieces';
import { paintsOf } from '../../domain/progress/wardrobe/wardrobe';
import { kitFor } from './jersey';
import { kitOfRider } from './rider-kit';

const rider = { slot: 2, name: 'Léa', sport: 'bike' as const, outfit: {} };
const base = kitFor(2);

describe('kitOfRider', () => {
  it('sans pièce : maillot et cadre de sa place, à son nom', () => {
    expect(kitOfRider(rider, true)).toEqual({ ...base, wearer: 'Léa' });
  });

  it('à pied : le maillot seul', () => {
    expect(kitOfRider({ ...rider, sport: 'run' }, true)).toEqual({ jersey: base.jersey, wearer: 'Léa' });
  });

  it('une pièce choisie remplace la couleur de la place, le reste la garde', () => {
    const kit = kitOfRider({ ...rider, outfit: { jersey: 'jersey-corail' } }, true);
    expect(kit.jersey).toEqual(paintsOf({ jersey: 'jersey-corail' }).jersey);
    expect(kit.frame).toEqual(base.frame);
  });

  it('une pièce inconnue laisse la couleur de la place', () => {
    expect(kitOfRider({ ...rider, outfit: { jersey: 'jersey-de-demain' } }, true).jersey).toEqual(base.jersey);
  });

  it('écussons et combinaisons seulement de près', () => {
    const piece = PIECES.find((p) => p.logo)!;
    const outfit = { [piece.slot]: piece.id };
    expect(kitOfRider({ ...rider, outfit }, true).logo).toBeDefined();
    expect(kitOfRider({ ...rider, outfit }, false)).not.toHaveProperty('logo');
  });
});
