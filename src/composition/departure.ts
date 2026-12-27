import type { GarageDeparture } from '../app/garage-departure';
import type { Wiring } from './wiring';

/** Ce que le reste de l'application demande au départ ; le reste n'existe qu'une fois le relais chargé (rien à arrêter avant). */
export type Departure = Pick<GarageDeparture, 'phase' | 'start' | 'askFriend'> & Partial<Pick<GarageDeparture, 'cancel' | 'roadOver' | 'leftRoad' | 'launch' | 'friendRide'>>;

/**
 * « Rouler » : du garage à la route (departure-kit.ts, chargé à part : budget du lancement). Le relais se charge une fois
 * le garage à l'écran, ou au premier toucher s'il n'est pas encore là ; chargé, il prend la place de ce relais d'attente
 * dans `w.departure` (rien à annuler avant). Vient après `screens` (routeur), `group` (suivi) et `online` (la porte).
 */
export function composeDeparture(w: Wiring): void {
  let loading: Promise<GarageDeparture> | undefined;
  const load = () => (loading ??= import('./departure-kit').then((m) => (w.departure = m.composeDepartureKit(w))));
  w.departure = {
    phase: 'idle',
    start: (workout) => void load().then((d) => d.start(workout)),
    askFriend: (slot, name) => void load().then((d) => d.askFriend(slot, name)),
  };
  void w.garageGate.opened.then(load);
}
