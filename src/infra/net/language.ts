/** Annonce au serveur la langue de la page, pour ses messages : un cookie, que portent aussi les pages de connexion. */
import { LANG_COOKIE } from '../../shared/i18n/lang';
import { language } from '../../shared/i18n/tr';

const ONE_YEAR_S = 365 * 24 * 3600;

export function announceLanguage(doc: { cookie: string }): void {
  const lang = language();
  // En français, le serveur n'a rien à savoir : on retire le cookie qu'une autre langue aurait laissé.
  doc.cookie = `${LANG_COOKIE}=${lang === 'fr' ? '' : lang}; path=/; max-age=${lang === 'fr' ? 0 : ONE_YEAR_S}; SameSite=Lax`;
}
