import type { IntervalsSender } from '../../app/intervals-send';
import type { Workout } from '../../domain/workout/model';

const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * « Envoyer à intervals.icu » : la fenêtre qui place la séance ouverte dans l'éditeur au calendrier intervals.icu du cycliste.
 * Elle montre d'abord ce qui change (pourcentages de FTP, messages), demande un jour, puis envoie. Si le compte n'est pas relié,
 * elle y mène plutôt que d'échouer. La conversion et l'envoi sont dans app/intervals-send.ts.
 */
export function setupIntervalsSend(options: { sender: IntervalsSender; workout: () => Workout | undefined; button: HTMLElement }): void {
  const { sender } = options;
  const dialog = document.createElement('dialog');
  dialog.className = 'rider-dialog name-dialog';
  dialog.setAttribute('aria-labelledby', 'intervals-send-title');
  dialog.innerHTML = `
    <form class="rider-card name-card final-surge-card intervals-card" method="dialog">
      <div class="fs-dialog-brand"><span class="icu-logo icu-dialog-logo" aria-hidden="true"></span><span><span class="home-kicker">Dans ton calendrier</span><h2 id="intervals-send-title">Envoyer à intervals.icu</h2></span></div>
      <p class="note"><b class="intervals-send-name"></b></p>
      <div class="intervals-send-form">
        <label class="name-field intervals-date"><span>Jour</span><input type="date" name="date" required></label>
        <ul class="fs-errors intervals-notes" hidden></ul>
      </div>
      <div class="intervals-send-connect" hidden>
        <p class="note intervals-connect-why"></p>
        <button type="button" data-act="connect">Connecter intervals.icu</button>
      </div>
      <p class="note fs-status" role="status" aria-live="polite"></p>
      <div class="row">
        <button type="button" class="secondary" data-act="close">Annuler</button>
        <button type="submit" data-act="send">Envoyer</button>
      </div>
    </form>`;
  document.body.append(dialog);
  const form = dialog.querySelector('form')!;
  const nameEl = dialog.querySelector<HTMLElement>('.intervals-send-name')!;
  const fields = dialog.querySelector<HTMLElement>('.intervals-send-form')!;
  const notes = dialog.querySelector<HTMLUListElement>('.intervals-notes')!;
  const connect = dialog.querySelector<HTMLElement>('.intervals-send-connect')!;
  const why = dialog.querySelector<HTMLElement>('.intervals-connect-why')!;
  const status = dialog.querySelector<HTMLElement>('.fs-status')!;
  const send = dialog.querySelector<HTMLButtonElement>('[data-act="send"]')!;
  const close = dialog.querySelector<HTMLButtonElement>('[data-act="close"]')!;
  const date = form.elements.namedItem('date') as HTMLInputElement;
  const say = (message: string) => { status.textContent = message; };
  let current: Workout | undefined;

  /** Ce que la fenêtre propose : envoyer, ou d'abord relier le compte intervals.icu. */
  function offer(state: 'ready' | 'connect' | 'message', message = '') {
    fields.hidden = state !== 'ready';
    connect.hidden = state !== 'connect';
    send.hidden = state !== 'ready';
    why.textContent = message;
    if (state === 'message') say(message);
  }

  async function open() {
    current = options.workout();
    if (!current) return;
    nameEl.textContent = current.name;
    close.textContent = 'Annuler';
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
      if (!state.configured) offer('message', 'intervals.icu n’est pas encore activé sur ce serveur.');
      else if (!state.connected) offer('connect', 'Relie d’abord ton compte intervals.icu avec ta clé d’API : tu ne le fais qu’une fois.');
      else send.disabled = false;
    } catch (error) {
      offer('message', error instanceof Error ? error.message : 'intervals.icu est indisponible pour l’instant.');
    }
  }

  dialog.addEventListener('click', (event) => {
    const action = (event.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.act;
    if (action === 'close') dialog.close();
    if (action === 'connect') { dialog.close(); window.dispatchEvent(new Event('mm:intervals-open')); }
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!current || send.disabled || !form.reportValidity()) return;
    send.disabled = true;
    say('Envoi à intervals.icu…');
    try {
      const sent = await sender.send(current, date.value);
      offer('message', `Envoyée pour le ${sent.date}. Elle apparaît dans ton calendrier intervals.icu.`);
      close.textContent = 'Fermer';
    } catch (error) {
      say(error instanceof Error ? error.message : 'Envoi impossible.');
      send.disabled = false;
    }
  });
  options.button.addEventListener('click', () => void open());
}
