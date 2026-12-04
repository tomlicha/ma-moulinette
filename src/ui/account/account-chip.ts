import './account.css';
import type { AccountSession } from '../../app/account-session';
import { loginUrl, type AccountState, type User } from '../../infra/net/account';
import type { WorldStatus } from '../../infra/net/world-client';
import { finalSurgeStatus } from '../../infra/net/final-surge';
import { trainingPeaksStatus } from '../../infra/net/trainingpeaks';
import { garminStatus } from '../../infra/net/garmin';
import { intervalsStatus } from '../../infra/net/intervals-status';
import { nolioStatus } from '../../infra/net/nolio-status';
import { onConnectionChange, type IntegrationId } from './integration-events';
import { LEGAL } from './legal-links';

/**
 * Compte du joueur, en haut à droite des écrans plein écran (Accueil, Appareils, Séances), en face de la marque.
 * - Sans compte : le bouton officiel « Connect with Strava » et une ligne qui dit ce qu'on gagne, et ce qu'on garde sans
 *   compte (rouler seul, exporter le FIT). Aucune obligation : l'application marche entièrement sans.
 * - Connecté : une pastille avec l'initiale, le nom montré aux autres et l'état en ligne ; elle ouvre un petit menu
 *   (changer de nom, Strava, Final Surge : chaque service ouvre sa fenêtre, avec sa déconnexion ; « Mes données »).
 * - Sans serveur de comptes : rien du tout.
 * L'état et les gestes du compte sont dans app/account-session.ts : cet écran les affiche et lui signale les gestes.
 * Spécification : docs/design/compte.md.
 */
export interface AccountUi {
  /** État de la salle temps réel et nombre de coureurs, pour la ligne d'état de la pastille. */
  setWorld(status: WorldStatus, population: number): void;
}

const NAME_MAX = 32;
const initialOf = (name: string) => [...name.trim()][0]?.toUpperCase() ?? '?';

const html = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function worldLine(status: WorldStatus, population: number): { text: string; tone: 'ok' | 'busy' | 'off' } {
  switch (status) {
    case 'online': {
      const others = Math.max(0, population - 1);
      return { text: others ? `En ligne · ${others} autre${others > 1 ? 's' : ''} coureur${others > 1 ? 's' : ''}` : 'En ligne · seul pour l’instant', tone: 'ok' };
    }
    case 'connecting':
      return { text: 'Connexion…', tone: 'busy' };
    case 'retrying':
      return { text: 'Connexion perdue, nouvel essai…', tone: 'busy' };
    case 'replaced':
      return { text: 'Connecté sur un autre appareil', tone: 'off' };
    case 'outdated':
      return { text: 'Mise à jour : recharger la page', tone: 'off' };
    case 'name-pending':
      return { text: 'Nom à valider', tone: 'off' };
    case 'signed-out':
      return { text: 'Session expirée', tone: 'off' };
    default:
      return { text: 'Hors ligne', tone: 'off' };
  }
}

/** `configured: false` : le serveur n'a pas les clés du service, sa ligne n'a pas lieu d'être dans le menu. */
interface Integration { id: IntegrationId; name: string; status: () => Promise<{ connected: boolean; configured?: boolean }> }
const INTEGRATIONS: Integration[] = [
  { id: 'final-surge', name: 'Final Surge', status: finalSurgeStatus },
  { id: 'trainingpeaks', name: 'TrainingPeaks', status: trainingPeaksStatus },
  { id: 'garmin', name: 'Garmin Connect', status: garminStatus },
  { id: 'intervals', name: 'intervals.icu', status: intervalsStatus },
  { id: 'nolio', name: 'Nolio', status: nolioStatus },
];

/** Ligne du menu d'une intégration : « Connecter X » ou « X connecté », en vert quand le compte est relié. */
function showConnection(root: ParentNode, integration: Integration, connected: boolean, configured = true): void {
  const action = root.querySelector<HTMLButtonElement>(`[data-act="${integration.id}"]`);
  const label = action?.querySelector<HTMLElement>(`[data-${integration.id}-label]`);
  if (!action || !label || !action.isConnected) return;
  action.hidden = !configured && !connected;
  label.textContent = connected ? `${integration.name} connecté` : `Connecter ${integration.name}`;
  action.classList.toggle('is-connected', connected);
  action.setAttribute('aria-label', connected ? `Gérer ${integration.name}, compte connecté` : `Connecter ${integration.name}`);
}

export function setupAccount(o: {
  /** Les en-têtes `.home-top` des écrans plein écran : la pastille s'y ajoute, la même partout. */
  hosts: HTMLElement[];
  session: AccountSession;
}): AccountUi {
  const { session } = o;
  let world: { status: WorldStatus; population: number } = { status: 'offline', population: 0 };

  const slots = o.hosts.map((host) => {
    const el = document.createElement('div');
    el.className = 'account';
    el.hidden = true;
    host.append(el);
    return el;
  });

  const dialog = document.createElement('dialog');
  dialog.className = 'rider-dialog name-dialog';
  dialog.setAttribute('aria-labelledby', 'name-title');
  dialog.innerHTML = `
    <form method="dialog" class="rider-card name-card">
      <div>
        <span class="home-kicker">Ton nom sur la route</span>
        <h2 id="name-title">Comment les autres te voient</h2>
      </div>
      <label class="name-field">
        <span>Nom affiché</span>
        <input id="name-input" name="name" type="text" maxlength="${NAME_MAX}" autocomplete="nickname" required />
      </label>
      <p class="note">Il s’affiche au-dessus de ton vélo et dans la liste des coureurs. Proposé d’après Strava : prénom et initiale. Rien d’autre de ton compte Strava n’est montré.</p>
      <p id="name-error" class="name-error" role="alert" hidden></p>
      <div class="row">
        <button type="button" class="secondary" id="name-later">Plus tard</button>
        <button type="submit" id="name-save">Valider</button>
      </div>
    </form>`;
  document.body.append(dialog);


  const input = dialog.querySelector<HTMLInputElement>('#name-input')!;
  const error = dialog.querySelector<HTMLElement>('#name-error')!;
  const save = dialog.querySelector<HTMLButtonElement>('#name-save')!;
  dialog.querySelector('#name-later')!.addEventListener('click', () => dialog.close());
  dialog.querySelector('form')!.addEventListener('submit', async (e) => {
    e.preventDefault();
    error.hidden = true;
    save.disabled = true;
    try {
      await session.saveName(input.value);
      dialog.close();
    } catch (err) {
      error.textContent =
        err instanceof Error && err.message === 'invalid_name'
          ? `Entre un nom de 1 à ${NAME_MAX} caractères.`
          : 'Enregistrement impossible, réessaie dans un instant.';
      error.hidden = false;
    } finally {
      save.disabled = false;
    }
  });

  function openNameDialog(user: User) {
    input.value = user.displayName;
    error.hidden = true;
    if (!dialog.open) dialog.showModal();
    input.select();
  }

  function renderOut(el: HTMLElement, s: Extract<AccountState, { kind: 'signed-out' }>) {
    el.className = 'account account-out';
    el.innerHTML = `
      <p class="account-pitch"><b>Rouler avec les autres</b><span>Sans compte : seul, export FIT</span></p>
      ${s.methods.strava ? `<a class="strava-connect" href="${loginUrl()}"><img src="/strava/connect-with-strava-orange.svg" alt="Connect with Strava" width="237" height="48" /></a>` : ''}
      ${s.methods.dev ? `<button type="button" class="secondary account-dev">Connexion de développement</button>` : ''}
      <p class="account-legal">En te connectant, tu acceptes <a href="${LEGAL.terms}" target="_blank" rel="noopener">les conditions</a> · <a href="${LEGAL.privacy}" target="_blank" rel="noopener">la confidentialité</a></p>`;
    // Le chemin se décide au toucher (app/account-session.ts) : session système en coquille native, sinon app Strava ou page web.
    el.querySelector<HTMLAnchorElement>('.strava-connect')?.addEventListener('click', (e) => {
      if (session.nativeLogin) {
        e.preventDefault();
        void session.loginNative();
        return;
      }
      (e.currentTarget as HTMLAnchorElement).href = session.webLoginHref();
    });
    el.querySelector('.account-dev')?.addEventListener('click', () => {
      const name = window.prompt('Nom du coureur (connexion de développement)', 'Tom L.');
      if (name) void session.devLogin(name);
    });
  }

  function renderIn(el: HTMLElement, user: User) {
    const line = user.nameConfirmed ? worldLine(world.status, world.population) : worldLine('name-pending', 0);
    el.className = 'account account-in';
    el.innerHTML = `
      <button type="button" class="account-chip" data-tone="${line.tone}" aria-haspopup="menu" aria-expanded="false" aria-label="Compte de ${html(user.displayName)}">
        <span class="account-avatar" aria-hidden="true">${html(initialOf(user.displayName))}</span>
        <span class="account-who"><b>${html(user.displayName)}</b><span class="account-status" data-tone="${line.tone}">${html(line.text)}</span></span>
        <svg class="account-caret" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg>
      </button>
      <div class="account-menu" role="menu" hidden>
        <button type="button" role="menuitem" data-act="name">Changer de nom</button>
        <button type="button" role="menuitem" class="account-menu-strava" data-act="strava" aria-label="Strava connecté : infos et déconnexion"><img class="menu-logo strava-mark" src="/strava/strava-logo-orange.svg" alt="" aria-hidden="true" width="88" height="17"><span>Strava connecté</span><svg class="menu-chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 3 7.5 6 4.5 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg></button>
        <button type="button" role="menuitem" class="account-menu-final-surge" data-act="final-surge"><img class="menu-logo fs-brand-mark" src="https://finalsurgelivestore.blob.core.windows.net/branding/fs.large.svg" alt="" aria-hidden="true"><span data-final-surge-label>Connecter Final Surge</span><svg class="menu-chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 3 7.5 6 4.5 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg></button>
        <button type="button" role="menuitem" class="account-menu-trainingpeaks" data-act="trainingpeaks"><span class="menu-logo tp-logo" aria-hidden="true"></span><span data-trainingpeaks-label>Connecter TrainingPeaks</span><svg class="menu-chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 3 7.5 6 4.5 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg></button>
        <button type="button" role="menuitem" class="account-menu-garmin" data-act="garmin" hidden><img class="menu-logo garmin-mark" src="/garmin/garmin-connect-tile.png" alt="" aria-hidden="true" width="22" height="22"><span data-garmin-label>Connecter Garmin Connect</span><svg class="menu-chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 3 7.5 6 4.5 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg></button>
        <button type="button" role="menuitem" class="account-menu-intervals" data-act="intervals" hidden><span class="menu-logo icu-logo" aria-hidden="true"></span><span data-intervals-label>Connecter intervals.icu</span><svg class="menu-chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 3 7.5 6 4.5 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg></button>
        <button type="button" role="menuitem" data-act="data">Mes données</button>
        <button type="button" role="menuitem" class="account-menu-nolio" data-act="nolio" hidden><span class="menu-logo nolio-logo" aria-hidden="true"></span><span data-nolio-label>Connecter Nolio</span><svg class="menu-chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 3 7.5 6 4.5 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg></button>
        <p class="account-note">Compatible with Strava</p>
      </div>`;
    const chip = el.querySelector<HTMLButtonElement>('.account-chip')!;
    const menu = el.querySelector<HTMLElement>('.account-menu')!;
    /** Le menu a de plus en plus de lignes : sur un écran bas (téléphone couché), il ne doit jamais sortir de l'écran, il défile. */
    const fit = () => {
      menu.style.maxHeight = '';
      menu.style.overflowY = '';
      const r = menu.getBoundingClientRect();
      const margin = 8;
      const room = r.top < margin ? r.bottom - margin : r.bottom > innerHeight - margin ? innerHeight - margin - r.top : 0;
      if (room > 0 && room < r.height) { menu.style.maxHeight = `${Math.floor(room)}px`; menu.style.overflowY = 'auto'; }
    };
    const toggle = (open: boolean) => {
      menu.hidden = !open;
      if (open) fit();
      chip.setAttribute('aria-expanded', String(open));
      if (open) menu.querySelector('button')?.focus();
    };
    chip.addEventListener('click', () => (user.nameConfirmed ? toggle(menu.hidden) : openNameDialog(user)));
    // Safari (iPad, iPhone, Mac) ne donne pas le focus à un bouton touché : `relatedTarget` y est toujours nul, et un
    // `focusout` qui fermerait le menu le masquerait AVANT que le clic n'arrive (rien ne se passait sur « Connecter »).
    // Le focus qui part ailleurs (Tab) ferme donc le menu seulement s'il atterrit sur un autre élément ; le toucher en
    // dehors est géré par `closeOutside`.
    el.addEventListener('focusout', (e) => {
      const next = e.relatedTarget as Node | null;
      if (next && !el.contains(next)) toggle(false);
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !menu.hidden) {
        toggle(false);
        chip.focus();
      }
    });
    // Le libellé de chaque intégration reflète l'état réel du compte chez le fournisseur, sans bloquer l'ouverture du menu.
    for (const integration of INTEGRATIONS) {
      integration.status().then(({ connected, configured }) => { showConnection(menu, integration, connected, configured); if (!menu.hidden) fit(); })
        .catch(() => { /* Le dialogue affiche l'état de service si l'API est indisponible. */ });
    }

    menu.addEventListener('click', async (e) => {
      const act = (e.target as HTMLElement).closest('button')?.dataset.act;
      toggle(false);
      if (act === 'name') openNameDialog(user);
      if (act === 'final-surge') window.dispatchEvent(new Event('mm:final-surge-open'));
      if (act === 'trainingpeaks') window.dispatchEvent(new Event('mm:trainingpeaks-open'));
      if (act === 'garmin') window.dispatchEvent(new Event('mm:garmin-open'));
      if (act === 'intervals') window.dispatchEvent(new Event('mm:intervals-open'));
      if (act === 'nolio') window.dispatchEvent(new Event('mm:nolio-open'));
      if (act === 'strava') window.dispatchEvent(new Event('mm:strava-open'));
      if (act === 'data') window.dispatchEvent(new Event('mm:data-open'));
    });
  }

  function render() {
    const state = session.state;
    for (const el of slots) {
      el.hidden = state.kind === 'unavailable';
      if (state.kind === 'signed-out') renderOut(el, state);
      else if (state.kind === 'signed-in') renderIn(el, state.user);
      else el.innerHTML = '';
    }
  }

  // Une fenêtre d'intégration vient de connecter ou de déconnecter un compte : la ligne du menu suit, dans chaque hôte.
  for (const integration of INTEGRATIONS) {
    onConnectionChange(integration.id, (connected) => { for (const el of slots) showConnection(el, integration, connected); });
  }

  // Un toucher hors du compte referme son menu (le focus ne le fait plus, voir `focusout` plus haut).
  const closeOutside = (e: Event) => {
    for (const el of slots) {
      if (el.contains(e.target as Node | null)) continue;
      const menu = el.querySelector<HTMLElement>('.account-menu');
      if (!menu || menu.hidden) continue;
      menu.hidden = true;
      el.querySelector('.account-chip')?.setAttribute('aria-expanded', 'false');
    }
  };
  document.addEventListener('pointerdown', closeOutside);

  session.on('changed', render);
  session.on('firstSignIn', openNameDialog);

  return {
    setWorld(status, population) {
      if (status === world.status && population === world.population) return;
      world = { status, population };
      const state = session.state;
      if (state.kind !== 'signed-in' || !state.user.nameConfirmed) return;
      const line = worldLine(status, population);
      for (const el of slots) {
        const s = el.querySelector<HTMLElement>('.account-status');
        if (!s) continue;
        s.textContent = line.text;
        s.dataset.tone = line.tone;
        el.querySelector<HTMLElement>('.account-chip')!.dataset.tone = line.tone;
      }
    },
  };
}
