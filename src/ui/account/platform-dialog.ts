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
      <div class="fs-dialog-brand"><span class="${spec.logo}-logo ${spec.logo}-dialog-logo" aria-hidden="true"></span><span><span class="home-kicker">Séances et sorties</span><h2 id="${id}-title">${name}</h2></span></div>
      <p class="note">${spec.intro}</p>
      <div class="fs-credentials">
        <button type="button" class="fs-connect-button" data-act="connect"><span>Connecter ${name}</span></button>
        <p class="note">${spec.help}</p>
      </div>
      <div class="fs-connected" hidden>
        <p class="note">Compte ${name} connecté.</p>
        <label class="name-field fs-erg-choice"><span><input type="checkbox" name="ergMode" checked> Mode ERG : utiliser le milieu de chaque plage de puissance</span></label>
        <p class="note">Désactive cette option pour conserver les plages complètes (minimum–maximum) comme cibles.</p>
        <button type="button" data-act="sync">Synchroniser maintenant</button>
        <button type="button" class="secondary" data-act="disconnect">Déconnecter ${name}</button>
        ${spec.disconnectNote ? `<p class="note">${spec.disconnectNote}</p>` : ''}
      </div>
      <p class="note fs-status" role="status" aria-live="polite"></p>
      <ul class="fs-errors" hidden></ul>
      <div class="row"><button type="button" class="secondary" data-act="close">Fermer</button></div>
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

  const summary = (r: ProviderSyncResult) => `${name} : ${r.created} créée(s), ${r.updated} mise(s) à jour, ${r.unchanged} inchangée(s), ${r.skipped} ignorée(s).`;
  const showStatus = (message: string) => { status.textContent = message; };
  const setConnected = (value: boolean) => { credentials.hidden = value; connected.hidden = !value; };
  async function refresh() {
    try {
      const state = await spec.status();
      if (!state.configured) { setConnected(false); showStatus(`${name} n’est pas encore activé sur ce serveur.`); return; }
      setConnected(state.connected);
      announceConnection(id, state.connected);
    } catch { setConnected(false); showStatus(`Service ${name} indisponible.`); }
  }
  /** Ouvre l'autorisation chez la plateforme dans une fenêtre, à ouvrir dans le geste du toucher (sinon le navigateur la bloque). */
  function login() {
    const popup = window.open(spec.loginUrl(), `${id}-login`, 'popup,width=520,height=720');
    if (!popup) { window.location.assign(spec.loginUrl()); return; }
    showStatus(`Termine la connexion dans la fenêtre ${name}.`);
    const timer = window.setInterval(() => {
      if (!popup.closed) return;
      window.clearInterval(timer);
      // Fermée sans rien dire (abandon, ou message perdu) : l'état du serveur fait foi.
      void refresh().then(() => { if (status.textContent?.startsWith('Termine')) showStatus(''); });
    }, 600);
  }
  /** La réponse de la fenêtre d'autorisation, par son lien avec celle-ci ou par le canal `mm-oauth`. */
  function onAuthorization(data: unknown) {
    if (data === `${id}-failed`) showStatus(`La connexion à ${name} n’a pas abouti.`);
    if (data !== `${id}-connected`) return;
    setConnected(true);
    announceConnection(id, true);
    options.log(`${name} : compte connecté`);
    void synchronize().catch((error) => showStatus(error instanceof Error ? error.message : `Synchronisation ${name} impossible.`));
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
    showStatus(`Synchronisation des séances ${name}…`);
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
        const said = result.notified ? `Compte ${name} déconnecté.` : `Compte ${name} déconnecté ici ; retire aussi l’accès dans les réglages de ${name}.`;
        showStatus(also ? `${said} ${also}` : said);
      } else if (action === 'sync') {
        await synchronize();
      }
    } catch (error) {
      showStatus(error instanceof Error ? error.message : `Opération ${name} impossible.`);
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
