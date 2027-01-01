import { tr } from '../../shared/i18n/tr';
import type { GarminSender } from '../../app/garmin-send';
import type { Workout } from '../../domain/workout/model';

const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * « Envoyer à Garmin » : la fenêtre qui place la séance ouverte dans l'éditeur au calendrier Garmin Connect du cycliste.
 * Elle montre d'abord ce que Garmin changera (rampes en paliers, puissances en watts), demande une date, puis envoie.
 * Si le compte Garmin n'est pas relié, elle y mène plutôt que d'échouer. La conversion et l'envoi sont dans app/garmin-send.ts.
 */
export function setupGarminSend(options: { sender: GarminSender; workout: () => Workout | undefined; button: HTMLElement }): void {
  const { sender } = options;
  const dialog = document.createElement('dialog');
  dialog.className = 'rider-dialog name-dialog';
  dialog.setAttribute('aria-labelledby', 'garmin-send-title');
  dialog.innerHTML = `
    <form class="rider-card name-card final-surge-card garmin-card" method="dialog">
      <div class="fs-dialog-brand"><img class="garmin-tile" src="/garmin/garmin-connect-tile.png" alt="" width="48" height="48"><span><span class="home-kicker">${tr('Vers ta montre ou ton compteur')}</span><h2 id="garmin-send-title">${tr('Envoyer à Garmin Connect™')}</h2></span></div>
      <p class="note"><b class="garmin-send-name"></b></p>
      <div class="garmin-send-form">
        <label class="name-field fs-erg-choice"><span><input type="checkbox" name="plan" checked> ${tr('Placer dans mon calendrier Garmin')}</span></label>
        <label class="name-field garmin-date"><span>${tr('Jour')}</span><input type="date" name="date" required></label>
        <ul class="fs-errors garmin-notes" hidden></ul>
      </div>
      <div class="garmin-send-connect" hidden>
        <p class="note garmin-connect-why"></p>
        <button type="button" data-act="connect">${tr('Connecter Garmin Connect')}</button>
      </div>
      <p class="note fs-status" role="status" aria-live="polite"></p>
      <div class="row">
        <button type="button" class="secondary" data-act="close">${tr('Annuler')}</button>
        <button type="submit" data-act="send">${tr('Envoyer')}</button>
      </div>
    </form>`;
  document.body.append(dialog);
  const form = dialog.querySelector('form')!;
  const nameEl = dialog.querySelector<HTMLElement>('.garmin-send-name')!;
  const fields = dialog.querySelector<HTMLElement>('.garmin-send-form')!;
  const notes = dialog.querySelector<HTMLUListElement>('.garmin-notes')!;
  const connect = dialog.querySelector<HTMLElement>('.garmin-send-connect')!;
  const why = dialog.querySelector<HTMLElement>('.garmin-connect-why')!;
  const status = dialog.querySelector<HTMLElement>('.fs-status')!;
  const send = dialog.querySelector<HTMLButtonElement>('[data-act="send"]')!;
  const close = dialog.querySelector<HTMLButtonElement>('[data-act="close"]')!;
  const plan = form.elements.namedItem('plan') as HTMLInputElement;
  const date = form.elements.namedItem('date') as HTMLInputElement;
  const say = (message: string) => { status.textContent = message; };
  let current: Workout | undefined;

  /** Ce que la fenêtre propose : envoyer, ou d'abord relier (ou autoriser) le compte Garmin. */
  function offer(state: 'ready' | 'connect' | 'message', message = '') {
    fields.hidden = state !== 'ready';
    connect.hidden = state !== 'connect';
    send.hidden = state !== 'ready';
    why.textContent = message;
    if (state === 'message') say(message);
  }

  plan.addEventListener('change', () => { date.disabled = !plan.checked; date.required = plan.checked; });

  async function open() {
    current = options.workout();
    if (!current) return;
    nameEl.textContent = current.name;
    close.textContent = tr('Annuler');
    plan.checked = true;
    date.disabled = false;
    date.required = true;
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
      if (!state.configured) offer('message', tr('Garmin Connect n’est pas encore activé sur ce serveur.'));
      else if (!state.connected) offer('connect', tr('Relie d’abord ton compte Garmin Connect : tu ne le fais qu’une fois.'));
      else if (!state.canSend) offer('connect', tr('Garmin n’a pas autorisé l’import de séances. Reconnecte ton compte et laisse cette autorisation activée.'));
      else send.disabled = false;
    } catch (error) {
      offer('message', error instanceof Error ? error.message : tr('Garmin Connect est indisponible pour l’instant.'));
    }
  }

  dialog.addEventListener('click', (event) => {
    const action = (event.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.act;
    if (action === 'close') dialog.close();
    if (action === 'connect') { dialog.close(); window.dispatchEvent(new Event('mm:garmin-open')); }
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!current || send.disabled || !form.reportValidity()) return;
    send.disabled = true;
    say(tr('Envoi à Garmin Connect…'));
    try {
      const sent = await sender.send(current, plan.checked ? date.value : undefined);
      offer('message', sent.date
        ? tr('Envoyée pour le {date}. Elle arrive sur ta montre à la prochaine synchronisation de Garmin Connect.', { date: sent.date })
        : tr('Envoyée dans tes séances Garmin Connect. Elle arrive sur ta montre à sa prochaine synchronisation.'));
      close.textContent = tr('Fermer');
    } catch (error) {
      say(error instanceof Error ? error.message : tr('Envoi impossible.'));
      send.disabled = false;
    }
  });
  options.button.addEventListener('click', () => void open());
}
