import { describe, expect, it } from 'vitest';
import type { Look, LookSport } from '../../domain/progress/wardrobe/saved';
import { kitFor } from './jersey';
import { bikeOfRider, kitOfRider } from './rider-kit';

const rider = (outfit: Look['outfit'] = {}, sport: LookSport = 'bike') => ({ slot: 3, name: 'Léa', sport, outfit });

describe('kitOfRider : la tenue d’un autre coureur', () => {
  it('sans pièce : maillot et cadre de la couleur de la salle', () => {
    expect(kitOfRider(rider(), true)).toEqual({ ...kitFor(3), wearer: 'Léa' });
  });

  it('à pied : le maillot de la salle seul, pas de cadre', () => {
    const kit = kitOfRider(rider({}, 'run'), true);
    expect(kit.jersey).toEqual(kitFor(3).jersey);
    expect(kit.frame).toBeUndefined();
  });

  it('un maillot choisi remplace la couleur de la salle, le cadre la garde', () => {
    const kit = kitOfRider(rider({ jersey: 'jersey-corail' }), true);
    expect(kit.jersey?.color).toBe(0xff6b5a);
    expect(kit.frame).toEqual(kitFor(3).frame);
  });

  it('prints vrai : l’écusson de la tenue ; prints faux : pas de logo, les couleurs restent', () => {
    const outfit = { jersey: 'tenue-vert-blanc' };
    expect(kitOfRider(rider(outfit), true).logo).toBe('crest');
    const far = kitOfRider(rider(outfit), false);
    expect(far).not.toHaveProperty('logo');
    expect(far.jersey?.color).toBe(0x0a8a3c);
  });

  it('wearer vaut le nom du coureur', () => {
    expect(kitOfRider(rider(), false).wearer).toBe('Léa');
    expect(kitOfRider({ ...rider(), name: '' }, true).wearer).toBe('');
  });

  it('une pièce inconnue laisse la couleur de la salle', () => {
    expect(kitOfRider(rider({ jersey: 'maillot-de-demain', cape: 'cape-rouge' }), true)).toEqual({ ...kitFor(3), wearer: 'Léa' });
  });
});

describe('bikeOfRider : le vélo qu’il monte', () => {
  it('le triathlon s’il est dans sa tenue de vélo, sinon celui de route ; à pied, pas de vélo à charger', () => {
    expect(bikeOfRider(rider({ bike: 'velo-triathlon' }))).toBe('tri');
    expect(bikeOfRider(rider())).toBe('road');
    expect(bikeOfRider(rider({ bike: 'velo-triathlon' }, 'run'))).toBe('road');
  });
});
