import { tr } from '../../shared/i18n/tr';
import type { WorkoutSender } from '../../app/workout-send';
import type { Workout } from '../../domain/workout/model';

export interface PlatformSendSpec {
  /** Préfixe des classes et de l'évènement qui ouvre la fenêtre de connexion (`mm:<id>-open`). */
  id: 'intervals' | 'nolio';
  name: string;
  logo: string;
  sender: WorkoutSender;
  workout: () => Workout | undefined;
  /** Le bouton de l'éditeur. */
  button: HTMLElement;
  /** Le bouton, masqué au départ, ne se montre que si le serveur a l'application de la plateforme. */
  hideUntilConfigured?: boolean;
}

const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * « Envoyer à … » : la fenêtre qui place la séance ouverte dans l'éditeur au calendrier du cycliste chez une plateforme.
 * Elle montre d'abord ce qui change (pourcentages de FTP, messages), demande un jour, puis envoie. Si le compte n'est pas
 * relié, elle y mène plutôt que d'échouer. La conversion et l'envoi sont dans app/workout-send.ts.
 */
export function setupPlatformSend(spec: PlatformSendSpec): void {
  const { id, name, sender } = spec;
  const dialog = document.createElement('dialog');
  dialog.className = 'rider-dialog name-dialog';
  dialog.setAttribute('aria-labelledby', `${id}-send-title`);
  dialog.innerHTML = `
    <form class="rider-card name-card final-surge-card ${id}-card" method="dialog">
      <div class="fs-dialog-brand"><span class="${spec.logo}-logo ${spec.logo}-dialog-logo" aria-hidden="true"></span><span><span class="home-kicker">${tr('Dans ton calendrier')}</span><h2 id="${id}-send-title">${tr('Envoyer à {name}', { name })}</h2></span></div>
      <p class="note"><b class="${id}-send-name"></b></p>
      <div class="${id}-send-form">
        <label class="name-field ${id}-date"><span>${tr('Jour')}</span><input type="date" name="date" required></label>
        <ul class="fs-errors ${id}-notes" hidden></ul>
      </div>
      <div class="${id}-send-connect" hidden>
        <p class="note ${id}-connect-why"></p>
        <button type="button" data-act="connect">${tr('Connecter {name}', { name })}</button>
      </div>
      <p class="note fs-status" role="status" aria-live="polite"></p>
      <div class="row">
        <button type="button" class="secondary" data-act="close">${tr('Annuler')}</button>
        <button type="submit" data-act="send">${tr('Envoyer')}</button>
      </div>
    </form>`;
  document.body.append(dialog);
  const part = <T extends HTMLElement = HTMLElement>(selector: string) => dialog.querySelector<T>(selector)!;
  const form = part<HTMLFormElement>('form');
  const nameEl = part(`.${id}-send-name`);
  const fields = part(`.${id}-send-form`);
  const notes = part(`.${id}-notes`);
  const connect = part(`.${id}-send-connect`);
  const why = part(`.${id}-connect-why`);
  const status = part('.fs-status');
  const send = part<HTMLButtonElement>('[data-act="send"]');
  const close = part<HTMLButtonElement>('[data-act="close"]');
  const date = form.elements.namedItem('date') as HTMLInputElement;
  const say = (message: string) => { status.textContent = message; };
  let current: Workout | undefined;

  /** Ce que la fenêtre propose : envoyer, ou d'abord relier le compte. */
  function offer(state: 'ready' | 'connect' | 'message', message = '') {
    fields.hidden = state !== 'ready';
    connect.hidden = state !== 'connect';
    send.hidden = state !== 'ready';
    why.textContent = message;
    if (state === 'message') say(message);
  }

  async function open() {
    current = spec.workout();
    if (!current) return;
    nameEl.textContent = current.name;
    close.textContent = tr('Annuler');
    date.min = todayLocal();
    date.value = todayLocal();
    say('');
    notes.replaceChildren();
    notes.hidden = true;
    send.disabled = true;
    offer('ready');
    if (!dialog.open) dialog.showModal();

    const preview = sender.preview(current);
    if (!preview.ok) { offer('message', preview.message); return; }
    notes.replaceChildren(...preview.notes.map((n) => { const li = document.createElement('li'); li.textContent = n; return li; }));
    notes.hidden = !preview.notes.length;
    try {
      const state = await sender.status();
      if (!state.configured) offer('message', tr('{name} n’est pas encore activé sur ce serveur.', { name }));
      else if (!state.connected) offer('connect', tr('Relie d’abord ton compte {name} : tu ne le fais qu’une fois.', { name }));
      else send.disabled = false;
    } catch (error) {
      offer('message', error instanceof Error ? error.message : tr('{name} est indisponible pour l’instant.', { name }));
    }
  }

  dialog.addEventListener('click', (event) => {
    const action = (event.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.act;
    if (action === 'close') dialog.close();
    if (action === 'connect') { dialog.close(); window.dispatchEvent(new Event(`mm:${id}-open`)); }
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!current || send.disabled || !form.reportValidity()) return;
    send.disabled = true;
    say(tr('Envoi à {name}…', { name }));
    try {
      const sent = await sender.send(current, date.value);
      offer('message', tr('Envoyée pour le {date}. Elle apparaît dans ton calendrier {name}.', { date: sent.date, name }));
      close.textContent = tr('Fermer');
    } catch (error) {
      say(error instanceof Error ? error.message : tr('Envoi impossible.'));
      send.disabled = false;
    }
  });
  spec.button.addEventListener('click', () => void open());
  // Sans serveur ni compte, le bouton reste masqué : l'état est redemandé quand le compte est relié.
  if (spec.hideUntilConfigured) {
    const reveal = () => void sender.status().then((s) => { spec.button.hidden = !s.configured; }, () => {});
    reveal();
    window.addEventListener(`mm:${id}-changed`, reveal);
  }
}
