import { describe, expect, it } from 'vitest';
import { HEARING_M, Passers, voiceOf, VOICES, type HeardRider } from './passers';

const rider = (o: Partial<HeardRider> = {}): HeardRider => ({ slot: 1, aheadM: 0, leftM: 1.2, speedMs: 11, relativeMs: 2, ...o });

describe('voiceOf', () => {
  it('un coureur qui double par la gauche s’entend à gauche, un qu’on double à droite', () => {
    expect(voiceOf(rider({ leftM: 1.2 }))!.pan).toBeLessThan(-0.5);
    expect(voiceOf(rider({ leftM: -1.2 }))!.pan).toBeGreaterThan(0.5);
  });

  it('de loin il est presque au centre, et il enfle en arrivant', () => {
    const far = voiceOf(rider({ aheadM: -18 }))!;
    const close = voiceOf(rider({ aheadM: -3 }))!;
    expect(Math.abs(far.pan)).toBeLessThan(0.15);
    expect(close.level).toBeGreaterThan(5 * far.level);
  });

  it('plus sourd derrière que devant', () => {
    expect(voiceOf(rider({ aheadM: -8 }))!.clarity).toBeLessThan(voiceOf(rider({ aheadM: 8 }))!.clarity);
  });

  it('celui qui passe s’entend bien plus que celui qui reste à côté', () => {
    expect(voiceOf(rider({ relativeMs: 2 }))!.level).toBeGreaterThan(4 * voiceOf(rider({ relativeMs: 0 }))!.level);
  });

  it('rien hors de portée, à l’arrêt ou avec une position absurde', () => {
    expect(voiceOf(rider({ aheadM: HEARING_M + 1 }))).toBeUndefined();
    expect(voiceOf(rider({ speedMs: 0 }))).toBeUndefined();
    expect(voiceOf(rider({ aheadM: Number.NaN }))).toBeUndefined();
    expect(voiceOf(rider({ relativeMs: Number.NaN }))).toBeUndefined();
  });

  it('le niveau s’éteint en douceur au bord de la portée', () => {
    expect(voiceOf(rider({ aheadM: HEARING_M - 0.3 }))!.level).toBeLessThan(0.005);
  });
});

describe('Passers', () => {
  it('un peloton de 30 ne prend que trois voix, celles des plus présents', () => {
    const pack = Array.from({ length: 30 }, (_, i) => rider({ slot: i, aheadM: 1 + i * 0.7 }));
    const voices = new Passers().update(pack);
    expect(voices).toHaveLength(VOICES);
    expect(voices.map((v) => v?.slot).sort()).toEqual([0, 1, 2]);
  });

  it('une voix garde son coureur pendant tout son passage, malgré les autres', () => {
    const p = new Passers();
    const slots = new Set<number | undefined>();
    for (let ahead = -20; ahead <= 20; ahead += 0.5) {
      const voices = p.update([rider({ slot: 7, aheadM: ahead }), rider({ slot: 8, aheadM: 3, relativeMs: 0 }), rider({ slot: 9, aheadM: 6, relativeMs: 0 })]);
      slots.add(voices.findIndex((v) => v?.slot === 7));
    }
    expect(slots.size).toBe(1);
  });

  it('un coureur qui arrive prend la voix du plus faible, pas celle d’un voisin aussi présent', () => {
    const p = new Passers();
    const pack = [1, 2, 3].map((slot) => rider({ slot, aheadM: slot * 2, relativeMs: 0 }));
    p.update(pack);
    expect(p.update([...pack, rider({ slot: 4, aheadM: 5.8, relativeMs: 0 })]).map((v) => v?.slot)).toEqual([1, 2, 3]);
    expect(p.update([...pack, rider({ slot: 4, aheadM: -2 })]).map((v) => v?.slot)).toEqual([1, 2, 4]);
  });

  it('un coureur parti libère sa voix', () => {
    const p = new Passers();
    p.update([rider()]);
    expect(p.update([])).toEqual([undefined, undefined, undefined]);
  });
});
