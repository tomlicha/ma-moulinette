import { tr } from '../../shared/i18n/tr';
import { disconnectIntervals, intervalsLoginUrl, intervalsStatus } from '../../infra/net/intervals';
import { setupPlatformDialog, type PlatformDialogOptions } from './platform-dialog';

/** Fenêtre intervals.icu du menu du compte. Chargée à la première ouverture seulement : elle ne pèse pas sur le lancement. */
export function setupIntervalsDialog(options: PlatformDialogOptions): void {
  setupPlatformDialog({
    id: 'intervals',
    name: 'intervals.icu',
    logo: 'icu',
    intro: tr('Tes séances vélo des 14 prochains jours arrivent dans Ma Moulinette, sans doublons. Tu peux aussi envoyer une séance de l’éditeur à ton calendrier, et déposer une sortie terminée sur ton compte.'),
    help: tr('Tu autorises Ma Moulinette sur le site d’intervals.icu : ton mot de passe ne passe jamais par ici. Laisse le calendrier et les activités cochés.'),
    status: intervalsStatus,
    loginUrl: intervalsLoginUrl,
    disconnect: disconnectIntervals,
  }, options);
}
