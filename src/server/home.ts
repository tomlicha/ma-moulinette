/** L'adresse de l'application dans la langue de la requête : « / » en français, « /en/ » en anglais. */
import { language } from '../shared/i18n/tr';

export const homePath = (): string => (language() === 'fr' ? '/' : `/${language()}/`);
