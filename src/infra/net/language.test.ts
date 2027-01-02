import { afterEach, describe, expect, it } from 'vitest';
import { announceLanguage } from './language.ts';

afterEach(() => {
  globalThis.__mmLang = undefined;
});

const announced = () => {
  const doc = { cookie: '' };
  announceLanguage(doc);
  return doc.cookie;
};

describe('annoncer sa langue au serveur', () => {
  it('pose un cookie hors du français', () => {
    globalThis.__mmLang = { lang: 'en', dict: {} };
    expect(announced()).toBe('mm_lang=en; path=/; max-age=31536000; SameSite=Lax');
  });

  it('en français, retire celui d’une autre langue', () => {
    expect(announced()).toBe('mm_lang=; path=/; max-age=0; SameSite=Lax');
  });
});
