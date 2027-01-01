import { tr, trn } from '../../shared/i18n/tr';
import './account.css';
import type { AccountSession } from '../../app/account-session';
import { loginUrl, type AccountState, type User } from '../../infra/net/account';
import type { WorldStatus } from '../../infra/net/world-client';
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
      return { text: others ? trn(others, 'En ligne · {n} autre coureur', 'En ligne · {n} autres coureurs') : tr('En ligne · seul pour l’instant'), tone: 'ok' };
    }
    case 'connecting':
      return { text: tr('Connexion…'), tone: 'busy' };
    case 'retrying':
      return { text: tr('Connexion perdue, nouvel essai…'), tone: 'busy' };
    case 'replaced':
      return { text: tr('Connecté sur un autre appareil'), tone: 'off' };
    case 'outdated':
      return { text: tr('Mise à jour : recharger la page'), tone: 'off' };
    case 'name-pending':
      return { text: tr('Nom à valider'), tone: 'off' };
    case 'signed-out':
      return { text: tr('Session expirée'), tone: 'off' };
    default:
      return { text: tr('Hors ligne'), tone: 'off' };
  }
}

export function setupAccount(o: {
  /** Les en-têtes `.home-top` des écrans plein écran : la pastille s'y ajoute, la même partout. */
  hosts: HTMLElement[];
  session: AccountSession;
  /** Remplit les lignes des services reliés ; chargé à la demande. */
  fill(menus: ParentNode[], menu: ParentNode, userId: string): Promise<void>;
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
  dialog.id = 'name-dialog';
  dialog.setAttribute('aria-labelledby', 'name-title');
  dialog.innerHTML = `
    <form method="dialog" class="rider-card name-card">
      <div>
        <span class="home-kicker">${tr('Ton nom sur la route')}</span>
        <h2 id="name-title">${tr('Comment les autres te voient')}</h2>
      </div>
      <label class="name-field">
        <span>${tr('Nom affiché')}</span>
        <input id="name-input" name="name" type="text" maxlength="${NAME_MAX}" autocomplete="nickname" required />
      </label>
      <div id="name-figure" hidden></div>
      <p class="note">${tr('Il s’affiche au-dessus de ton vélo et dans la liste des coureurs. Proposé d’après Strava : prénom et initiale. Rien d’autre de ton compte Strava n’est montré.')}</p>
      <p id="name-error" class="name-error" role="alert" hidden></p>
      <div class="row">
        <button type="button" class="secondary" id="name-later">${tr('Plus tard')}</button>
        <button type="submit" id="name-save">${tr('Valider')}</button>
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
      dialog.close('saved'); // le choix du personnage (composition/figure-offer-kit.ts) s'enregistre avec le nom
    } catch (err) {
      error.textContent =
        err instanceof Error && err.message === 'invalid_name'
          ? tr('Entre un nom de 1 à {NAME_MAX} caractères.', { NAME_MAX })
          : tr('Enregistrement impossible, réessaie dans un instant.');
      error.hidden = false;
    } finally {
      save.disabled = false;
    }
  });

  function openNameDialog(user: User) {
    input.value = user.displayName;
    error.hidden = true;
    dialog.returnValue = '';
    if (!dialog.open) dialog.showModal();
    input.select();
  }

  function renderOut(el: HTMLElement, s: Extract<AccountState, { kind: 'signed-out' }>) {
    el.className = 'account account-out';
    el.innerHTML = `
      <p class="account-pitch"><b>${tr('Rouler avec les autres')}</b><span>${tr('Sans compte : seul, export FIT')}</span></p>
      ${s.methods.strava ? `<a class="strava-connect" href="${loginUrl()}"><img src="/strava/connect-with-strava-orange.svg" alt="Connect with Strava" width="237" height="48" /></a>` : ''}
      ${s.methods.dev ? `<button type="button" class="secondary account-dev">${tr('Connexion de développement')}</button>` : ''}
      ${s.methods.demo && session.nativeLogin ? `<button type="button" class="secondary account-demo">${tr('Code de démonstration')}</button>` : ''}
      <p class="account-legal">${tr('En te connectant, tu acceptes')} <span class="account-legal-links"><a href="${LEGAL.terms}" target="_blank" rel="noopener">${tr('les conditions')}</a> · <a href="${LEGAL.privacy}" target="_blank" rel="noopener">${tr('la confidentialité')}</a></span></p>`;
    // Le chemin se décide au toucher (app/account-session.ts) : session système en coquille native, sinon app Strava ou page web.
    el.querySelector<HTMLAnchorElement>('.strava-connect')?.addEventListener('click', (e) => {
      if (session.nativeLogin) {
        e.preventDefault();
        void session.loginNative();
        return;
      }
      (e.currentTarget as HTMLAnchorElement).href = session.webLoginHref();
    });
    el.querySelector('.account-demo')?.addEventListener('click', async () => {
      const code = window.prompt(tr('Code de démonstration'));
      if (code && !(await session.demoLogin(code))) window.alert(tr('Code refusé.'));
    });
    el.querySelector('.account-dev')?.addEventListener('click', () => {
      const name = window.prompt(tr('Nom du coureur (connexion de développement)'), 'Tom L.');
      if (name) void session.devLogin(name);
    });
  }

  function renderIn(el: HTMLElement, user: User) {
    const online = user.nameConfirmed ? worldLine(world.status, world.population) : worldLine('name-pending', 0);
    // Le compte de démonstration reste hors de la salle : la ligne le dit plutôt que d'annoncer une connexion.
    const line = user.demo ? { text: tr('Compte de démonstration'), tone: 'off' as const } : online;
    el.className = 'account account-in';
    el.innerHTML = `
      <button type="button" class="account-chip" data-tone="${line.tone}" aria-haspopup="menu" aria-expanded="false" aria-label="${tr('Compte de {name}', { name: html(user.displayName) })}">
        <span class="account-avatar" aria-hidden="true">${html(initialOf(user.displayName))}</span>
        <span class="account-who"><b>${html(user.displayName)}</b><span class="account-status" data-tone="${line.tone}">${html(line.text)}</span></span>
        <svg class="account-caret" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg>
      </button>
      <div class="account-menu" role="menu" hidden>
        <button type="button" role="menuitem" data-act="name">${tr('Changer de nom')}</button>
        <button type="button" role="menuitem" class="account-menu-strava" data-act="strava" aria-label="${tr('Strava connecté : infos et déconnexion')}"><img class="menu-logo strava-mark" src="/strava/strava-logo-orange.svg" alt="" aria-hidden="true" width="88" height="17"><span>${tr('Strava connecté')}</span><svg class="menu-chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 3 7.5 6 4.5 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg></button>
        <button type="button" role="menuitem" class="account-menu-final-surge" data-act="final-surge"><img class="menu-logo fs-brand-mark" src="https://finalsurgelivestore.blob.core.windows.net/branding/fs.large.svg" alt="" aria-hidden="true"><span data-final-surge-label>Final Surge</span><svg class="menu-chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 3 7.5 6 4.5 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg></button>
        <button type="button" role="menuitem" class="account-menu-trainingpeaks" data-act="trainingpeaks"><span class="menu-logo tp-logo" aria-hidden="true"></span><span data-trainingpeaks-label>TrainingPeaks</span><svg class="menu-chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 3 7.5 6 4.5 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg></button>
        <button type="button" role="menuitem" class="account-menu-garmin" data-act="garmin" hidden><img class="menu-logo garmin-mark" src="/garmin/garmin-connect-tile.png" alt="" aria-hidden="true" width="22" height="22"><span data-garmin-label>Garmin Connect</span><svg class="menu-chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 3 7.5 6 4.5 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg></button>
        <button type="button" role="menuitem" class="account-menu-intervals" data-act="intervals" hidden><span class="menu-logo icu-logo" aria-hidden="true"></span><span data-intervals-label>intervals.icu</span><svg class="menu-chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 3 7.5 6 4.5 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg></button>
        <button type="button" role="menuitem" class="account-menu-nolio" data-act="nolio" hidden><span class="menu-logo nolio-logo" aria-hidden="true"></span><span data-nolio-label>Nolio</span><svg class="menu-chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 3 7.5 6 4.5 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg></button>
        <button type="button" role="menuitem" data-act="data">${tr('Mes données')}</button>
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
    // Les lignes des services suivent l'état réel chez chaque fournisseur, sans bloquer l'ouverture du menu.
    // Module indisponible : les lignes gardent le nom du service.
    void o.fill(slots, menu, user.id).then(() => { if (!menu.hidden) fit(); }, () => {});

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
