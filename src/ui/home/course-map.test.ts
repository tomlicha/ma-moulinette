import { describe, expect, it } from 'vitest';
import { planHeight, planText } from './course-map';

describe('planHeight', () => {
  it('prend toute la hauteur disponible quand la largeur le permet : la carte tient sur un écran, sans défiler', () => {
    expect(planHeight({ height: 740, width: 900 }, { width: 800, height: 1500 })).toBe(740);
    expect(planHeight({ height: 350, width: 500 }, { width: 800, height: 1500 })).toBe(350);
  });

  it('se réduit quand le monde est plus large que la place laissée par la colonne de droite', () => {
    expect(planHeight({ height: 740, width: 600 }, { width: 1500, height: 1500 })).toBe(600);
  });
});

describe('planText', () => {
  it('13 px et rien sous 12,5 px sur une carte haute (ordinateur, tablette)', () => {
    expect(planText(740)).toEqual({ namePx: 13, minPx: 12.5 });
  });

  it('jusqu’à 10 px sur la carte basse d’un téléphone couché, pour que les noms ne se chevauchent pas', () => {
    expect(planText(370)).toEqual({ namePx: 10, minPx: 10 });
  });
});
