import { describe, expect, it } from 'vitest';
import { undelta } from './alpe-dhuez-data';
import { MONTREAL_ROADS } from './montreal-data';
import { BUILDING_FIELDS, MONTREAL_BUILDINGS } from './montreal-buildings-data';

type Pt = [number, number];
/** Chaque route mesurée, en mètres dans le plan local de Montréal. */
const roads: Record<string, Pt[]> = Object.fromEntries(
  Object.entries(MONTREAL_ROADS).map(([id, r]) => {
    const xs = undelta(r.x);
    const zs = undelta(r.z);
    return [id, xs.map((x, i): Pt => [x, zs[i]!])];
  }),
);

/** Distance d'un point à une ligne, et abscisse du point le plus proche. */
function onLine(line: Pt[], p: Pt): { dist: number; s: number } {
  let best = { dist: Infinity, s: 0 };
  let s0 = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]!;
    const [bx, bz] = line[i]!;
    const len = Math.hypot(bx - ax, bz - az);
    if (len > 0) {
      const t = Math.min(1, Math.max(0, ((p[0] - ax) * (bx - ax) + (p[1] - az) * (bz - az)) / (len * len)));
      const dist = Math.hypot(p[0] - (ax + (bx - ax) * t), p[1] - (az + (bz - az) * t));
      if (dist < best.dist) best = { dist, s: s0 + len * t };
    }
    s0 += len;
  }
  return best;
}

const list = Array.from({ length: MONTREAL_BUILDINGS.length / BUILDING_FIELDS }, (_, i) => MONTREAL_BUILDINGS.slice(i * BUILDING_FIELDS, (i + 1) * BUILDING_FIELDS));

describe('immeubles relevés à Montréal', () => {
  it('forment une liste entière de BUILDING_FIELDS nombres, en quantité raisonnable pour le dessin', () => {
    expect(MONTREAL_BUILDINGS.length % BUILDING_FIELDS).toBe(0);
    expect(list.length).toBeGreaterThan(600);
    expect(list.length).toBeLessThan(2500);
  });

  it('ont une taille plausible : hauteur de 3 à 80 m, côtés de 3 à 150 m, mur et toit codés', () => {
    for (const [x, z, w, d, , h, wall, flat] of list) {
      expect(h, `${x}, ${z}`).toBeGreaterThanOrEqual(3);
      expect(h, `${x}, ${z}`).toBeLessThanOrEqual(80);
      for (const side of [w!, d!]) {
        expect(side).toBeGreaterThanOrEqual(3);
        expect(side).toBeLessThanOrEqual(150);
      }
      expect([-1, 0, 1, 2, 3]).toContain(wall);
      expect([0, 1]).toContain(flat);
    }
  });

  it('ne mordent sur aucune route mesurée : le centre à plus de 7 m de toutes', () => {
    for (const [x, z] of list) for (const [id, line] of Object.entries(roads)) expect(onLine(line, [x!, z!]).dist, `${id} ${x}, ${z}`).toBeGreaterThan(7);
  });

  it('n’en gardent aucun que seule la côte Camillien-Houde borde : elle n’est pas balayée', () => {
    const others = Object.entries(roads).filter(([id]) => id !== 'camillien');
    for (const [x, z] of list) {
      const other = Math.min(...others.map(([, line]) => onLine(line, [x!, z!]).dist));
      if (onLine(roads.camillien!, [x!, z!]).dist < other) expect(other, `${x}, ${z}`).toBeLessThan(150);
    }
  });

  it('laissent la forêt de la côte Camillien-Houde sans immeubles (du pied au sommet, sauf contre une autre route)', () => {
    const others = Object.entries(roads).filter(([id]) => id !== 'camillien');
    for (const [x, z] of list) {
      const c = onLine(roads.camillien!, [x!, z!]);
      if (c.dist >= 60) continue;
      expect(Math.min(...others.map(([, line]) => onLine(line, [x!, z!]).dist)), `${x}, ${z}`).toBeLessThan(60);
    }
  });
});
