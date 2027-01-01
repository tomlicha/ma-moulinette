import { tr } from '../../shared/i18n/tr';
import './departure-pill.css';
import { finalCount, inviteText, pillText } from './online-model';

/** Une invitation laissée sans réponse s'efface après ce temps, en ms. */
const INVITE_MS = 20_000;
/** Le décompte se relit plus souvent que chaque seconde : le chiffre tombe à l'heure. */
const TICK_MS = 200;

// Gabarit statique : les noms des coureurs passent par textContent.
const TEMPLATE = `
<button id="group-pill" class="gd-pill" type="button" aria-haspopup="dialog" hidden><i class="gd-dot" aria-hidden="true"></i><span data-g="text"></span></button>
<div id="group-countdown" class="gd-count" role="timer" hidden><span>${tr('Départ dans')}</span><b data-g="count"></b></div>
<div id="group-invite" class="gd-invite" role="status" hidden><p data-g="invite"></p><button type="button" data-g="join">${tr('Rejoindre')}</button></div>
<div id="group-left" class="gd-invite" role="status" hidden><p data-g="left"></p><button type="button" data-g="ok">${tr('OK')}</button></div>`;

/**
 * Le départ du groupe, hors du panneau : la pastille « Départ 3:05 · 3 coureurs » sur l'accueil et la sortie, les dix dernières
 * secondes en grand, l'invitation d'un ami qui ouvre une séance, et le groupe perdu loin de la Sortie. Affiche et signale ;
 * chargé avec le reste du groupe.
 */
export function setupDeparturePill(host: HTMLElement, actions: { open(): void; join(id: string): void }, env: { serverNow(): number }) {
  host.innerHTML = TEMPLATE;
  const part = (key: string) => host.querySelector<HTMLElement>(`[data-g="${key}"]`)!;
  const pill = host.querySelector<HTMLButtonElement>('#group-pill')!;
  const countdown = host.querySelector<HTMLElement>('#group-countdown')!;
  const invitation = host.querySelector<HTMLElement>('#group-invite')!;
  const lost = host.querySelector<HTMLElement>('#group-left')!;

  let group: { t0: number; count: number } | undefined;
  let tick: ReturnType<typeof setInterval> | undefined;
  let invited: string | undefined;
  let expiry: ReturnType<typeof setTimeout> | undefined;

  function render() {
    const wait = group ? group.t0 - env.serverNow() : 0;
    const last = finalCount(wait);
    pill.hidden = wait <= 0 || last !== undefined;
    countdown.hidden = last === undefined;
    if (!pill.hidden) write(part('text'), pillText(wait, group!.count));
    if (last !== undefined) write(part('count'), String(last));
  }

  function hideInvite() {
    clearTimeout(expiry);
    invited = undefined;
    invitation.hidden = true;
  }

  pill.addEventListener('click', () => actions.open());
  part('ok').addEventListener('click', () => (lost.hidden = true));
  part('join').addEventListener('click', () => {
    const id = invited;
    hideInvite();
    if (id) actions.join(id);
  });

  return {
    /** Le groupe qu'on attend ; `undefined` : aucun, ou déjà parti. */
    setGroup(g: { t0: number; count: number } | undefined): void {
      group = g;
      if (!g) {
        clearInterval(tick);
        tick = undefined;
      } else {
        hideInvite();
        lost.hidden = true;
        tick ??= setInterval(render, TICK_MS);
      }
      render();
    },

    /** Un ami ouvre une séance. La plus récente remplace celle d'avant. */
    invite(i: { id: string; name: string; freeRide?: true }): void {
      hideInvite();
      if (!lost.hidden) return; // à la même place : on ne couvre pas un groupe perdu pas encore lu
      invited = i.id;
      part('invite').textContent = inviteText(i.name, i.freeRide);
      invitation.hidden = false;
      expiry = setTimeout(hideInvite, INVITE_MS);
    },

    hideInvite,

    /** On n'est plus dans le groupe : le message reste jusqu'à « OK ». */
    left(text: string): void {
      hideInvite();
      part('left').textContent = text;
      lost.hidden = false;
    },
  };
}

function write(e: HTMLElement, text: string) {
  if (e.textContent !== text) e.textContent = text;
}
