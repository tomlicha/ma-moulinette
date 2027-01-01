import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import dict from '../../shared/i18n/en.json';

// Les catalogues se traduisent au chargement du module : on le recharge avec le dictionnaire posé, comme sur `/en/`.
beforeEach(() => {
  globalThis.__mmLang = { lang: 'en', dict };
  vi.resetModules();
});

afterEach(() => {
  globalThis.__mmLang = undefined;
  vi.resetModules();
});

describe('progression, tenues et parcours en anglais', () => {
  it('une pièce de couleur met la couleur avant la chose', async () => {
    const { pieceById } = await import('./wardrobe/pieces');
    expect([pieceById('jersey-corail')?.name, pieceById('glove-framboise')?.name]).toEqual(['Coral jersey', 'Raspberry gloves']);
  });

  it('routes, parcours et segments inventés changent de nom ; les vrais lieux gardent le leur', async () => {
    const { segmentById } = await import('../segments/catalog');
    expect(['col', 'collines', 'sprint-pres', 'alpe-dhuez-21', 'camillien'].map((id) => segmentById(id)?.name)).toEqual(['Maple Pass', 'The Hills', 'Meadows sprint', 'Alpe d’Huez', 'Camillien-Houde']);
  });

  it('chaque parcours retrouve sa scène d’accueil sous son nom traduit', async () => {
    const { COURSE_SCENE } = await import('../../ui/home/home-course-art');
    const { HOME_SCENES } = await import('../../ui/home/home-scenes');
    expect(COURSE_SCENE['arc-en-ciel']).toBe('Rainbow Road');
    expect(Object.values(COURSE_SCENE).filter((name) => !HOME_SCENES.some((s) => s.name === name))).toEqual([]);
  });

  it('les phrases composées de la montée se disent en anglais', async () => {
    const { pointsLeft, rewardWords } = await import('../../ui/progress/climb-text');
    const { highlightText } = await import('../../ui/progress/progress-text');
    const { choicesLabel } = await import('../../ui/progress/closet-model');
    expect([pointsLeft(1), pointsLeft(40)]).toEqual(['1 point', '40 points']);
    expect(rewardWords(false, 4, 40).lead).toBe('40 points to go, then you pick one.');
    expect(highlightText({ kind: 'week', rides: 3, movingS: 5400 }, () => undefined)).toEqual({ title: '3rd ride of the week', detail: '1 h 30 in the saddle since Monday' });
    expect([choicesLabel(1), choicesLabel(3)]).toEqual(['1 item to choose', '3 items to choose']);
  });
});
