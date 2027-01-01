/** Le mur des sorties du garage, branché : son état, ses deux vues et ses affiches (calendar-kit.ts le crée). */
import { tr } from '../shared/i18n/tr';
import { RideWall, type WallEntry, type WallState } from '../app/ride-wall';
import type { GroupEvent } from '../infra/net/events-protocol';
import type { WallPoster } from '../render/garage/ride-poster';
import { failureText } from '../ui/calendar/calendar-model';
import { FocusReturn } from '../ui/calendar/focus-return';
import { sharePoster } from '../ui/calendar/poster-model';
import { RideBarView } from '../ui/calendar/ride-bar-view';
import { emptyBar, friendBar, posterLabel, posterTexts, rideBar, wallSubtitle, type BarAct, type BarContent, wallSlots } from '../ui/calendar/wall-model';
import { WallView, type WallViewState } from '../ui/calendar/wall-view';
import { byId as $ } from '../ui/shared/dom';
import { composePosterShare, type ShareImage } from './poster-share';
import { composeWallForms, type WallFormsHost } from './wall-forms';
import type { FriendsAtDoor, WallScene, Wiring } from './wiring';

/** Face au mur, le temps avant un départ se compte à la seconde. */
const COUNT_MS = 1000;
const NO_TRAINER = tr('Connecte ton home trainer pour rouler avec d’autres.');

export interface RideWallHost extends WallFormsHost {
  courseName: (id: string) => string;
  enter(id: string): void;
  ics(id: string): void;
  /** La mienne vient d'être annulée : sa salle d'attente se ferme. */
  cancelled(id: string): void;
}

export interface RideWallKit {
  open(f: FriendsAtDoor, at?: WallEntry): void;
  close(): void;
  /** Une phrase dans la barre ; faux si le mur n'est pas ouvert. */
  say(text: string): boolean;
  /** Le carnet, l'heure ou un appareil ont changé. */
  refresh(): void;
}

export function composeRideWall(w: Wiring, host: RideWallHost): RideWallKit {
  const root = $('garage-wall');
  const [viewHost, barHost] = [document.createElement('div'), document.createElement('div')];
  root.append(viewHost, barHost);
  let framed: WallScene | undefined;
  /** La scène du garage (garage-kit.ts la pose), dès qu'elle est là : le mur suit ses images. */
  function scene(): WallScene | undefined {
    const s = w.calendar.wallScene;
    if (s && s !== framed) {
      framed = s;
      s.onFrame(place);
    }
    return s;
  }
  /** La porte, tant que le mur est ouvert. */
  let door: FriendsAtDoor | undefined;
  let unwatch: (() => void) | undefined;
  let counting: ReturnType<typeof setInterval> | undefined;
  const back = new FocusReturn(document, root);
  const posters = composePosterShare();

  const wall = new RideWall({
    book: host.book,
    friends: () => door?.state().friends ?? [],
    doorNotice: () => door?.state().notice,
    now: () => Date.now(),
    cancelled: (id) => host.cancelled(id),
  });
  const view = new WallView(viewHost, {
    close: () => close(),
    everyone: () => door?.everyone(), // la porte se ferme, le mur avec
    pick: (id) => {
      forms.leave();
      wall.pick(id);
    },
    propose: () => forms.propose(),
    step: (dir) => {
      forms.leave();
      wall.step(dir);
    },
  });
  const bar = new RideBarView(barHost, (act) => press(act));
  const forms = composeWallForms(root, host, {
    changed: () => render(),
    planned: (id, said) => {
      if (id !== undefined) wall.pick(id);
      if (said) wall.say(said);
      view.focus();
    },
    back: () => void goBack(),
  });

  /** « Retour » ou Échap : d'une barre à celle des sorties ; faux s'il n'y en avait pas à quitter. */
  function goBack(): boolean {
    if (!forms.back()) return false;
    view.focus();
    return true;
  }

  const block = (): { text: string; plug: boolean } | undefined => (w.trainerCtl.connected ? undefined : { text: NO_TRAINER, plug: true });

  const poster = (e: GroupEvent, now: number, scene: WallScene): WallPoster => ({ kind: 'ride', courseId: e.courseId, art: scene.art(e.courseId, e.workout), ...posterTexts(e, now) });

  const image = (e: GroupEvent, on: WallScene): ShareImage => ({ courseId: e.courseId, art: on.art(e.courseId, e.workout), ...sharePoster(e, host.courseName(e.courseId)) });

  async function send(e: GroupEvent): Promise<void> {
    const on = scene();
    if (!on) return;
    const said = await posters.send(image(e, on));
    if (wall.state.selected?.id !== e.id) return; // on regarde une autre sortie
    if (said === 'saved') wall.say(tr('Affiche téléchargée.'));
    if (said === 'failed') wall.say(tr('Impossible de partager l’affiche ici.'));
  }

  /** Les trois sorties de la page, puis « Proposer une sortie » (ou l'affiche qui se dessine). */
  function hang(s: WallState): void {
    const on = scene();
    if (!on) return;
    const now = Date.now();
    const rides = s.rides.map((e) => poster(e, now, on));
    const drawing = forms.preview((courseId, workout) => on.art(courseId, workout))?.poster;
    on.hang(wallSlots(rides, drawing ?? (host.book.canPlan ? ({ kind: 'propose' } as const) : undefined)));
  }

  function slots(s: WallState, now: number): WallViewState['posters'] {
    // En proposant, aucune n'est « la choisie » : on dessine la suivante.
    const chosen = forms.mode() === 'plan' ? undefined : s.selected?.id;
    const rides = s.rides.map((e) => ({ id: e.id, label: posterLabel(e, now), selected: chosen === e.id }));
    const drawing = scene() && forms.preview((courseId, workout) => scene()!.art(courseId, workout));
    return wallSlots(rides, drawing ? { preview: drawing.label } : host.book.canPlan ? { propose: true as const } : undefined);
  }

  function content(s: WallState, now: number): BarContent {
    const guest = forms.guestContent(s.selected, now);
    if (guest) return guest;
    const b = s.friend
      ? friendBar(s.friend, host.book.canPlan)
      : s.selected
        ? rideBar(s.selected, { now, courseName: host.courseName(s.selected.courseId), block: block(), confirming: s.confirming })
        : emptyBar(host.book.status, host.book.canPlan);
    const said = s.failure ? failureText(s.failure) : s.notice;
    return said ? { ...b, note: said } : b;
  }

  function render(): void {
    const s = wall.state;
    hang(s);
    forms.render();
    if (!s.open || !door) {
      view.render(undefined);
      bar.render(undefined);
      return;
    }
    const now = Date.now();
    const d = door.state();
    view.render({ subtitle: wallSubtitle(d.connected, d.friends.length), posters: slots(s, now), hasPrev: s.hasPrev, hasNext: s.hasNext });
    const mode = forms.mode();
    const shown = mode === 'rides' || mode === 'guest' ? content(s, now) : undefined;
    bar.render(shown);
    // L'image est prête avant qu'on la demande.
    const on = scene();
    if (on && s.selected && shown?.buttons.some((b) => b.act === 'poster')) posters.prepare(image(s.selected, on));
    place();
  }
  wall.onChange(render);

  const place = () => {
    const on = scene();
    if (door && on) view.place(on.places());
    else back.retry(); // la caméra revient
  };
  const face = () => scene()?.face(true, view.band(root.clientHeight));

  function press(act: BarAct): void {
    const s = wall.state;
    const f = door;
    if (!f) return;
    switch (act) {
      case 'join':
      case 'leave':
      case 'decline':
      case 'cancel':
        return void wall.act(act);
      case 'enter':
        return s.selected && host.enter(s.selected.id);
      case 'ics':
        return s.selected && host.ics(s.selected.id);
      case 'poster':
        return s.selected && void send(s.selected);
      case 'invite':
        return s.selected && forms.inviteTo(s.selected.id);
      case 'invite-friend':
        return s.friend?.uid === undefined ? undefined : inviteGuest({ uid: s.friend.uid, name: s.friend.name }, s.selected?.id);
      case 'send-invite':
        return s.selected && forms.sendGuest(s.selected.id);
      case 'back':
        return void goBack();
      case 'join-friend':
        return s.friend && f.join(s.friend.slot);
      case 'propose':
        return forms.propose();
      case 'plug':
        close();
        return scene()?.plug();
    }
  }

  function inviteGuest(guest: { uid: string; name: string }, selected: string | undefined): void {
    const first = forms.inviteGuest(guest, selected);
    if (first !== undefined) wall.pick(first);
    view.focus();
  }

  function quit(): FriendsAtDoor | undefined {
    const left = door;
    if (!left) return undefined;
    unwatch?.();
    unwatch = door = undefined;
    clearInterval(counting);
    forms.reset();
    wall.close();
    scene()?.face(false);
    return left;
  }

  /** La croix, Échap, ou la salle qui s'ouvre : le garage revient, puis la porte se ferme (le focus lui revient). */
  function close(): void {
    const left = quit();
    if (!left) return;
    const opener = left.closed();
    const spot = document.querySelector<HTMLElement>('[data-spot="door"]');
    if (spot) back.want(opener || undefined, spot);
  }

  function open(f: FriendsAtDoor, at?: WallEntry): void {
    if (!f.state().open) return; // refermée pendant le chargement
    quit();
    door = f;
    unwatch = f.onChange(() => (f.state().open ? wall.refresh() : void quit()));
    wall.open(at);
    face();
    view.focus();
    counting = setInterval(() => wall.refresh(), COUNT_MS);
    void host.book.load();
  }

  addEventListener('resize', () => {
    if (!door) return;
    face();
    place();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !door || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    if (!goBack()) close();
  });
  w.devices.on('changed', () => wall.refresh());

  return {
    open,
    close,
    say: (text) => {
      if (!door) return false;
      wall.say(text);
      return true;
    },
    refresh: () => wall.refresh(),
  };
}
