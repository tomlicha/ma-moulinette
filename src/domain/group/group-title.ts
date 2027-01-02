import { tr } from '../../shared/i18n/tr';

/**
 * Le nom d'un groupe dans la langue de celui qui le lit, d'après qui l'a ouvert. `name` est le nom français du serveur :
 * gardé pour un groupe dont on ignore l'auteur, et seul lu par les pages d'avant.
 */
export const groupTitle = ({ name, by }: { name: string; by?: string | undefined }, freeRide: boolean): string =>
  by === undefined ? name : freeRide ? tr('Balade de {name}', { name: by }) : tr('Séance de {name}', { name: by });
