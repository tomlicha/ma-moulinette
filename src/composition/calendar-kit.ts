/** Le calendrier, une fois chargé : les rendez-vous, le panneau « À venir » et la salle ouverte signalée à l'accueil (composition/calendar.ts). */
import { EventsBook } from '../app/events-book';
import { InviteFlow, type Guest } from '../app/invite-flow';
import type { WallEntry } from '../app/ride-wall';
import { BALADE_CHOICES, baladeFromValue } from '../domain/group/balade';
import { calendarDays, joinedToday, signEvent, type PlannedSession } from '../domain/group/calendar';
import { icsOf } from '../domain/group/ics';
import { localDay } from '../domain/workout/plan-return';
import { plannedDay } from '../domain/workout/schedule';
import { changeEvents, fetchEvents } from '../infra/net/events';
import { MAX_AHEAD_MS, MIN_AHEAD_MS } from '../shared/protocol/events';
import type { DoorSign, EventAction } from '../ui/calendar/calendar-model';
import { defaultStart, failureText, inviteMissedText, parseStart, roomOpen, signContent, startError } from '../ui/calendar/calendar-model';
import { setupCalendarPanel, type CalendarActions } from '../ui/calendar/calendar-panel';
import { setupCalendarChip } from '../ui/calendar/calendar-chip';
import { leftText } from '../ui/online/online-model';
import { byId as $ } from '../ui/shared/dom';
import { composeRideWall } from './ride-wall';
import type { FriendsAtDoor, WallScene, Wiring } from './wiring';

/** Les heures tournent même sans réseau : « Rejoindre la salle » et la pastille apparaissent d'elles-mêmes. */
const TICK_MS = 15_000;
/** À l'accueil, la liste se relit à ce rythme : une invitation reçue arrive à l'enseigne sans rien toucher. */
const REREAD_MS = 60_000;

export interface CalendarKit {
  /** Ouvre « À venir », la liste relue. */
  open(): void;
  /** La porte du garage : « Avec les amis » tant qu'elle est ouverte ; `rendezvous` : droit à leurs rendez-vous. */
  openWithFriends(f: FriendsAtDoor, rendezvous?: boolean): void;
  /** Un rendez-vous où je suis inscrit, aujourd'hui. */
  today(): boolean;
  /** Ce que l'enseigne de la porte annonce. */
  sign(): DoorSign | undefined;
  /** Entrer dans la salle d'un rendez-vous (ou dire pourquoi pas). */
  enter(id: string): void;
  /** Le mur des sorties : la scène du garage, et son ouverture par la porte. */
  attachWall(scene: WallScene): void;
  openWall(f: FriendsAtDoor, at?: WallEntry): void;
}

export function createCalendarKit(w: Wiring, changed: () => void): CalendarKit {
  const book = new EventsBook({ list: () => fetchEvents(), change: (c) => changeEvents(c) });
  const invites = new InviteFlow(book);
  const courseName = (id: string) => w.journey.network.course(id)?.name ?? id;
  const eventOf = (id: string) => book.events.find((e) => e.id === id);

  /** Mes séances prévues à une date, des deux sports. */
  const sessions = (): PlannedSession[] =>
    w.library.list().flatMap((s) => {
      const day = plannedDay(s);
      return day ? [{ id: s.id, day, name: s.name, sport: s.sport ?? 'ride', done: !!s.progress?.doneOn }] : [];
    });

  const panel = setupCalendarPanel($<HTMLDialogElement>('calendar-panel'), {
    ride: (s) => {
      if (w.workoutSession.running) return panel.notice('Une séance est déjà en cours.');
      panel.close();
      w.devicesView.chooseSport(s.sport === 'run' ? 'run' : 'bike');
      w.pickWorkout(`lib:${s.id}`);
      w.autoStart.armChoice();
      // Le « Rouler » de l'accueil, avec ses vérifications : s'il manque un appareil, il le dit.
      $('home-ride').click();
    },
    event: (action, id) => void act(action, id),
    ics: (id) => saveIcs(id),
    plan: () => showPlan(),
    create: (form) => void create(form),
    join: (slot) => friends?.join(slot),
    everyone: () => friends?.everyone(),
    invite: (guest) => invite(guest),
    send: (id) => void sendInvite(id),
    leaveInvite: () => {
      invites.stop();
      render();
    },
    closed: () => {
      // L'évènement arrive après coup : un panneau déjà rouvert ne compte pas.
      if (panel.isOpen) return;
      invites.stop();
      leaveFriends()?.closed();
    },
  });

  function showPlan(): void {
    const { mine, samples } = w.catalog.choices('ride');
    const now = Date.now();
    panel.showForm({
      workouts: [...BALADE_CHOICES, ...mine, ...samples],
      courses: w.journey.network.courses.filter((c) => !c.sport),
      workoutValue: w.homeWorkouts.choice,
      courseId: w.home.selectedCourseId(),
      ...defaultStart(now),
      min: localDay(now + MIN_AHEAD_MS),
      max: localDay(now + MAX_AHEAD_MS),
    });
  }

  function invite(guest: Guest): void {
    invites.start(guest);
    render();
  }

  // --- Le mur des sorties (composition/ride-wall.ts) ---
  const ride = composeRideWall(w, {
    book,
    courseName,
    enter: (id) => enter(id),
    ics: (id) => saveIcs(id),
    cancelled: (id) => w.group.eventCancelled(id),
    panel: (f, what) => {
      openWithFriends(f);
      if (what === 'plan') showPlan();
      else if (what) invite(what.guest);
    },
  });

  // --- « Avec les amis », ouvert par la porte du garage ---
  let friends: FriendsAtDoor | undefined;
  let unwatch: (() => void) | undefined;

  function leaveFriends(): FriendsAtDoor | undefined {
    const left = friends;
    unwatch?.();
    unwatch = friends = undefined;
    return left;
  }

  function openWithFriends(f: FriendsAtDoor, rendezvous = false): void {
    if (!f.state().open) return; // refermée pendant le chargement
    leaveFriends();
    invites.stop();
    friends = f;
    panel.showList(rendezvous);
    unwatch = f.onChange(() => {
      if (f.state().open) return render();
      leaveFriends();
      panel.close();
    });
    if (panel.isOpen) render();
    else open();
  }

  async function create(form: Parameters<CalendarActions['create']>[0]): Promise<void> {
    const startAt = parseStart(form.date, form.time);
    const error = startError(startAt, Date.now());
    if (error) return panel.formError(error);
    const workout = baladeFromValue(form.workoutValue) ?? w.catalog.resolve(form.workoutValue);
    if (!workout) return panel.formError('Choisis une séance.');
    const fields = {
      // Les bornes du serveur (domain/workout/wire.ts) : un nom ou une description trop longs ne refusent pas le rendez-vous.
      workout: { ...workout, name: workout.name.slice(0, 80), ...(workout.description && { description: workout.description.slice(0, 400) }) },
      courseId: form.courseId,
      startAt: startAt!,
      visibility: form.visibility,
      // Comme un groupe créé sur le moment : le groupe roulera à l'allure de son créateur.
      ftpW: w.readFtp(),
      massKg: w.riderInputs.rideMassKg,
    };
    // Programmé depuis « Inviter » : la personne y est invitée dans la foulée.
    const result = await invites.create(fields);
    if (!result.ok) return panel.formError(failureText(result.reason));
    panel.formDone();
    if (!result.invited.ok) panel.notice(inviteMissedText(result.invited.reason));
  }

  async function sendInvite(id: string): Promise<void> {
    panel.notice('');
    const result = await invites.send(id);
    if (!result.ok) panel.notice(failureText(result.reason));
  }

  /** Dit dans la barre du mur, sinon dans le panneau, en l'ouvrant s'il le faut (la pastille « Salle ouverte »). */
  const tell = (text: string) => {
    if (ride.say(text)) return;
    open();
    panel.notice(text);
  };

  async function act(action: EventAction, id: string): Promise<void> {
    panel.notice('');
    if (action === 'enter') return enter(id);
    const changes = { join: { join: id }, leave: { leave: id }, cancel: { cancel: id }, decline: { decline: id } };
    const result = await book.change(changes[action]);
    if (!result.ok) return panel.notice(failureText(result.reason));
    // La salle d'attente d'un rendez-vous annulé se ferme pour ceux qui y sont.
    if (action === 'cancel') w.group.eventCancelled(id);
  }

  // --- La salle d'attente d'un rendez-vous ---
  /** Le rendez-vous dont on a demandé la salle : sa réponse ouvre le panneau des séances de groupe. */
  let wanted: string | undefined;

  const showLobby = () => {
    ride.close();
    panel.close();
    $('home-online-chip').click();
  };

  function enterBlock(startAt: number, freeRide?: true): string {
    if (!w.trainerCtl.connected) return 'Connecte ton home trainer pour rouler avec d’autres.';
    if (!freeRide && !w.trainerCtl.canErg) return 'Une séance de groupe pilote ton trainer en ERG : il doit savoir le faire.';
    if (startAt <= Date.now() && (w.rideSession.active || w.runActive())) return 'Une sortie est en cours : termine-la avant de rejoindre la séance.';
    if (w.world.status !== 'online') return 'Pas encore relié à la salle : réessaie dans un instant.';
    return '';
  }

  function enter(id: string): void {
    const e = eventOf(id);
    if (!e || w.departure.phase !== 'idle') return;
    if (w.group.group?.eventId === id) return showLobby();
    const block = enterBlock(e.startAt, e.workout.freeRide);
    if (block) return tell(block);
    wanted = id;
    w.group.openEvent(id);
  }

  w.group.on('changed', (g) => {
    if (wanted !== undefined && g?.eventId === wanted) {
      wanted = undefined;
      showLobby();
    }
    showPill();
  });
  // La salle a dit non (pas encore ouverte, annulé, terminé).
  w.group.on('left', (reason) => {
    if (wanted === undefined) return;
    wanted = undefined;
    const text = leftText(reason, '');
    if (text) tell(text);
    void book.load();
  });

  function saveIcs(id: string): void {
    const e = eventOf(id);
    if (!e) return;
    const ics = icsOf({ id: e.id, title: `Séance de groupe : ${e.workout.name}`, location: `${courseName(e.courseId)} · Ma Moulinette`, startAt: e.startAt, durationS: e.durationS, now: Date.now() });
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: 'ma-moulinette.ics' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  // La pastille « Calendrier » de l'ancien menu ; au garage, c'est le bouton « Rendez-vous » de la porte (calendar.css la cache, sauf sans 3D).
  const chip = setupCalendarChip($('home-devices-chip'));
  chip.addEventListener('click', open);

  // --- « Salle ouverte · 18:30 » à l'accueil ---
  const pill = document.createElement('button');
  pill.type = 'button';
  pill.className = 'cal-room';
  pill.hidden = true;
  pill.addEventListener('click', () => enter(pill.dataset.event!));
  $('calendar-room').append(pill);
  function showPill(): void {
    const room = w.group.group ? undefined : roomOpen(book.events, Date.now());
    pill.hidden = !room;
    if (!room) return;
    pill.dataset.event = room.id;
    pill.textContent = room.text;
  }

  function render(): void {
    if (!panel.isOpen) return;
    const now = Date.now();
    const door = friends?.state();
    const guest = door && book.canPlan ? invites.guest : undefined;
    panel.render({
      friends: door && { connected: door.connected, list: door.friends, notice: door.notice, canInvite: book.canPlan },
      invite: guest && { name: guest.name, choices: invites.choices(now) },
      days: calendarDays(book.events, door ? [] : sessions(), now),
      now,
      today: localDay(now),
      courseName,
      note: book.status === 'signed-out' ? 'Connecte-toi avec Strava pour programmer des séances de groupe et voir celles des autres.' : book.status === 'name' ? failureText('name') : '',
      canPlan: book.canPlan,
    });
  }

  function open(): void {
    if (panel.isOpen) return;
    panel.open();
    panel.notice('');
    render();
    void book.load();
  }

  book.on('changed', () => {
    render();
    showPill();
    ride.refresh();
    changed();
  });
  setInterval(() => {
    render();
    showPill();
    ride.refresh(); // les affiches suivent l'heure
    changed(); // l'enseigne et le point de la porte suivent l'heure aussi
    if (atHome()) void book.refresh(REREAD_MS);
  }, TICK_MS);
  // L'accueil revient (ou l'onglet) : la liste se relit, d'autres ont pu s'inscrire ou annuler.
  const home = document.querySelector<HTMLElement>('[data-view="accueil"]')!;
  const atHome = () => !home.hidden && !document.hidden;
  const back = () => {
    if (atHome()) void book.load();
  };
  new MutationObserver(back).observe(home, { attributes: true, attributeFilter: ['hidden'] });
  document.addEventListener('visibilitychange', back);
  void book.load();

  function sign(): DoorSign | undefined {
    const now = Date.now();
    const next = signEvent(book.events, now);
    return next && signContent(next.event, next.open, now);
  }

  return { open, openWithFriends, sign, enter, today: () => joinedToday(book.events, Date.now()), attachWall: (s) => ride.attach(s), openWall: (f, at) => ride.open(f, at) };
}
