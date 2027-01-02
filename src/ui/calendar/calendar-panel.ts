import { tr } from '../../shared/i18n/tr';
import './calendar.css';
import type { Guest, InviteChoice } from '../../app/invite-flow';
import type { Visitor } from '../../domain/garage/visitors';
import type { CalendarDay, PlannedSession } from '../../domain/group/calendar';
import type { GroupEvent } from '../../infra/net/events-protocol';
import type { EventVisibility } from '../../shared/protocol/events';
import { ICON_CLOSE } from '../whatsnew/whats-new-art';
import { dayLabel, eventActions, inviteRows, panelScreen, ridersText, timeText, type EventAction, planHint } from './calendar-model';
import { renderInvites } from './invite-view';

/**
 * Le panneau du calendrier. « À venir » (la pastille « Calendrier ») : jour par jour, mes séances prévues puis les rendez-vous
 * de groupe, et de quoi en programmer un. « Avec les amis » (la porte du garage) : mes amis en ligne et « Tous les coureurs » ;
 * « Rendez-vous » mène à son propre écran (les rendez-vous, sans mes séances), « Inviter », sur la tuile d'un ami, au sien.
 * La programmation a aussi le sien. Il affiche et signale des intentions : `app/events-book.ts`, `app/garage-door.ts`,
 * `app/invite-flow.ts` et `composition/calendar-kit.ts` décident.
 */

export interface CalendarActions {
  /** « Rouler » sur ma séance prévue. */
  ride(session: PlannedSession): void;
  /** Un bouton d'un rendez-vous. */
  event(action: EventAction, id: string): void;
  /** « Ajouter à mon agenda ». */
  ics(id: string): void;
  /** « + Programmer » : le formulaire s'ouvre, ses listes à jour. */
  plan(): void;
  create(form: { date: string; time: string; workoutValue: string; courseId: string; visibility: EventVisibility }): void;
  /** « Rejoindre », sur la tuile d'un ami. */
  join(slot: number): void;
  /** « Tous les coureurs ». */
  everyone(): void;
  /** « Inviter », sur la tuile d'un ami. */
  invite(guest: Guest): void;
  /** « Inviter », sur la ligne d'un rendez-vous. */
  send(eventId: string): void;
  /** « Retour » depuis « Inviter ». */
  leaveInvite(): void;
  /** Le panneau s'est fermé (croix, voile, Échap). */
  closed(): void;
}

export interface CalendarView {
  days: readonly CalendarDay<GroupEvent>[];
  now: number;
  /** Aujourd'hui, « AAAA-MM-JJ ». */
  today: string;
  courseName: (id: string) => string;
  /** Pourquoi les rendez-vous ne sont pas là (compte, nom) ; vide sinon. */
  note: string;
  /** Un compte avec un nom validé : on peut programmer. */
  canPlan: boolean;
  /** Présent : le panneau est « Avec les amis ». */
  friends?: { connected: boolean; list: readonly Visitor[]; notice?: string | undefined; canInvite: boolean } | undefined;
  /** Présent : on invite quelqu'un. */
  invite?: { name: string; choices: readonly InviteChoice[] } | undefined;
}

export interface PlanForm {
  workouts: { value: string; label: string }[];
  courses: { id: string; name: string }[];
  workoutValue: string;
  courseId: string;
  date: string;
  time: string;
  /** Les bornes du champ date. */
  min: string;
  max: string;
}

const ACTION_LABEL: Record<EventAction, string> = { enter: tr('Rejoindre la salle'), join: tr('J’y serai'), leave: tr('Je n’y serai plus'), cancel: tr('Annuler'), decline: tr('Non merci') };

// Gabarit statique : aucune donnée n'y est écrite, le contenu passe par textContent.
const TEMPLATE = `
<aside class="cal-panel">
  <header class="cal-head">
    <button class="cal-back" type="button" data-c="back" aria-label="${tr('Retour')}" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></button>
    <h2 id="cal-title" class="cal-title" data-c="title">${tr('À venir')}</h2>
    <button class="cal-close" type="button" data-c="close" aria-label="${tr('Fermer')}">${ICON_CLOSE}</button>
  </header>
  <div class="cal-scroll" data-c="scroll">
    <p class="cal-notice" data-c="notice" role="status" hidden></p>
    <section class="cal-mates" data-c="mates" hidden>
      <p class="cal-empty" data-c="mates-empty" hidden></p>
      <ul class="cal-friends" data-c="friends" aria-label="${tr('Mes amis en ligne')}"></ul>
      <p class="cal-notice" data-c="refusal" role="status" hidden></p>
    </section>
    <section data-c="invite" hidden></section>
    <p class="cal-note" data-c="note" hidden></p>
    <div data-c="days"></div>
    <p class="cal-empty" data-c="empty">${tr('Rien de prévu pour l’instant.')}</p>
    <button class="cal-btn cal-btn-quiet cal-plan" type="button" data-c="plan">${tr('+ Programmer une séance de groupe')}</button>
    <form class="cal-form" data-c="form" aria-labelledby="cal-title" hidden novalidate>
      <div class="cal-row">
        <label class="cal-field"><span>${tr('Jour')}</span><input type="date" data-c="date" required /></label>
        <label class="cal-field"><span>${tr('Heure')}</span><input type="time" data-c="time" required /></label>
      </div>
      <div class="cal-row">
        <label class="cal-field"><span>${tr('Séance')}</span><select data-c="workout"></select></label>
        <label class="cal-field"><span>${tr('Parcours')}</span><select data-c="course"></select></label>
      </div>
      <label class="cal-field"><span>${tr('Visible par')}</span><select data-c="visibility"><option value="all">${tr('Tout le monde')}</option><option value="friends">${tr('Mes amis')}</option></select></label>
      <p class="cal-hint" data-c="hint"></p>
      <p class="cal-error" data-c="error" role="alert" hidden></p>
      <button class="cal-btn" type="submit" data-c="submit">${tr('Programmer')}</button>
    </form>
  </div>
  <footer class="cal-foot" data-c="foot" hidden>
    <button class="cal-btn" type="button" data-c="rendezvous">${tr('Rendez-vous')}</button>
    <button class="cal-btn cal-btn-quiet" type="button" data-c="everyone">${tr('Tous les coureurs')}</button>
  </footer>
</aside>`;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

const button = (cls: string, text: string, click: () => void) => {
  const b = el('button', cls, text);
  b.type = 'button';
  b.addEventListener('click', click);
  return b;
};

export function setupCalendarPanel(dialog: HTMLDialogElement, actions: CalendarActions) {
  dialog.className = 'cal';
  dialog.setAttribute('aria-labelledby', 'cal-title');
  dialog.innerHTML = TEMPLATE;
  const c = <T extends HTMLElement = HTMLElement>(key: string) => dialog.querySelector<T>(`[data-c="${key}"]`)!;
  const form = c<HTMLFormElement>('form');
  const planBtn = c<HTMLButtonElement>('plan');
  const date = c<HTMLInputElement>('date');
  const time = c<HTMLInputElement>('time');
  const workout = c<HTMLSelectElement>('workout');
  const showHint = () => (c('hint').textContent = planHint(workout.value));
  workout.addEventListener('change', showHint);
  const course = c<HTMLSelectElement>('course');
  const visibility = c<HTMLSelectElement>('visibility');
  const foot = c('foot');
  const friends = c<HTMLUListElement>('friends');
  /** Ce que la liste montre : on ne la refait que si cela change, pour ne pas perdre le focus. */
  let shown = '';
  /** De même pour les tuiles des amis, redemandés toutes les quelques secondes. */
  let mates = '';
  /** Le rendez-vous dont on demande de confirmer l'annulation. */
  let confirming: string | undefined;
  let last: CalendarView | undefined;
  /** Par la porte : on est sur l'écran des rendez-vous, et non celui des amis. */
  let listing = false;
  /** La tuile d'où l'on invite : le focus y revient. */
  let invitingFrom: number | undefined;
  /** Les lignes d'« Inviter » montrées. */
  let invites = '';

  function eventRow(e: GroupEvent, view: CalendarView): HTMLElement {
    const row = el('li', 'cal-item');
    row.dataset.event = e.id;
    const txt = el('div', 'cal-txt');
    const head = el('p', 'cal-what');
    head.append(el('b', 'cal-time', timeText(e.startAt)), el('span', undefined, e.workout.name));
    const sub = [e.mine ? tr('Ta séance de groupe') : e.name, view.courseName(e.courseId), ridersText(e.riders), ...(e.visibility === 'friends' ? [tr('entre amis')] : [])];
    txt.append(head, el('p', 'cal-sub', sub.join(' · ')));
    if (e.riders.length > 1) txt.append(el('p', 'cal-sub cal-riders', e.riders.join(', ')));
    if (e.cancelled) txt.append(el('p', 'cal-tag cal-cancelled', tr('Annulé')));
    else if (e.joined) txt.append(el('p', 'cal-tag', tr('✓ Tu y es')));
    else if (e.invitedBy !== undefined) txt.append(el('p', 'cal-tag cal-invited', tr('{invitedBy} t’invite', { invitedBy: e.invitedBy })));
    row.append(txt);

    const buttons = el('div', 'cal-actions');
    for (const action of eventActions(e, view.now)) {
      const asking = action === 'cancel' && confirming === e.id;
      const primary = action === 'enter' || action === 'join';
      const b = button(`cal-btn${primary ? '' : ' cal-btn-quiet'}`, asking ? tr('Confirmer l’annulation') : ACTION_LABEL[action], () => {
        // Annuler prévient les inscrits : on le demande deux fois.
        if (action === 'cancel' && confirming !== e.id) {
          confirming = e.id;
          return refresh();
        }
        confirming = undefined;
        actions.event(action, e.id);
      });
      b.dataset.action = action;
      buttons.append(b);
    }
    if (!e.cancelled) buttons.append(button('cal-link', tr('Ajouter à mon agenda'), () => actions.ics(e.id)));
    row.append(buttons);
    return row;
  }

  function sessionRow(s: PlannedSession): HTMLElement {
    const row = el('li', 'cal-item cal-mine');
    const txt = el('div', 'cal-txt');
    const head = el('p', 'cal-what');
    head.append(el('span', 'cal-badge', s.sport === 'run' ? tr('Course') : tr('Vélo')), el('span', undefined, s.name));
    txt.append(head, el('p', 'cal-sub', s.done ? tr('Ta séance · faite') : tr('Ta séance')));
    row.append(txt);
    if (!s.done) {
      const buttons = el('div', 'cal-actions');
      buttons.append(button('cal-btn', tr('Rouler'), () => actions.ride(s)));
      if (s.sport === 'run') buttons.querySelector('button')!.textContent = tr('Courir');
      row.append(buttons);
    }
    return row;
  }

  function friendTile(v: Visitor, canInvite: boolean): HTMLElement {
    const tile = el('li', 'cal-friend');
    tile.dataset.slot = String(v.slot);
    tile.dataset.riding = String(v.riding);
    tile.append(el('b', 'cal-friend-name', v.name), el('span', 'cal-friend-state', v.riding ? tr('en sortie') : tr('en ligne')));
    if (v.riding) {
      const join = button('cal-btn', tr('Rejoindre'), () => actions.join(v.slot));
      join.setAttribute('aria-label', tr('Rejoindre {name}', { name: v.name }));
      tile.append(join);
    } else if (canInvite && v.uid) {
      const uid = v.uid;
      const invite = button('cal-btn cal-btn-quiet', tr('Inviter'), () => {
        invitingFrom = v.slot;
        c('notice').hidden = true;
        actions.invite({ uid, name: v.name });
        c('scroll').scrollTop = 0;
        c('back').focus();
      });
      invite.setAttribute('aria-label', tr('Inviter {name}', { name: v.name }));
      tile.append(invite);
    }
    return tile;
  }

  /** Les amis en ligne d'« Avec les amis » : le mot quand il n'y en a pas, les tuiles, le refus. */
  function refreshMates(with_: CalendarView['friends']): void {
    if (!with_) return;
    const empty = c('mates-empty');
    empty.textContent = !with_.connected ? tr('Relie ton compte à l’ordinateur pour voir tes amis') : with_.list.length ? '' : tr('Aucun ami en ligne');
    empty.hidden = !empty.textContent;
    const refusal = c('refusal');
    refusal.textContent = with_.notice ?? '';
    refusal.hidden = !with_.notice;
    const key = JSON.stringify([with_.canInvite, with_.list.map((v) => [v.slot, v.name, v.riding, v.uid])]);
    if (key === mates) return;
    mates = key;
    const focused = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-slot]')?.dataset.slot;
    friends.replaceChildren(...with_.list.map((v) => friendTile(v, with_.canInvite)));
    if (focused) friends.querySelector<HTMLElement>(`[data-slot="${CSS.escape(focused)}"] button`)?.focus();
  }

  /** L'écran « Inviter » : on ne refait les lignes que si elles changent. */
  function refreshInvite(view: CalendarView): void {
    const host = c('invite');
    if (!view.invite) {
      invites = '';
      return host.replaceChildren();
    }
    const rows = inviteRows(view.invite.choices, view.invite.name, view.today, view.courseName);
    const key = JSON.stringify([view.invite.name, rows]);
    if (key === invites) return;
    invites = key;
    renderInvites(host, rows, (id) => actions.send(id));
  }

  const at = () => panelScreen({ friends: !!last?.friends, listing, planning: !form.hidden, inviting: last?.invite?.name });

  /** Un seul écran à la fois : les amis, « Inviter », les rendez-vous ou la programmation. */
  function screen(view: CalendarView): void {
    const { screen: on, title, back } = at();
    const withFriends = !!view.friends;
    c('title').textContent = title;
    c('back').hidden = !back;
    c('mates').hidden = on !== 'friends';
    c('invite').hidden = on !== 'invite';
    const plans = on === 'list' || on === 'invite';
    const note = c('note');
    note.textContent = view.note;
    note.hidden = on !== 'list' || !view.note;
    c('days').hidden = on !== 'list';
    c('empty').hidden = on !== 'list' || view.days.length > 0;
    // Le pied, par la porte : « Rendez-vous » et « Tous les coureurs » chez les amis ; « Programmer » ailleurs.
    foot.hidden = !withFriends || on === 'form' || (plans && !view.canPlan);
    const count = view.days.reduce((n, d) => n + d.events.length, 0);
    const meet = c('rendezvous');
    meet.textContent = count ? tr('Rendez-vous · {count}', { count }) : tr('Rendez-vous');
    meet.hidden = on !== 'friends';
    c('everyone').hidden = on !== 'friends';
    planBtn.textContent = withFriends ? tr('+ Programmer une séance à plusieurs') : tr('+ Programmer une séance de groupe');
    if (withFriends && planBtn.parentElement !== foot) foot.prepend(planBtn);
    if (!withFriends && planBtn.parentElement === foot) form.before(planBtn);
    planBtn.hidden = !plans || !view.canPlan;
  }

  /** La programmation se referme : les rendez-vous reviennent. */
  function closeForm(): void {
    form.hidden = true;
    refresh();
  }

  /** Change d'écran à la main : le mot passager ne suit pas, le haut de l'écran se montre. */
  function go(rendezvous: boolean): void {
    listing = rendezvous;
    c('notice').hidden = true;
    refresh();
    c('scroll').scrollTop = 0;
  }

  /** « Retour » et Échap : de la programmation à l'écran d'avant, de « Inviter » ou des rendez-vous aux amis ; le focus suit. */
  function goBack(): void {
    if (!form.hidden) {
      closeForm();
      return planBtn.focus();
    }
    if (last?.invite) {
      c('notice').hidden = true;
      actions.leaveInvite();
      return friends.querySelector<HTMLElement>(`[data-slot="${invitingFrom}"] button`)?.focus();
    }
    go(false);
    c('rendezvous').focus();
  }

  function refresh(): void {
    const view = last;
    if (!view) return;
    refreshMates(view.friends);
    refreshInvite(view);
    if (!view.canPlan) form.hidden = true;
    screen(view);
    // Les gestes dépendent de l'heure : la clé les porte, pas l'instant.
    const key = JSON.stringify([view.days, view.today, confirming, view.days.map((d) => d.events.map((e) => eventActions(e, view.now)))]);
    if (key === shown) return;
    shown = key;
    const focused = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-event]')?.dataset.event;
    c('days').replaceChildren(
      ...view.days.map((day) => {
        const section = el('section', 'cal-day');
        section.dataset.day = day.day;
        const list = el('ul', 'cal-list');
        list.append(...day.sessions.map(sessionRow), ...day.events.map((e) => eventRow(e, view)));
        section.append(el('h3', 'cal-kicker', dayLabel(day.day, view.today)), list);
        return section;
      }),
    );
    if (focused) dialog.querySelector<HTMLElement>(`[data-event="${CSS.escape(focused)}"] button`)?.focus();
  }

  const fill = (select: HTMLSelectElement, options: { value: string; label: string }[], value: string) => {
    select.replaceChildren(...options.map((o) => Object.assign(el('option'), { value: o.value, textContent: o.label })));
    if (options.some((o) => o.value === value)) select.value = value;
  };

  function showError(text: string): void {
    const e = c('error');
    e.textContent = text;
    e.hidden = !text;
  }

  c('close').addEventListener('click', () => dialog.close());
  c('everyone').addEventListener('click', () => actions.everyone());
  c('back').addEventListener('click', () => goBack());
  c('rendezvous').addEventListener('click', () => {
    go(true);
    c('back').focus();
  });
  // Échap remonte d'un écran, sans fermer le panneau.
  dialog.addEventListener('cancel', (e) => {
    if (!at().back) return;
    e.preventDefault();
    goBack();
  });
  // Toucher à côté du panneau (sur le voile) le ferme.
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    confirming = undefined;
    form.hidden = true;
    listing = false;
    actions.closed();
  });
  planBtn.addEventListener('click', () => actions.plan());
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    showError('');
    actions.create({ date: date.value, time: time.value, workoutValue: workout.value, courseId: course.value, visibility: visibility.value as EventVisibility });
  });

  return {
    open(): void {
      if (!dialog.open) dialog.showModal();
    },
    close(): void {
      if (dialog.open) dialog.close();
    },
    get isOpen(): boolean {
      return dialog.open;
    },
    render(view: CalendarView): void {
      last = view;
      refresh();
    },
    /** Par la porte : droit aux rendez-vous (l'enseigne) ou aux amis (la porte, un nom). */
    showList(on: boolean): void {
      listing = on;
      form.hidden = true;
      if (last) refresh();
    },
    /** Ouvre le formulaire, prérempli. */
    showForm(p: PlanForm): void {
      fill(workout, p.workouts, p.workoutValue);
      showHint();
      fill(
        course,
        p.courses.map((x) => ({ value: x.id, label: x.name })),
        p.courseId,
      );
      Object.assign(date, { value: p.date, min: p.min, max: p.max });
      time.value = p.time;
      showError('');
      form.hidden = false;
      refresh();
      c('notice').hidden = true;
      c('scroll').scrollTop = 0;
      date.focus();
    },
    formError: showError,
    /** Le rendez-vous est pris : le formulaire se referme. */
    formDone(): void {
      closeForm();
      planBtn.focus();
    },
    /** Un message passager en haut. Vide : rien. */
    notice(text: string): void {
      const n = c('notice');
      n.textContent = text;
      n.hidden = !text;
      if (text) c('scroll').scrollTop = 0;
    },
  };
}
