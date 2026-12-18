import { describe, expect, it } from 'vitest';
import { drain } from '../../shared/util/background';
import { bakeGroundWear, groundWearMap, releaseGroundWear, roadWearMap, turfShare } from './ground-wear';

const bare = { rock: 0, scree: 0, urban: 0, shore: 0 };
const bytes = () => roadWearMap().image.data as Uint8Array;

describe('turfShare', () => {
  it('vaut 1 dans un pré', () => expect(turfShare(bare)).toBe(1));

  it.each(['rock', 'scree', 'urban', 'shore'] as const)('s’annule sur « %s »', (part) => {
    expect(turfShare({ ...bare, [part]: 1 })).toBe(0);
    expect(turfShare({ ...bare, [part]: 0.5 })).toBeCloseTo(0.5);
  });
});

describe('textures du sol', () => {
  it('sont deux fois plus petites sur un écran tactile', () => {
    drain(bakeGroundWear(0.5));
    expect([roadWearMap().image.width, roadWearMap().image.height]).toEqual([256, 1024]);
    expect(groundWearMap().image.width).toBe(512);
    releaseGroundWear();
  });

  it('se libèrent avec la vue et se repeignent à l’identique', () => {
    drain(bakeGroundWear(1));
    const first = roadWearMap();
    const painted = bytes();
    let disposed = 0;
    first.addEventListener('dispose', () => disposed++);
    releaseGroundWear();
    expect(disposed).toBe(1);
    drain(bakeGroundWear(1));
    expect(roadWearMap()).not.toBe(first);
    expect(bytes()).not.toBe(painted);
    expect(bytes().every((v, i) => v === painted[i])).toBe(true);
    releaseGroundWear();
  });

  it('ne se repeignent pas si elles sont déjà prêtes', () => {
    drain(bakeGroundWear(1));
    const first = roadWearMap();
    drain(bakeGroundWear(1));
    expect(roadWearMap()).toBe(first);
    releaseGroundWear();
  });
});
