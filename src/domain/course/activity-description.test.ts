import { describe, expect, it } from 'vitest';
import { activityDescription, SITE_URL } from './activity-description';
import { COL_DES_ERABLES } from './courses/col-des-erables';

describe('description de l’activité', () => {
  it('donne la route précédée de son emoji, puis le lien vers le site', () => {
    expect(activityDescription({ name: 'Col des Érables', emoji: '🍁' })).toBe(`🍁 Col des Érables\n${SITE_URL}`);
  });

  it('met un vélo devant une route sans emoji', () => {
    expect(activityDescription({ name: 'Les Érables' })).toBe(`🚴 Les Érables\n${SITE_URL}`);
  });

  it('chaque parcours proposé a son propre emoji', () => {
    const emojis = (COL_DES_ERABLES.courses ?? []).map((c) => c.emoji);
    expect(emojis.every(Boolean)).toBe(true);
    expect(new Set(emojis).size).toBe(emojis.length);
  });
});
