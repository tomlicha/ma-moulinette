import { tr } from '../../shared/i18n/tr';
import './figure-choice.css';
import type { Figure } from '../../shared/figure';
import { figureChoices } from '../shared/figure-choices';

/**
 * Le choix du personnage proposé d'après Strava (docs/design/compte.md) : deux vignettes dans la fenêtre du nom, ou une
 * petite fenêtre pour les comptes déjà ouverts. La Vue montre et rend le geste ; la règle est dans app/figure-offer.ts.
 * Les portraits arrivent après (rendus en 3D) : une pastille crème les attend.
 */
export interface FigureChoice {
  readonly value: Figure;
  portrait(figure: Figure, url: string): void;
}

const img = (figure: Figure) => {
  const i = document.createElement('img');
  i.alt = '';
  i.dataset.figure = figure;
  i.width = i.height = 128;
  return i;
};

const setPortrait = (root: ParentNode) => (figure: Figure, url: string) => {
  const i = root.querySelector<HTMLImageElement>(`img[data-figure="${figure}"]`);
  if (i) i.src = url;
};

/** Le choix dans la fenêtre du nom, `initial` enfoncé ; `suggested` : proposé d'après Strava. */
export function mountFigureChoice(host: HTMLElement, initial: Figure, suggested: boolean): FigureChoice {
  let value = initial;
  host.className = 'figure-choice';
  const title = document.createElement('b');
  title.textContent = tr('Ton personnage');
  const options = document.createElement('div');
  options.className = 'fc-options';
  options.setAttribute('role', 'group');
  options.setAttribute('aria-label', tr('Ton personnage'));
  const buttons = figureChoices(initial).map(({ figure, label, pressed }) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'fc-option';
    b.dataset.figure = figure;
    b.setAttribute('aria-pressed', String(pressed));
    const span = document.createElement('span');
    span.textContent = label;
    b.append(img(figure), span);
    b.addEventListener('click', () => {
      value = figure;
      for (const o of buttons) o.setAttribute('aria-pressed', String(o === b));
    });
    return b;
  });
  options.append(...buttons);
  const note = document.createElement('small');
  note.textContent = suggested ? tr('Proposé d’après ton profil Strava. Il se change au vestiaire.') : tr('Il se change au vestiaire.');
  host.replaceChildren(title, options, note);
  host.hidden = false;
  return {
    get value() {
      return value;
    },
    portrait: setPortrait(host),
  };
}

/**
 * Compte déjà ouvert : « Une cycliste au départ ? ». Rend `f` (« Essayer »), `m` (« Garder le mien »), ou `undefined`
 * si la fenêtre est fermée sans réponse (la question reviendra).
 */
export function askFigure(): { answer: Promise<Figure | undefined>; portrait: FigureChoice['portrait'] } {
  const dialog = document.createElement('dialog');
  dialog.className = 'rider-dialog name-dialog figure-dialog';
  dialog.setAttribute('aria-labelledby', 'figure-title');
  dialog.innerHTML = `
    <form method="dialog" class="rider-card name-card">
      <div>
        <span class="home-kicker">${tr('Ton personnage')}</span>
        <h2 id="figure-title">${tr('Une cycliste au départ ?')}</h2>
      </div>
      <div class="fc-pair">
        <figure data-c="m"><figcaption>${tr('Le tien')}</figcaption></figure>
        <figure data-c="f"><figcaption>${tr('Le nouveau')}</figcaption></figure>
      </div>
      <p class="note">${tr('Proposé d’après ton profil Strava. Tu peux en changer à tout moment au vestiaire.')}</p>
      <div class="row">
        <button type="submit" class="secondary" value="m">${tr('Garder le mien')}</button>
        <button type="submit" value="f" autofocus>${tr('Essayer')}</button>
      </div>
    </form>`;
  for (const figure of ['m', 'f'] as const) dialog.querySelector(`[data-c="${figure}"]`)!.prepend(img(figure));
  document.body.append(dialog);
  const answer = new Promise<Figure | undefined>((resolve) =>
    dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'f' || dialog.returnValue === 'm' ? dialog.returnValue : undefined);
      dialog.remove();
    }),
  );
  dialog.showModal();
  return { answer, portrait: setPortrait(dialog) };
}
