import { describe, expect, it, vi } from 'vitest';
import { fairCurve } from '../../domain/course/fair-curve';
import { WORLDS } from '../../domain/course/courses/worlds';
import { posterPalette, posterProfile } from './poster-art';

vi.mock('../../domain/course/fair-curve', async (original) => {
  const real = await original<typeof import('../../domain/course/fair-curve')>();
  return { ...real, fairCurve: vi.fn(real.fairCurve) };
});

describe('l’illustration de l’affiche', () => {
  it('la route arc-en-ciel est de nuit, le Vélodrome en salle, un parcours inconnu de jour', () => {
    expect(posterPalette('arc-en-ciel').theme).toBe('night');
    expect(posterPalette('velodrome').theme).toBe('indoor');
    expect(posterPalette('demain').theme).toBe('day');
  });

  it('chaque parcours a son illustration', () => {
    const ids = WORLDS.courses.map((c) => c.id);
    expect(new Set(ids.map((id) => JSON.stringify(posterPalette(id)))).size).toBe(ids.length);
  });

  it('le profil de l’affiche ne demande aucun lissage des routes', () => {
    const before = vi.mocked(fairCurve).mock.calls.length;
    for (const c of WORLDS.courses) posterProfile(WORLDS.worldOf(c.id), c);
    expect(vi.mocked(fairCurve).mock.calls.length).toBe(before);
  });

  it('le profil vient du vrai relief : l’Alpe monte, la Rive reste basse', () => {
    const of = (id: string) => posterProfile(WORLDS.worldOf(id), WORLDS.course(id)!);
    expect(of('alpe-dhuez')).toHaveLength(48);
    expect(Math.max(...of('alpe-dhuez'))).toBeCloseTo(1);
    expect(Math.max(...of('rive'))).toBeLessThan(0.6);
    for (const c of WORLDS.courses) expect(of(c.id).every((v) => v >= 0 && v <= 1)).toBe(true);
  });
});
