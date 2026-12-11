import { describe, expect, it } from 'vitest';
import { CHALLENGES, type ChallengeState } from '../../domain/progress/challenges/challenges';
import { PIECES, pieceById } from '../../domain/progress/wardrobe/pieces';
import { DEFAULT_FINISH } from '../../render/core/asset-contract';
import { ORIGIN_SWATCH, challengeCard, choicesLabel, originLabel, slotCounts, slotLabel, swatchOf } from './closet-model';

const state = (id: string, over: Partial<ChallengeState> = {}): ChallengeState => ({ challenge: CHALLENGES.find((c) => c.id === id)!, value: 0, done: false, hinted: false, ...over });

describe('cartes des défis', () => {
  it('ne dévoile ni le nom, ni la condition, ni la pièce d’un défi caché', () => {
    for (const c of CHALLENGES) {
      const text = JSON.stringify(challengeCard(state(c.id)));
      expect(text, c.id).not.toContain(c.condition);
      expect(text, c.id).not.toContain(pieceById(c.reward)!.name);
      expect(challengeCard(state(c.id)).title).toBe('?');
    }
  });

  it('montre l’avancement d’un cumul à mi-chemin', () => {
    const card = challengeCard(state('everest', { value: 4510.4, hinted: true }));
    expect(card.kind).toBe('hinted');
    expect(card.progress!.label.replace(/\s/g, ' ')).toBe('4 510 / 8 848 m');
    expect(card.progress!.share).toBeCloseTo(0.51, 2);
  });

  it('dit tout d’un défi réussi', () => {
    const card = challengeCard(state('everest', { done: true, unlockedBy: { rideId: 'r', day: '2027-01-09' } }));
    expect(card).toMatchObject({ kind: 'done', title: 'Everest' });
    expect(card.line).toContain('9 janv. 2027');
    expect(card.detail[1]).toBe('Casque blanc et or · 500 points');
  });
});

describe('pièces', () => {
  it('peint une pastille pour chacune', () => {
    for (const p of PIECES) expect(swatchOf(p), p.id).toMatch(/^(#[0-9a-f]{6}|linear-gradient\()/);
  });

  it('compte les pièces par emplacement et dit les choix qui attendent', () => {
    expect(slotCounts([pieceById('jersey-corail')!], 'bike').find((s) => s.slot === 'jersey')!.count).toBe(1);
    expect([choicesLabel(1), choicesLabel(3)]).toEqual(['1 pièce à choisir', '3 pièces à choisir']);
  });

  it('à vélo onze emplacements, à pied six dans l’ordre de la tenue de course', () => {
    expect(slotCounts([], 'bike')).toHaveLength(11);
    expect(slotCounts([], 'run').map((s) => s.slot)).toEqual(['jersey', 'shorts', 'helmet', 'lens', 'shoe', 'sock']);
    expect(slotCounts([pieceById('jersey-corail')!], 'run').find((s) => s.slot === 'jersey')!.count).toBe(1);
  });

  it('appelle « Casquette » le casque de la course à pied, et rien d’autre ne change', () => {
    expect(slotLabel('helmet', 'run')).toBe('Casquette');
    expect(slotLabel('helmet', 'bike')).toBe('Casque');
    expect(slotLabel('jersey', 'run')).toBe('Maillot');
    expect(slotLabel('shoe', 'run')).toBe('Chaussures');
  });

  it('appelle « Mains nues » l’origine des gants, de la couleur de la peau', () => {
    expect(originLabel('glove')).toBe('Mains nues');
    expect(originLabel('jersey')).toBe('Origine');
    expect(ORIGIN_SWATCH.glove).toBe(`#${DEFAULT_FINISH.skin.color.toString(16).padStart(6, '0')}`);
  });
});
