import { describe, expect, it } from 'vitest';
import type { Target, Workout } from '../../domain/workout/model';
import { sessionMounts, type Mount } from './session-mounts';

const workout = (...steps: [number, Target][]): Workout => ({ name: 'x', steps: steps.map(([durationS, target]) => ({ kind: 'steady', durationS, target })), messages: [], warnings: [] });
const ftp = (from: number, to = from): Target => ({ kind: 'ftp', from, to });
const width = (m: Mount) => m.points.at(-1)![0] - m.points[0]![0];
const peak = (m: Mount) => Math.max(...m.points.map((p) => p[1]));
const tall = (p: number) => (p - 0.25) / 0.73;

describe('la séance en montagnes', () => {
  const twoByTwenty = workout([600, ftp(0.55)], [1200, ftp(0.95)], [300, ftp(0.5)], [1200, ftp(0.95)], [300, ftp(0.4)]);

  it('un 2 × 20 fait deux sommets enneigés de même largeur ; un bloc court n’est qu’une épaule', () => {
    const m = sessionMounts(twoByTwenty, 250);
    expect(m).toHaveLength(5);
    expect(m.filter((x) => x.snow)).toHaveLength(2);
    expect(width(m[1]!)).toBeCloseTo(width(m[3]!));
    expect(peak(m[1]!)).toBeCloseTo(tall(0.95));
    expect(m[2]!.points).toHaveLength(1);
    expect(peak(m[2]!)).toBeCloseTo(0.62 * tall(0.5));
  });

  it('les montagnes se suivent dans la largeur, de 0 à 1', () => {
    const xs = sessionMounts(twoByTwenty, 250).flatMap((m) => m.points.map((p) => p[0]));
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThanOrEqual(1);
  });

  it('une séance très hachée est regroupée', () => {
    const chopped = Array.from({ length: 40 }, (_, i): [number, Target] => [30, ftp(i % 2 ? 0.5 : 1.2)]);
    const m = sessionMounts(workout([1200, ftp(0.6)], ...chopped, [1200, ftp(0.6)]), 250);
    expect(m).toHaveLength(3);
    expect(peak(m[1]!)).toBeCloseTo(tall(0.85));
  });

  it('lit une cible en watts avec la FTP, et une rampe par son milieu', () => {
    expect(sessionMounts(workout([3600, { kind: 'watts', from: 225, to: 225 }]), 250)).toEqual(sessionMounts(workout([3600, ftp(0.9)]), 250));
    expect(peak(sessionMounts(workout([3600, ftp(0.5, 0.9)]), 250)[0]!)).toBeCloseTo(tall(0.7));
  });

  it('un palier libre reste modeste ; une hauteur reste entre 0,1 et 1', () => {
    expect(peak(sessionMounts(workout([3600, { kind: 'free' }]), 250)[0]!)).toBeCloseTo(tall(0.55));
    expect(peak(sessionMounts(workout([3600, ftp(0.2)]), 250)[0]!)).toBeCloseTo(0.1);
    expect(peak(sessionMounts(workout([3600, ftp(1.5)]), 250)[0]!)).toBeCloseTo(1);
  });

  it('sans durée, pas de montagne', () => {
    expect(sessionMounts(workout(), 250)).toEqual([]);
    expect(sessionMounts(workout([0, ftp(0.9)]), 250)).toEqual([]);
  });
});
