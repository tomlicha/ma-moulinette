import { describe, expect, it } from 'vitest';
import { language, tr } from '../src/shared/i18n/tr.ts';
import { inRequestLanguage } from './language.ts';

const asking = (cookie?: string) => new Request('https://mamoulinette.com/api/x', cookie === undefined ? {} : { headers: { cookie } });
const later = () => new Promise((resolve) => setTimeout(resolve, 1));
const say = async () => {
  await later();
  return tr('Connexion Strava annulée.');
};

describe('le serveur répond dans la langue que le navigateur annonce', () => {
  it('en anglais avec le cookie de langue, en français sans lui ou avec une langue qu’il ne parle pas', async () => {
    expect(await inRequestLanguage(asking('mm_session=x; mm_lang=en'), say)).toBe('Strava connection cancelled.');
    for (const cookie of [undefined, 'mm_session=x', 'mm_lang=fr', 'mm_lang=xx', 'autre_mm_lang=en']) {
      expect(await inRequestLanguage(asking(cookie), say)).toBe('Connexion Strava annulée.');
    }
  });

  it('deux requêtes en même temps gardent chacune la leur', async () => {
    const [en, fr] = await Promise.all([inRequestLanguage(asking('mm_lang=en'), say), inRequestLanguage(asking(), say)]);
    expect([en, fr]).toEqual(['Strava connection cancelled.', 'Connexion Strava annulée.']);
    expect(language()).toBe('fr');
  });
});
