import { describe, expect, it } from 'vitest';
import { GarageEar, type GarageHeard } from './garage-mix';

const still: GarageHeard = { lift: 1, footfall: 0, x: 0, unhooking: false, leaving: 0 };

describe('GarageEar', () => {
  it('au repos, rien ne bruite, même à la première image', () => {
    const ear = new GarageEar();
    for (let i = 0; i < 3; i++) expect(ear.hear(still)).toMatchObject({ roll: 0, hits: [] });
  });

  it('la porte défile, puis touche le sol ; en haut, elle s’arrête plus doucement', () => {
    const ear = new GarageEar();
    ear.hear(still);
    expect(ear.hear({ ...still, lift: 0.5 })).toMatchObject({ roll: 1, hits: [] });
    const down = ear.hear({ ...still, lift: 0 });
    expect(down.roll).toBe(0);
    expect(down.hits).toMatchObject([{ sound: 'thud', level: 1 }]);
    expect(ear.hear({ ...still, lift: 0 }).hits).toEqual([]);
    ear.hear({ ...still, lift: 0.6 });
    const up = ear.hear(still);
    expect(up.hits[0]!.sound).toBe('thud');
    expect(up.hits[0]!.level).toBeLessThan(1);
  });

  it('un pas s’entend du côté où il est posé', () => {
    const ear = new GarageEar();
    const left = ear.hear({ ...still, footfall: 0.5, x: -2 }).hits[0]!;
    const right = ear.hear({ ...still, footfall: 1, x: 2 }).hits[0]!;
    expect(left).toMatchObject({ sound: 'step', level: 0.5 });
    expect(left.pan).toBeLessThan(0);
    expect(right.pan).toBeGreaterThan(0);
  });

  it('le vélo se décroche une fois, pas à chaque image', () => {
    const ear = new GarageEar();
    const hits = [0, 1, 2].flatMap(() => ear.hear({ ...still, unhooking: true }).hits);
    expect(hits).toHaveLength(1);
    ear.hear(still);
    expect(ear.hear({ ...still, unhooking: true }).hits).toHaveLength(1);
  });

  it('le dehors entre avec la porte, et prend toute sa place en sortant', () => {
    const ear = new GarageEar();
    const at = (lift: number, leaving: number) => ear.hear({ ...still, lift, leaving }).outside;
    expect(at(0, 0)).toBe(0);
    expect(at(0.5, 0)).toBeLessThan(at(1, 0));
    expect(at(1, 0)).toBeLessThan(0.6);
    expect(at(1, 1)).toBe(1);
  });
});
