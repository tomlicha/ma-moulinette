import { tr } from '../../shared/i18n/tr';
import type { PlanDraft } from '../../app/wall-plan';
import type { EventVisibility } from '../../shared/protocol/events';

/** La barre de « Proposer une sortie » : Quand, Quoi, Où, Avec, puis « Afficher ». Elle affiche et signale. */

export interface PlanBarState {
  draft: PlanDraft;
  days: readonly { value: string; label: string }[];
  workouts: readonly { value: string; label: string }[];
  courses: readonly { id: string; name: string }[];
  /** « Dans 5 min » : il n'y a pas d'heure à donner. */
  soon: boolean;
  /** Au-dessus du mur : comment on roulera, ou pourquoi la sortie n'est pas prise. */
  hint: string;
  error?: string | undefined;
  sending: boolean;
}

interface Actions {
  set(patch: Partial<PlanDraft>): void;
  send(): void;
  back(): void;
}

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string) => {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
};

const WITH = [
  { value: 'all', label: tr('Tout le monde') },
  { value: 'friends', label: tr('Mes amis') },
];

export class PlanBarView {
  private readonly bar = make('form', 'wall-bar wall-plan');
  private readonly hint = make('p', 'wall-hint');
  private readonly back = make('button', 'wall-btn wall-back');
  private readonly send = make('button', 'wall-btn wall-btn-main');
  private readonly day = make('select', 'wall-input');
  private readonly time = make('input', 'wall-input wall-time');
  private readonly workout = make('select', 'wall-input');
  private readonly course = make('select', 'wall-input');
  private readonly visibility = make('select', 'wall-input');
  private readonly filled = new Map<HTMLSelectElement, string>();
  /** La dernière valeur du brouillon écrite dans chaque case. */
  private readonly written = new Map<HTMLSelectElement | HTMLInputElement, string>();

  constructor(
    private readonly host: HTMLElement,
    actions: Actions,
  ) {
    host.classList.add('wall-form');
    host.hidden = this.bar.hidden = true;
    this.back.type = 'button';
    this.back.dataset.act = 'back';
    this.back.textContent = '‹';
    this.back.setAttribute('aria-label', tr('Retour aux sorties'));
    this.back.addEventListener('click', () => actions.back());
    this.send.type = 'submit';
    this.send.dataset.act = 'send';
    this.bar.noValidate = true;
    this.bar.setAttribute('aria-label', tr('Proposer une sortie'));
    this.bar.addEventListener('submit', (e) => {
      e.preventDefault();
      actions.send();
    });
    this.time.type = 'time';
    this.hint.setAttribute('role', 'status');
    this.day.setAttribute('aria-label', tr('Jour'));
    this.time.setAttribute('aria-label', tr('Heure'));
    this.workout.setAttribute('aria-label', tr('Quoi'));
    this.course.setAttribute('aria-label', tr('Où'));
    this.visibility.setAttribute('aria-label', tr('Avec'));
    this.fill(this.visibility, WITH);
    const controls: [HTMLSelectElement | HTMLInputElement, keyof PlanDraft][] = [
      [this.day, 'date'],
      [this.time, 'time'],
      [this.workout, 'workoutValue'],
      [this.course, 'courseId'],
      [this.visibility, 'visibility'],
    ];
    for (const [control, key] of controls) control.addEventListener('change', () => actions.set({ [key]: control.value as EventVisibility }));
    const withWhom = this.field(tr('Avec'), this.visibility);
    withWhom.classList.add('wall-with');
    this.bar.append(this.back, this.field(tr('Quand'), this.day, this.time), this.field(tr('Quoi'), this.workout), this.field(tr('Où'), this.course), withWhom, this.send);
    host.replaceChildren(this.hint, this.bar);
  }

  /** `undefined` : on ne propose pas. */
  render(s: PlanBarState | undefined): void {
    // La barre aussi : comme les deux autres, une barre qu'on ne montre pas porte `hidden` elle-même.
    this.host.hidden = this.bar.hidden = !s;
    if (!s) return this.written.clear();
    this.fill(this.day, s.days);
    this.fill(this.workout, s.workouts);
    this.fill(this.course, s.courses.map((c) => ({ value: c.id, label: c.name })));
    // Une case n'est réécrite que si le brouillon change : une saisie en cours (une heure à moitié tapée) reste.
    const values: [HTMLSelectElement | HTMLInputElement, string][] = [
      [this.day, s.draft.date],
      [this.time, s.draft.time],
      [this.workout, s.draft.workoutValue],
      [this.course, s.draft.courseId],
      [this.visibility, s.draft.visibility],
    ];
    for (const [control, value] of values) {
      if (this.written.get(control) === value) continue;
      this.written.set(control, value);
      if (control.value !== value) control.value = value;
    }
    this.time.hidden = s.soon;
    const hint = s.error ?? s.hint;
    if (this.hint.textContent !== hint) this.hint.textContent = hint;
    this.hint.classList.toggle('wall-hint-error', s.error !== undefined);
    const label = s.sending ? tr('Envoi…') : tr('Afficher');
    if (this.send.textContent !== label) this.send.textContent = label;
    this.send.setAttribute('aria-disabled', String(s.sending));
  }

  /** Sur « Retour » : donner le focus à une liste ouvrirait la roue d'iPhone. */
  focus(): void {
    this.back.focus({ preventScroll: true });
  }

  private field(name: string, ...controls: HTMLElement[]): HTMLElement {
    const field = make(controls.length > 1 ? 'div' : 'label', 'wall-field');
    if (controls.length > 1) {
      field.classList.add('wall-when');
      field.setAttribute('role', 'group');
      field.setAttribute('aria-label', name);
    }
    const title = make('span', 'wall-field-name');
    title.textContent = name;
    const row = make('span', 'wall-field-row');
    row.append(...controls);
    field.append(title, row);
    return field;
  }

  private fill(select: HTMLSelectElement, options: readonly { value: string; label: string }[]): void {
    const key = JSON.stringify(options);
    if (this.filled.get(select) === key) return;
    this.filled.set(select, key);
    this.written.delete(select);
    select.replaceChildren(...options.map((o) => Object.assign(document.createElement('option'), { value: o.value, textContent: o.label })));
  }
}
