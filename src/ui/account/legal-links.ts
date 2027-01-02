/** Pages légales (public/, hors de l'application), dans la langue affichée, et réglage Strava qui retire l'accès d'une application. */
import { pageAddress, type Page } from '../../shared/i18n/pages';
import { language } from '../../shared/i18n/tr';

const legal = (page: Page): string => `${pageAddress(page, language())}.html`;

export const LEGAL = {
  get privacy() {
    return legal('confidentialite');
  },
  get terms() {
    return legal('conditions');
  },
  stravaApps: 'https://www.strava.com/settings/apps',
};
