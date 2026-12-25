import { describe, expect, it } from 'vitest';
import type { PartName } from './city-layout';
import { DETAIL_PARTS, partGeometry } from './city-parts';

const ALL: PartName[] = ['wall', 'trim', 'windows', 'gable', 'door', 'stair', 'balcony', 'lawn', 'fence', 'hedge'];
const tris = (p: PartName) => partGeometry(p).getAttribute('position').count / 3;
const box = (p: PartName) => {
  const g = partGeometry(p);
  g.computeBoundingBox();
  return g.boundingBox!;
};

describe('les pièces des façades', () => {
  it('ont position, normale et couleur', () => {
    for (const p of ALL) for (const n of ['position', 'normal', 'color']) expect(partGeometry(p).getAttribute(n), `${p} ${n}`).toBeDefined();
  });

  it('restent légères', () => {
    expect(tris('windows')).toBeLessThanOrEqual(12);
    expect(tris('door')).toBeLessThanOrEqual(40);
    expect(tris('stair')).toBeLessThanOrEqual(300);
    expect(tris('balcony')).toBeLessThanOrEqual(100);
  });

  it('dépassent peu du mur', () => {
    expect(box('windows').max.z).toBeLessThanOrEqual(0.15);
    expect(box('door').max.z).toBeLessThanOrEqual(0.15);
    expect(box('stair').max.z).toBeLessThanOrEqual(1.2);
    expect(box('stair').min.z).toBeGreaterThanOrEqual(0);
    expect(box('balcony').max.z).toBeLessThanOrEqual(0.9);
  });

  it('posent l’escalier au sol', () => {
    expect(box('stair').min.y).toBeCloseTo(0);
  });

  it('gardent l’escalier dans un logement de 6 m, porte à un quart', () => {
    const { min, max } = box('stair');
    expect(max.x - min.x).toBeLessThanOrEqual(3.61);
    expect(max.x).toBeLessThanOrEqual(3.01);
    expect(min.x).toBeGreaterThanOrEqual(-0.75);
  });

  it('ne dessinent de près que portes, escaliers, balcons et jardins', () => {
    expect([...DETAIL_PARTS].sort()).toEqual(['balcony', 'door', 'fence', 'hedge', 'lawn', 'lights', 'snowman', 'stair']);
  });
});

describe('les couches d’une fenêtre et d’une porte', () => {
  const depths = (p: PartName) => {
    const at = partGeometry(p).getAttribute('position');
    return [...new Set(Array.from({ length: at.count }, (_, i) => Math.round(at.getZ(i) * 1000) / 1000))].sort((a, b) => a - b);
  };

  // Au loin, la profondeur ne départage plus deux faces à 1,5 cm : le verre et son cadre clignoteraient.
  it('écartent d’au moins 3 cm le cadre, le verre et le meneau', () => {
    const z = depths('windows');
    expect(z).toHaveLength(3);
    for (let i = 1; i < z.length; i++) expect(z[i]! - z[i - 1]!).toBeGreaterThanOrEqual(0.029);
  });

  it('écartent d’au moins 3 cm la vitre d’une porte de son panneau', () => {
    const z = depths('door');
    expect(z[z.length - 1]! - z[z.length - 2]!).toBeGreaterThanOrEqual(0.029);
  });
});

describe('les jardins', () => {
  it('ne se dessinent que de près, et leur clôture laisse passer devant la porte', () => {
    for (const part of ['lawn', 'fence', 'hedge'] as const) expect(DETAIL_PARTS.has(part), part).toBe(true);
    for (const part of ['fence', 'hedge'] as const) {
      const at = partGeometry(part).getAttribute('position');
      for (let i = 0; i < at.count; i++) expect(at.getX(i) <= -0.34 + 1e-6 || at.getX(i) >= -0.16 - 1e-6, `${part} x=${at.getX(i)}`).toBe(true);
      expect(at.count / 3).toBeLessThan(300);
    }
  });
});

describe('les devantures et les murales', () => {
  const SHOPS: PartName[] = ['shopDepanneur', 'shopCafe', 'shopResto'];
  const PAINTED: PartName[] = ['mural0', 'mural1', 'mural2', 'mural3'];

  it('restent légères et colorées', () => {
    for (const p of [...SHOPS, ...PAINTED]) {
      expect(tris(p), p).toBeLessThanOrEqual(500);
      expect(partGeometry(p).getAttribute('color'), p).toBeDefined();
    }
  });

  it('une devanture tient sous l’étage, large de 4,6 m, et dépasse peu du mur', () => {
    for (const p of SHOPS) {
      expect(box(p).max.y, p).toBeLessThanOrEqual(2.95);
      expect(box(p).max.x - box(p).min.x, p).toBeLessThanOrEqual(4.6);
      expect(box(p).min.z, p).toBeGreaterThanOrEqual(0);
      expect(box(p).max.z, p).toBeLessThanOrEqual(0.9);
      // Rien dans le passage en dessous de la tête : l'auvent est haut.
      expect(box(p).min.y, p).toBeLessThanOrEqual(0);
    }
  });

  it('une murale remplit un carré de côté 1, à plat sur le mur', () => {
    for (const p of PAINTED) {
      const b = box(p);
      expect([b.min.x, b.max.x, b.min.y, b.max.y].map((v) => Math.round(v * 100) / 100 + 0), p).toEqual([-0.5, 0.5, 0, 1]);
      expect(b.min.z, p).toBeGreaterThanOrEqual(0);
      expect(b.max.z, p).toBeLessThanOrEqual(0.1);
    }
  });

  it('les quatre murales diffèrent', () => {
    const colors = PAINTED.map((p) => Array.from(partGeometry(p).getAttribute('color').array.slice(0, 3)).join());
    expect(new Set(colors).size).toBe(4);
  });
});

describe('les pièces de l’hiver', () => {
  it('une guirlande : des ampoules de plusieurs couleurs, sur 2,4 m, juste devant son accroche', () => {
    const { min, max } = box('lights');
    expect(max.x - min.x).toBeCloseTo(2.4, 0);
    expect(max.y).toBeLessThanOrEqual(0.08);
    expect(min.y).toBeGreaterThanOrEqual(-0.35);
    expect(max.z - min.z).toBeLessThanOrEqual(0.15);
    const color = partGeometry('lights').getAttribute('color');
    const seen = new Set(Array.from({ length: color.count }, (_, i) => `${color.getX(i).toFixed(2)},${color.getY(i).toFixed(2)},${color.getZ(i).toFixed(2)}`));
    expect(seen.size).toBeGreaterThanOrEqual(4);
    expect(tris('lights')).toBeLessThanOrEqual(120);
  });

  it('un bonhomme de neige à hauteur d’homme, dans un mètre de jardin', () => {
    const { min, max } = box('snowman');
    expect(min.y).toBeCloseTo(0, 1);
    expect(max.y).toBeGreaterThan(1.3);
    expect(max.y).toBeLessThanOrEqual(1.9);
    expect(Math.max(max.x - min.x, max.z - min.z)).toBeLessThanOrEqual(1.2);
    expect(tris('snowman')).toBeLessThanOrEqual(300);
  });
});
