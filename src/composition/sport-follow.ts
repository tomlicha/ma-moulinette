import { SportFollower } from '../app/sport-follower';
import type { Wiring } from './wiring';

/** Le sport suit ce qu'on connecte : home trainer, le vélo ; tapis ou capteur de foulée, la course. Chargé avec le relais de départ (budget du lancement). */
export function followSport(w: Wiring): void {
  const follower = new SportFollower({
    states: () => w.devices.states,
    busy: () => w.rideSession.active || w.runActive() || (w.departure?.phase ?? 'idle') !== 'idle',
    choose: (sport) => w.devicesView.chooseSport(sport),
  });
  w.devices.on('changed', () => follower.update());
  follower.update(); // un appareil déjà reconnecté pendant le chargement compte aussi
}
