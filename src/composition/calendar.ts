import type { CalendarKit } from './calendar-kit';
import type { WallScene, Wiring } from './wiring';

/**
 * Le calendrier des séances de groupe (docs/superpowers/specs/2026-12-23-calendrier-design.md) : le panneau « À venir », les
 * rendez-vous et la salle ouverte signalée à l'accueil, chargés à part (calendar-kit.ts : budget du lancement) une fois le
 * garage à l'écran et le compte connu. Vient avant `garage` (la porte marque un rendez-vous du jour).
 */
export function composeCalendar(w: Wiring): void {
  const listeners: (() => void)[] = [];
  let kit: CalendarKit | undefined;
  let loading: Promise<CalendarKit> | undefined;
  /** La scène du garage, retenue tant que le carnet n'est pas chargé. */
  let scene: WallScene | undefined;
  const load = () =>
    (loading ??= import('./calendar-kit').then(
      (m) => {
        kit = m.createCalendarKit(w, () => listeners.forEach((cb) => cb()));
        if (scene) kit.attachWall(scene);
        return kit;
      },
      (e: unknown) => {
        loading = undefined; // un chargement raté se retente au toucher suivant
        throw e;
      },
    ));
  const failed = (e: unknown) => w.log(`calendrier : chargement impossible (${e instanceof Error ? e.message : String(e)})`);

  w.calendar = {
    open: () => void load().then((k) => k.open(), failed),
    openWithFriends: (f, rendezvous) =>
      void load().then(
        (k) => k.openWithFriends(f, rendezvous),
        (e: unknown) => {
          failed(e);
          f.closed(); // la porte ne reste pas ouverte sur rien
        },
      ),
    today: () => kit?.today() ?? false,
    sign: () => kit?.sign(),
    enter: (id) => void load().then((k) => k.enter(id), failed),
    onChange: (cb) => listeners.push(cb),
    attachWall: (s) => {
      scene = s;
      kit?.attachWall(s);
    },
    openWall: (f, at) =>
      void load().then(
        (k) => k.openWall(f, at),
        (e: unknown) => {
          failed(e);
          f.closed();
        },
      ),
  };
  void Promise.all([w.garageGate.opened, w.accountSettled]).then(() => load().catch(failed));
}
