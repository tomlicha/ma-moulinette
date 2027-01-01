import { tr } from '../../shared/i18n/tr';
import { disconnectNolio, nolioLoginUrl, nolioStatus } from '../../infra/net/nolio';
import { setupPlatformDialog, type PlatformDialogOptions } from './platform-dialog';

/** Fenêtre Nolio du menu du compte. Chargée à la première ouverture seulement : elle ne pèse pas sur le lancement. */
export function setupNolioDialog(options: PlatformDialogOptions & { forgetWorkouts: () => number }): void {
  setupPlatformDialog({
    id: 'nolio',
    name: 'Nolio',
    logo: 'nolio',
    intro: tr('Tes séances vélo des 14 prochains jours arrivent dans Ma Moulinette, sans doublons. Tu peux aussi envoyer une séance de l’éditeur à ton calendrier Nolio, et déposer une sortie terminée dans ton carnet.'),
    help: tr('Tu autorises Ma Moulinette sur le site de Nolio : ton mot de passe ne passe jamais par ici.'),
    disconnectNote: tr('La déconnexion retire de Ma Moulinette les séances importées de Nolio.'),
    status: nolioStatus,
    loginUrl: nolioLoginUrl,
    disconnect: disconnectNolio,
    onDisconnected: () => {
      const removed = options.forgetWorkouts();
      return removed ? tr('{removed} séance(s) importée(s) retirée(s).', { removed }) : undefined;
    },
  }, options);
}
