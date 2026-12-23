import { describe, expect, it } from 'vitest';
import { boardingLookY, cosmicVeil, rideSwell } from './ride-envelope';

describe('voile cosmique d’un trajet en cabine', () => {
  it('est levé au départ et à l’arrivée, plein au milieu', () => {
    expect(cosmicVeil(0)).toBe(0);
    expect(cosmicVeil(1)).toBe(0);
    expect(cosmicVeil(0.5)).toBe(1);
  });

  it('tombe puis se lève sans à-coup, de façon monotone', () => {
    let before = 0;
    for (let p = 0; p <= 0.5; p += 0.01) {
      const v = cosmicVeil(p);
      expect(v).toBeGreaterThanOrEqual(before);
      expect(v - before).toBeLessThan(0.12);
      before = v;
    }
    for (let p = 0.5; p <= 1; p += 0.01) {
      const v = cosmicVeil(p);
      expect(v).toBeLessThanOrEqual(before);
      before = v;
    }
  });

  it('reste dans [0, 1] hors du trajet', () => {
    expect(cosmicVeil(-0.2)).toBe(0);
    expect(cosmicVeil(1.3)).toBe(0);
    expect(cosmicVeil(Number.NaN)).toBe(0);
  });
});

describe('prise de recul de la caméra pendant le trajet', () => {
  it('est nulle aux deux bouts (la cabine passe par la trémie de la gare) et entière au milieu', () => {
    expect(rideSwell(0)).toBe(0);
    expect(rideSwell(0.04)).toBe(0);
    expect(rideSwell(0.96)).toBe(0);
    expect(rideSwell(1)).toBe(0);
    expect(rideSwell(0.5)).toBe(1);
  });

  it('est symétrique', () => {
    for (let p = 0; p <= 0.5; p += 0.05) expect(rideSwell(p)).toBeCloseTo(rideSwell(1 - p), 9);
  });
});

describe('visée à l’approche d’une cabine', () => {
  // Gare à 160 m de haut, visée dans la cabine à 161,5 m, fenêtre de 14 m.
  const look = (toStartM: number) => boardingLookY(160, 161.5, toStartM, 14);

  it('reste sur la gare tant que la cabine est à une visée de distance', () => {
    expect(look(14)).toBe(160);
    expect(look(40)).toBe(160);
  });

  it('rejoint sans à-coup la visée dans la cabine, quelle que soit la hauteur du trajet devant', () => {
    expect(look(7)).toBeCloseTo(160.75, 9);
    expect(look(0)).toBe(161.5);
  });
});
