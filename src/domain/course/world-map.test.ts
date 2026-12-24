import { describe, expect, it } from 'vitest';
import { WORLDS } from './courses/worlds';
import { courseOutline } from './network-map';
import { MAP_SPOTS, mapFrame, pinBox, projectRoute, type MapSpot } from './world-map';

describe('courseOutline', () => {
  it('le tracé part du départ de la boucle et connaît sa pente', () => {
    const o = courseOutline(WORLDS, 'col');
    expect(o.lengthM / 1000).toBeCloseTo(16, 0);
    expect(o.maxGradePct).toBeGreaterThan(5);
    expect(o.maxGradePct).toBeLessThanOrEqual(10);
    const { edge, forward } = WORLDS.courseLegs(WORLDS.course('col')!)[0]!;
    const start = edge.pointAt(forward ? 0 : edge.lengthM);
    expect(o.points[0]!.x).toBeCloseTo(start.x, 0);
    expect(o.points[0]!.z).toBeCloseTo(start.z, 0);
  });

  it('se suit sans saut d’une route à l’autre, retour compris', () => {
    for (const course of WORLDS.courses) {
      const { points } = courseOutline(WORLDS, course.id);
      for (let i = 1; i < points.length; i++) {
        const gap = Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.z - points[i - 1]!.z);
        expect(gap, `${course.id} au point ${i}`).toBeLessThan(80);
      }
    }
  });
});

describe('places sur la carte', () => {
  it('chaque parcours a sa place, et rien de plus', () => {
    expect(Object.keys(MAP_SPOTS).sort()).toEqual(WORLDS.courses.map((c) => c.id).sort());
  });

  it.each([[1280, 800], [844, 390], [1194, 834]])('à %i × %i, les pastilles tiennent dans la carte sans se chevaucher', (w, h) => {
    const f = mapFrame(w, h);
    const boxes = Object.values(MAP_SPOTS).map((s) => pinBox(s, f));
    for (const b of boxes) expect(b.x >= 0 && b.y >= 0 && b.x + b.w <= f.width && b.y + b.h <= f.height).toBe(true);
    for (const [i, a] of boxes.entries())
      for (const b of boxes.slice(i + 1)) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
  });
});

describe('mapFrame', () => {
  it('le cadre suit la fenêtre', () => {
    expect(mapFrame(1280, 800)).toEqual({ width: 1280, height: 800, phone: false, unit: 1, scale: 1, left: 0, top: 0, bleed: { x: 0, y: 0 } });
    expect(mapFrame(844, 390)).toEqual({ width: 844, height: 390, phone: true, unit: 0.66, scale: 1, left: 0, top: 0, bleed: { x: 0, y: 0 } });
  });

  it('sur une fenêtre plus carrée (tablette), le monde grandit en hauteur : pas de bandes en haut et en bas', () => {
    const f = mapFrame(1194, 834);
    expect(f).toMatchObject({ width: 1200, height: 838, phone: false });
    expect(f.scale).toBeCloseTo(0.995, 3);
    expect(f.top).toBeCloseTo(0, 0);
    // Très carrée : la hauteur s'arrête, des marges restent plutôt qu'un dessin étiré.
    expect(mapFrame(900, 900).height).toBe(920);
  });
});

describe('mapFrame avec une encoche', () => {
  const f = mapFrame(844, 390, { left: 47, right: 47 });

  it('les pastilles restent entre les marges, le dessin va jusqu’aux bords de la fenêtre', () => {
    expect(f.left).toBeGreaterThanOrEqual(47);
    expect(f.left + f.width * f.scale).toBeLessThanOrEqual(844 - 47 + 0.01);
    expect(f.bleed.x * f.scale).toBeGreaterThanOrEqual(f.left);
    expect((f.width + f.bleed.x) * f.scale + f.left).toBeGreaterThanOrEqual(844);
  });

  it('les pastilles ne se chevauchent pas', () => {
    const boxes = Object.values(MAP_SPOTS).map((s) => pinBox(s, f));
    for (const [i, a] of boxes.entries())
      for (const b of boxes.slice(i + 1)) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
  });
});

describe('projectRoute', () => {
  it('le tracé reste dans sa zone, nord en haut, proportions gardées', () => {
    const spot: MapSpot = { center: [0.5, 0.5], size: [0.2, 0.2], pin: [0, 0], color: '#000', stepM: 40 };
    const [a, b] = projectRoute([{ x: 0, z: 0 }, { x: 100, z: 50 }], spot, mapFrame(1280, 800));
    expect(b![1]).toBeGreaterThan(a![1]); // z croît vers le sud
    expect((b![0] - a![0]) / (b![1] - a![1])).toBeCloseTo(2, 5);
    expect(b![0] - a![0]).toBeCloseTo(256, 5); // 0,2 × 1280
  });
});
