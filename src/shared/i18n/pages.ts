/**
 * Les guides et pages légales (public/) : chaque page française, par son nom de fichier, et son nom dans les autres
 * langues. Un seul endroit : les liens de l'application et ceux de l'accueil traduit le lisent.
 */
import type { Lang } from './lang.ts';

export const PAGES = {
  'application-home-trainer-gratuite': { en: 'free-indoor-trainer-app', de: 'kostenlose-smarttrainer-app', es: 'aplicacion-rodillo-gratis' },
  'home-trainer-ipad-iphone': { en: 'indoor-trainer-ipad-iphone', de: 'smarttrainer-ipad-iphone', es: 'rodillo-ipad-iphone' },
  'home-trainers-compatibles': { en: 'compatible-indoor-trainers', de: 'kompatible-smarttrainer', es: 'rodillos-compatibles' },
  'seances-zwo-erg-mrc': { en: 'zwo-erg-mrc-workouts', de: 'zwo-erg-mrc-workouts', es: 'entrenamientos-zwo-erg-mrc' },
  conditions: { en: 'terms', de: 'nutzungsbedingungen', es: 'condiciones' },
  confidentialite: { en: 'privacy', de: 'datenschutz', es: 'privacidad' },
} as const;

export type Page = keyof typeof PAGES;

export const pageAddress = (page: Page, lang: Lang): string => (lang === 'fr' ? `/${page}` : `/${lang}/${PAGES[page][lang]}`);
