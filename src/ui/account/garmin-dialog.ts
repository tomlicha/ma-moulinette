import { tr } from '../../shared/i18n/tr';
import { disconnectGarmin, garminLoginUrl, garminStatus, type GarminStatus } from '../../infra/net/garmin';
import { announceConnection } from './integration-events';

/**
 * Fenêtre « Garmin Connect » du menu du compte : relier ou délier le compte Garmin du cycliste. Ce lien ne sert qu'à envoyer
 * des séances de l'éditeur dans son calendrier Garmin (Training API) : Ma Moulinette ne lit rien de son compte Garmin.
 * La connexion se fait dans une fenêtre chez Garmin ; elle prévient celle-ci en se fermant (`garmin-connected`).
 */
export function setupGarminDialog(options: { log: (message: string) => void }): void {
  const dialog = document.createElement('dialog');
  dialog.className = 'rider-dialog name-dialog';
  dialog.setAttribute('aria-labelledby', 'garmin-title');
  dialog.innerHTML = `
    <form class="rider-card name-card final-surge-card garmin-card">
      <div class="fs-dialog-brand"><img class="garmin-tile" src="/garmin/garmin-connect-tile.png" alt="" width="48" height="48"><span><span class="home-kicker">${tr('Séances vers ta montre')}</span><h2 id="garmin-title">Garmin Connect™</h2></span></div>
      <p class="note">${tr('Envoie une séance de l’éditeur dans ton calendrier Garmin Connect : elle arrive sur ta montre ou ton compteur à sa prochaine synchronisation. Ma Moulinette ne lit rien de ton compte Garmin.')}</p>
      <p class="note">${tr('Tes sorties terminées ne peuvent pas être envoyées à Garmin Connect : Garmin ne l’accepte pas. Exporte le fichier FIT depuis l’écran de fin de sortie.')}</p>
      <div class="garmin-out">
        <button type="button" class="fs-connect-button" data-act="connect"><img class="garmin-tile garmin-button-tile" src="/garmin/garmin-connect-tile.png" alt="" aria-hidden="true" width="24" height="24"><span>${tr('Connecter Garmin Connect')}</span></button>
      </div>
      <div class="garmin-in" hidden>
        <p class="note">${tr('Compte Garmin Connect connecté. Dans l’éditeur, « Envoyer à Garmin » place la séance ouverte dans ton calendrier.')}</p>
        <p class="note garmin-permission" role="alert" hidden>${tr('Garmin n’a pas autorisé l’import de séances. Reconnecte ton compte et laisse l’autorisation des séances activée.')}</p>
        <button type="button" class="secondary" data-act="reconnect" hidden>${tr('Reconnecter')}</button>
        <button type="button" class="secondary" data-act="disconnect">${tr('Déconnecter Garmin Connect')}</button>
      </div>
      <p class="note fs-status" role="status" aria-live="polite"></p>
      <div class="row"><button type="button" class="secondary" data-act="close">${tr('Fermer')}</button></div>
    </form>`;
  document.body.append(dialog);
  const out = dialog.querySelector<HTMLElement>('.garmin-out')!;
  const into = dialog.querySelector<HTMLElement>('.garmin-in')!;
  const permission = dialog.querySelector<HTMLElement>('.garmin-permission')!;
  const reconnect = dialog.querySelector<HTMLButtonElement>('[data-act="reconnect"]')!;
  const connect = dialog.querySelector<HTMLButtonElement>('[data-act="connect"]')!;
  const status = dialog.querySelector<HTMLElement>('.fs-status')!;
  const say = (message: string) => { status.textContent = message; };

  function show(state: GarminStatus) {
    out.hidden = state.connected;
    into.hidden = !state.connected;
    permission.hidden = !state.connected || state.canSend;
    reconnect.hidden = !state.connected || state.canSend;
    connect.disabled = !state.configured;
    if (!state.configured) say(tr('Garmin Connect n’est pas encore activé sur ce serveur.'));
    announceConnection('garmin', state.connected);
  }
  async function refresh() {
    try { show(await garminStatus()); }
    catch { show({ configured: true, connected: false, canSend: false }); say(tr('Garmin Connect est indisponible pour l’instant.')); }
  }

  /** Ouvre la connexion chez Garmin dans une fenêtre, à ouvrir dans le geste du toucher (sinon le navigateur la bloque). */
  function login() {
    const popup = window.open(garminLoginUrl(), 'garmin-login', 'popup,width=520,height=720');
    if (!popup) { window.location.assign(garminLoginUrl()); return; }
    const waiting = tr('Termine la connexion dans la fenêtre Garmin.');
    say(waiting);
    const timer = window.setInterval(() => {
      if (!popup.closed) return;
      window.clearInterval(timer);
      void refresh().then(() => { if (status.textContent === waiting) say(''); });
    }, 600);
  }
  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    if (event.data === 'garmin-connected') { say(tr('Garmin Connect est connecté.')); options.log('Garmin : compte connecté'); void refresh(); }
    if (event.data === 'garmin-failed') say(tr('La connexion à Garmin Connect n’a pas abouti.'));
  });

  dialog.addEventListener('click', async (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
    const action = button?.dataset.act;
    if (!button || !action) return;
    if (action === 'close') { dialog.close(); return; }
    if (action === 'connect' || action === 'reconnect') { login(); return; }
    if (action === 'disconnect') {
      button.disabled = true;
      try {
        const result = await disconnectGarmin();
        options.log('Garmin : compte déconnecté');
        await refresh();
        say(result.notified ? tr('Compte Garmin Connect déconnecté.') : tr('Déconnecté ici ; Garmin n’a pas pu être prévenu : retire l’accès dans les réglages de ton compte Garmin Connect.'));
      } catch (error) {
        say(error instanceof Error ? error.message : tr('Déconnexion impossible.'));
      } finally {
        button.disabled = false;
      }
    }
  });
  window.addEventListener('mm:garmin-open', () => {
    // Rien d'affiché tant que Garmin n'a pas répondu : l'état de la fois d'avant serait faux un instant.
    out.hidden = true;
    into.hidden = true;
    say('');
    void refresh();
    if (!dialog.open) dialog.showModal();
  });
}
