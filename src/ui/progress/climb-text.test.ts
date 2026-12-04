import { describe, expect, it } from 'vitest';
import { dayHeights, pointsLeft, rewardWords } from './climb-text';

describe('les mots de la montée', () => {
  it('accorde les points', () => {
    expect([pointsLeft(1), pointsLeft(270)]).toEqual(['1 point', '270 points']);
  });

  it('mesure la semaine à sa plus haute journée, sans grossir une petite', () => {
    expect(dayHeights([0, 50, 200])).toEqual([0, 0.25, 1]);
    expect(dayHeights([50])).toEqual([0.5]);
  });

  it('distingue le choix d’une pièce de son aperçu', () => {
    expect(rewardWords(true, 12, 270).title).toBe('À toi de choisir !');
    expect(rewardWords(true, 12, 270).lead).toContain('niveau 12');
    expect(rewardWords(true, 12, 270).cta('Casque crème')).toBe('Prendre : Casque crème');
    expect(rewardWords(false, 13, 270)).toMatchObject({ title: 'Au niveau 13', lead: 'Encore 270 points, et tu en choisis une.' });
    expect(rewardWords(false, 13, 270).cta('x')).toBe('Reprendre la montée');
  });
});
