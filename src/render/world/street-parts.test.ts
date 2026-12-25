import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import type { StreetPart } from './street-layout';
import { streetGeometry, STREET_SHADOWS } from './street-parts';

const PARKING: StreetPart[] = ['sedan', 'hatch', 'suv', 'bixi', 'cones', 'steam'];
const PARTS: StreetPart[] = [...PARKING, 'shelter', 'bench', 'hydrant', 'mailbox'];
const box = (part: StreetPart) => {
  const g = streetGeometry(part);
  g.computeBoundingBox();
  return g.boundingBox!;
};

const CROSSING: StreetPart[] = ['light', 'stop', 'barrier', 'woodfence', 'shed', 'bush', 'terrace', 'signs'];

describe('les formes des objets des carrefours et des ruelles', () => {
  it('ont le pied au sol, des couleurs par sommet et restent légères', () => {
    for (const part of CROSSING) {
      expect(box(part).min.y, part).toBeGreaterThanOrEqual(-0.05);
      const at = streetGeometry(part).getAttribute('position').count;
      expect(streetGeometry(part).getAttribute('color').count, part).toBe(at);
      expect(at / 3, part).toBeLessThan(400);
    }
  });

  it('tendent le feu au-dessus de la chaussée, assez haut pour passer dessous', () => {
    expect(box('light').max.x).toBeGreaterThan(2);
    const at = streetGeometry('light').getAttribute('position');
    for (let i = 0; i < at.count; i++) if (at.getX(i) > 0.6) expect(at.getY(i)).toBeGreaterThanOrEqual(3.5);
  });

  it('font une barrière basse, plus longue que large', () => {
    const { min, max } = box('barrier');
    expect(max.y).toBeLessThanOrEqual(1.2);
    expect(max.z - min.z).toBeGreaterThanOrEqual(2);
    expect(max.x - min.x).toBeLessThan(0.6);
  });
});

describe('les formes des objets de la rue', () => {
  it('ont le pied au sol et des couleurs par sommet', () => {
    for (const part of PARTS) {
      expect(box(part).min.y, part).toBeGreaterThanOrEqual(-0.05);
      expect(streetGeometry(part).getAttribute('color').count, part).toBe(streetGeometry(part).getAttribute('position').count);
    }
  });

  it('tiennent dans leur bande, de la chaussée au mur', () => {
    for (const part of PARTS) {
      const { min, max } = box(part);
      const half = PARKING.includes(part) ? 1.05 : part === 'shelter' ? 0.75 : 0.55;
      expect(Math.max(-min.x, max.x), part).toBeLessThanOrEqual(half);
    }
  });

  it('donnent des voitures plus longues que larges, plus courtes qu’une place', () => {
    for (const part of ['sedan', 'hatch', 'suv'] as const) {
      const { min, max } = box(part);
      expect(max.z - min.z).toBeGreaterThan(3.5);
      expect(max.z - min.z).toBeLessThanOrEqual(4.8);
    }
  });

  it('restent légères', () => {
    for (const part of PARTS) expect(streetGeometry(part).getAttribute('position').count / 3, part).toBeLessThan(part === 'bixi' ? 800 : 400);
  });

  it('laissent les ombres aux voitures et à la déneigeuse', () => {
    expect([...STREET_SHADOWS].sort()).toEqual(['hatch', 'plow', 'sedan', 'suv']);
  });
});

describe('les signatures de la rue', () => {
  it('une terrasse : un plancher, des tables sous un parasol, qui tient entre le trottoir et la façade', () => {
    const { min, max } = box('terrace');
    expect(Math.max(-min.x, max.x)).toBeLessThanOrEqual(0.81);
    expect(max.z - min.z).toBeLessThanOrEqual(3.6);
    expect(max.y).toBeGreaterThan(2);
  });

  it('des panneaux empilés sur un poteau, à lire de l’avant comme de l’arrière', () => {
    const { min, max } = box('signs');
    expect(max.y).toBeGreaterThan(2.6);
    expect(max.x - min.x).toBeLessThanOrEqual(0.5);
    expect(max.z - min.z).toBeLessThanOrEqual(0.2);
    const n = streetGeometry('signs').getAttribute('normal');
    const faces = new Set(Array.from({ length: n.count }, (_, i) => Math.round(n.getZ(i))));
    expect(faces.has(1) && faces.has(-1)).toBe(true);
  });
});

describe('la terrasse ne cache pas l’enseigne', () => {
  it('garde son parasol sous le bas de l’enseigne (2,2 m), sur une seule table', () => {
    expect(box('terrace').max.y).toBeLessThanOrEqual(2.12);
  });
});

describe('les lettres des panneaux ne sont pas coupées par le poteau', () => {
  it('garde le poteau derrière la face des plaques (3 cm)', () => {
    const g = streetGeometry('signs');
    const at = g.getAttribute('position');
    const color = g.getAttribute('color');
    const steel = new THREE.Color(0x9aa1ab);
    const post = Array.from({ length: at.count }, (_, i) => i).filter((i) => Math.abs(color.getX(i) - steel.r) < 1e-3 && Math.abs(color.getY(i) - steel.g) < 1e-3);
    expect(post.length).toBeGreaterThan(0);
    for (const i of post) expect(Math.abs(at.getZ(i))).toBeLessThan(0.03);
  });
});

describe('les formes de l’hiver', () => {
  const WINTER: StreetPart[] = ['snowbank', 'plow', 'chenillette'];

  it('ont le pied au sol, des couleurs par sommet et restent légères', () => {
    for (const part of WINTER) {
      expect(box(part).min.y, part).toBeGreaterThanOrEqual(-0.05);
      expect(streetGeometry(part).getAttribute('color').count, part).toBe(streetGeometry(part).getAttribute('position').count);
      expect(streetGeometry(part).getAttribute('position').count / 3, part).toBeLessThan(part === 'snowbank' ? 90 : 400);
    }
  });

  it('un banc de neige : bas, étroit, long comme une place, ses faces tournées vers le ciel', () => {
    const { min, max } = box('snowbank');
    expect(max.z - min.z).toBeCloseTo(6, 0);
    expect(Math.max(-min.x, max.x)).toBeLessThanOrEqual(0.45);
    expect(max.y).toBeGreaterThan(0.35);
    expect(max.y).toBeLessThanOrEqual(0.6);
    const n = streetGeometry('snowbank').getAttribute('normal');
    for (let i = 0; i < n.count; i++) expect(n.getY(i)).toBeGreaterThan(-0.1);
  });

  it('une déneigeuse plus grande qu’une voiture, dans sa bande, une chenillette qui tient sur le trottoir', () => {
    const plow = box('plow');
    expect(Math.max(-plow.min.x, plow.max.x)).toBeLessThanOrEqual(1.15);
    expect(plow.max.z - plow.min.z).toBeGreaterThan(5);
    expect(plow.max.y).toBeGreaterThan(2.4);
    const small = box('chenillette');
    expect(Math.max(-small.min.x, small.max.x)).toBeLessThanOrEqual(0.65);
    expect(small.max.y).toBeLessThanOrEqual(2.4);
  });
});

describe('un banc de neige arrondi', () => {
  it('a des normales lissées : la neige ne montre pas ses facettes', () => {
    const g = streetGeometry('snowbank');
    const at = g.getAttribute('position');
    const n = g.getAttribute('normal');
    // Deux triangles voisins partagent la normale de leur sommet commun.
    const seen = new Map<string, Set<string>>();
    for (let i = 0; i < at.count; i++) {
      const key = `${at.getX(i).toFixed(3)},${at.getY(i).toFixed(3)},${at.getZ(i).toFixed(3)}`;
      if (!seen.has(key)) seen.set(key, new Set());
      seen.get(key)!.add(`${n.getX(i).toFixed(2)},${n.getY(i).toFixed(2)},${n.getZ(i).toFixed(2)}`);
    }
    for (const normals of seen.values()) expect(normals.size).toBe(1);
  });
});
