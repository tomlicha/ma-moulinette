/** Le mur des sorties du garage, branché : son état, ses deux vues et ses affiches (calendar-kit.ts le crée). */
import type { EventsBook } from '../app/events-book';
import { RideWall, type WallEntry, type WallState } from '../app/ride-wall';
import type { Guest } from '../app/invite-flow';
import type { GroupEvent } from '../infra/net/events-protocol';
import type { WallPoster } from '../render/garage/ride-poster';
import { failureText } from '../ui/calendar/calendar-model';
import { FocusReturn, type Focusable } from '../ui/calendar/focus-return';
import { RideBarView } from '../ui/calendar/ride-bar-view';
import { emptyBar, friendBar, posterLabel, posterTexts, rideBar, wallSubtitle, type BarAct, type BarContent } from '../ui/calendar/wall-model';
import { WallView, type WallViewState } from '../ui/calendar/wall-view';
import { byId as $ } from '../ui/shared/dom';
import type { FriendsAtDoor, WallScene, Wiring } from './wiring';

/** Face au mur, le temps avant un départ se compte à la seconde. */
const COUNT_MS = 1000;
const NO_TRAINER = 'Connecte ton home trainer pour rouler avec d’autres.';

export interface RideWallHost {
  book: EventsBook;
  courseName: (id: string) => string;
  enter(id: string): void;
  ics(id: string): void;
  /** La mienne vient d'être annulée : sa salle d'attente se ferme. */
  cancelled(id: string): void;
  /** Le panneau d'aujourd'hui, par-dessus le mur : les amis, pour inviter (`guest`) ou proposer (`plan`). */
  panel(f: FriendsAtDoor, what?: 'plan' | { guest: Guest }): void;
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
  /** Qui a ouvert le mur : le focus lui revient à la fermeture. */
  let opener: Focusable | undefined;
  const back = new FocusReturn(document, root);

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
    pick: (id) => wall.pick(id),
    propose: () => door && host.panel(over(door), 'plan'),
    step: (dir) => wall.step(dir),
  });
  const bar = new RideBarView(barHost, (act) => press(act));

  /** Le panneau ouvert par-dessus : le fermer ramène au mur, la porte reste ouverte. */
  const over = (f: FriendsAtDoor): FriendsAtDoor => ({ ...f, closed: () => {} });

  const block = (): { text: string; plug: boolean } | undefined => (w.trainerCtl.connected ? undefined : { text: NO_TRAINER, plug: true });

  const poster = (e: GroupEvent, now: number, scene: WallScene): WallPoster => ({ kind: 'ride', courseId: e.courseId, art: scene.art(e.courseId, e.workout), ...posterTexts(e, now) });

  /** Les trois sorties de la page, puis « Proposer une sortie ». */
  function hang(s: WallState): void {
    const on = scene();
    if (!on) return;
    const now = Date.now();
    const rides = [0, 1, 2].map((i) => s.rides[i] && poster(s.rides[i], now, on));
    on.hang([...rides, host.book.canPlan ? { kind: 'propose' } : undefined]);
  }

  function slots(s: WallState, now: number): WallViewState['posters'] {
    const rides = [0, 1, 2].map((i) => {
      const e = s.rides[i];
      return e && { id: e.id, label: posterLabel(e, now), selected: s.selected?.id === e.id };
    });
    return [...rides, host.book.canPlan ? { propose: true as const } : undefined];
  }

  function content(s: WallState, now: number): BarContent {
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
    if (!s.open || !door) {
      view.render(undefined);
      bar.render(undefined);
      return;
    }
    const now = Date.now();
    const d = door.state();
    view.render({ subtitle: wallSubtitle(d.connected, d.friends.length), posters: slots(s, now), hasPrev: s.hasPrev, hasNext: s.hasNext });
    bar.render(content(s, now));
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
      case 'invite':
        return host.panel(over(f));
      case 'invite-friend':
        return s.friend?.uid === undefined ? undefined : host.panel(over(f), { guest: { uid: s.friend.uid, name: s.friend.name } });
      case 'join-friend':
        return s.friend && f.join(s.friend.slot);
      case 'propose':
        return host.panel(over(f), 'plan');
      case 'plug':
        close();
        return scene()?.plug();
    }
  }

  function quit(): FriendsAtDoor | undefined {
    const left = door;
    if (!left) return undefined;
    unwatch?.();
    unwatch = door = undefined;
    clearInterval(counting);
    wall.close();
    scene()?.face(false);
    return left;
  }

  /** La croix, Échap, ou la salle qui s'ouvre : le garage revient, puis la porte se ferme (le focus lui revient). */
  function close(): void {
    const left = quit();
    if (!left) return;
    left.closed();
    const spot = document.querySelector<HTMLElement>('[data-spot="door"]');
    if (spot) back.want(opener, spot);
  }

  function open(f: FriendsAtDoor, at?: WallEntry): void {
    if (!f.state().open) return; // refermée pendant le chargement
    quit();
    door = f;
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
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
    close();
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
