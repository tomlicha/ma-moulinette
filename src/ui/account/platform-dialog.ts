import { tr } from '../../shared/i18n/tr';
import { announceConnection, type IntegrationId } from './integration-events';
import type { ProviderSyncResult } from '../../app/provider-sync';

export interface PlatformDialogOptions {
  syncWorkouts: () => Promise<ProviderSyncResult>;
  onImported: () => void;
  log: (message: string) => void;
  ergMode: () => boolean;
  setErgMode: (enabled: boolean) => void;
}

export interface PlatformDialogSpec {
  /** Préfixe des classes, des évènements (`mm:<id>-open`) et des messages de la fenêtre d'autorisation (`<id>-connected`). */
  id: IntegrationId;
  name: string;
  /** Classe du monogramme (`icu`, `nolio`). */
  logo: string;
  intro: string;
  /** Sous le bouton de connexion : ce qui va se passer chez la plateforme. */
  help: string;
  /** Sous le bouton de déconnexion, quand elle a des conséquences à dire. */
  disconnectNote?: string;
  status(): Promise<{ configured: boolean; connected: boolean }>;
  loginUrl(): string;
  disconnect(): Promise<{ notified: boolean }>;
  /** Après une déconnexion demandée ici ; renvoie ce qu'il faut en dire au cycliste. */
  onDisconnected?: () => string | undefined;
}

/**
 * Fenêtre d'un carnet d'entraînement relié par autorisation (intervals.icu, Nolio) : relier le compte (dans une fenêtre qui
 * prévient celle-ci en se fermant), puis synchroniser les séances ou déconnecter. Mêmes styles que Final Surge
 * (`final-surge-card`, `fs-*`).
 */
export function setupPlatformDialog(spec: PlatformDialogSpec, options: PlatformDialogOptions): void {
  const { id, name } = spec;
  const dialog = document.createElement('dialog');
  dialog.className = 'rider-dialog name-dialog';
  dialog.setAttribute('aria-labelledby', `${id}-title`);
  dialog.innerHTML = `
    <form class="rider-card name-card final-surge-card ${id}-card" method="dialog">
      <div class="fs-dialog-brand"><span class="${spec.logo}-logo ${spec.logo}-dialog-logo" aria-hidden="true"></span><span><span class="home-kicker">${tr('Séances et sorties')}</span><h2 id="${id}-title">${name}</h2></span></div>
      <p class="note">${spec.intro}</p>
      <div class="fs-credentials">
        <button type="button" class="fs-connect-button" data-act="connect"><span>${tr('Connecter {name}', { name })}</span></button>
        <p class="note">${spec.help}</p>
      </div>
      <div class="fs-connected" hidden>
        <p class="note">${tr('Compte {name} connecté.', { name })}</p>
        <label class="name-field fs-erg-choice"><span><input type="checkbox" name="ergMode" checked> ${tr('Mode ERG : utiliser le milieu de chaque plage de puissance')}</span></label>
        <p class="note">${tr('Désactive cette option pour conserver les plages complètes (minimum–maximum) comme cibles.')}</p>
        <button type="button" data-act="sync">${tr('Synchroniser maintenant')}</button>
        <button type="button" class="secondary" data-act="disconnect">${tr('Déconnecter {name}', { name })}</button>
        ${spec.disconnectNote ? `<p class="note">${spec.disconnectNote}</p>` : ''}
      </div>
      <p class="note fs-status" role="status" aria-live="polite"></p>
      <ul class="fs-errors" hidden></ul>
      <div class="row"><button type="button" class="secondary" data-act="close">${tr('Fermer')}</button></div>
    </form>`;
  document.body.append(dialog);
  const form = dialog.querySelector('form')!;
  const credentials = dialog.querySelector<HTMLElement>('.fs-credentials')!;
  const connected = dialog.querySelector<HTMLElement>('.fs-connected')!;
  const status = dialog.querySelector<HTMLElement>('.fs-status')!;
  const errors = dialog.querySelector<HTMLUListElement>('.fs-errors')!;
  const ergMode = form.elements.namedItem('ergMode') as HTMLInputElement;
  ergMode.checked = options.ergMode();
  ergMode.addEventListener('change', () => options.setErgMode(ergMode.checked));

  const summary = (r: ProviderSyncResult) => tr('{name} : {created} créée(s), {updated} mise(s) à jour, {unchanged} inchangée(s), {skipped} ignorée(s).', { name, created: r.created, updated: r.updated, unchanged: r.unchanged, skipped: r.skipped });
  const showStatus = (message: string) => { status.textContent = message; };
  const setConnected = (value: boolean) => { credentials.hidden = value; connected.hidden = !value; };
  async function refresh() {
    try {
      const state = await spec.status();
      if (!state.configured) { setConnected(false); showStatus(tr('{name} n’est pas encore activé sur ce serveur.', { name })); return; }
      setConnected(state.connected);
      announceConnection(id, state.connected);
    } catch { setConnected(false); showStatus(tr('Service {name} indisponible.', { name })); }
  }
  /** Ouvre l'autorisation chez la plateforme dans une fenêtre, à ouvrir dans le geste du toucher (sinon le navigateur la bloque). */
  function login() {
    const popup = window.open(spec.loginUrl(), `${id}-login`, 'popup,width=520,height=720');
    if (!popup) { window.location.assign(spec.loginUrl()); return; }
    const waiting = tr('Termine la connexion dans la fenêtre {name}.', { name });
    showStatus(waiting);
    const timer = window.setInterval(() => {
      if (!popup.closed) return;
      window.clearInterval(timer);
      // Fermée sans rien dire (abandon, ou message perdu) : l'état du serveur fait foi.
      void refresh().then(() => { if (status.textContent === waiting) showStatus(''); });
    }, 600);
  }
  /** La réponse de la fenêtre d'autorisation, par son lien avec celle-ci ou par le canal `mm-oauth`. */
  function onAuthorization(data: unknown) {
    if (data === `${id}-failed`) showStatus(tr('La connexion à {name} n’a pas abouti.', { name }));
    if (data !== `${id}-connected`) return;
    setConnected(true);
    announceConnection(id, true);
    options.log(`${name} : compte connecté`);
    void synchronize().catch((error) => showStatus(error instanceof Error ? error.message : tr('Synchronisation {name} impossible.', { name })));
  }
  window.addEventListener('message', (event) => {
    if (event.origin === window.location.origin) onAuthorization(event.data);
  });
  // La plateforme peut couper `window.opener` (Nolio le fait) : sa page de retour parle alors sur ce canal et attend l'accusé.
  const channel = new BroadcastChannel('mm-oauth');
  channel.addEventListener('message', (event) => {
    if (event.data !== `${id}-connected` && event.data !== `${id}-failed`) return;
    channel.postMessage(`${event.data}:ack`);
    onAuthorization(event.data);
  });
  async function synchronize() {
    showStatus(tr('Synchronisation des séances {name}…', { name }));
    const result = await options.syncWorkouts();
    options.onImported();
    errors.replaceChildren(...result.errors.map((message) => {
      const li = document.createElement('li');
      li.textContent = message;
      return li;
    }));
    errors.hidden = !result.errors.length;
    showStatus(summary(result));
    options.log(summary(result));
  }

  dialog.addEventListener('click', async (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
    const action = button?.dataset.act;
    if (!button || !action) return;
    if (action === 'close') { dialog.close(); return; }
    errors.hidden = true;
    errors.replaceChildren();
    if (action === 'connect') { login(); return; }
    button.disabled = true;
    try {
      if (action === 'disconnect') {
        const result = await spec.disconnect();
        announceConnection(id, false);
        const also = spec.onDisconnected?.();
        await refresh();
        const said = result.notified ? tr('Compte {name} déconnecté.', { name }) : tr('Compte {name} déconnecté ici ; retire aussi l’accès dans les réglages de {name2}.', { name, name2: name });
        showStatus(also ? `${said} ${also}` : said);
      } else if (action === 'sync') {
        await synchronize();
      }
    } catch (error) {
      showStatus(error instanceof Error ? error.message : tr('Opération {name} impossible.', { name }));
    } finally {
      button.disabled = false;
    }
  });
  window.addEventListener(`mm:${id}-open`, () => {
    showStatus('');
    errors.hidden = true;
    void refresh();
    if (!dialog.open) dialog.showModal();
  });
}
