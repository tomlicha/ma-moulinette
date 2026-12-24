import type { Wiring } from './wiring';

/**
 * Le carnet des sorties (docs/design/carnet.md). Son code est chargé à part, dès le lancement mais hors de lui (budget) ;
 * les événements attendent son arrivée et lui parviennent dans l'ordre.
 */
export function composeRideLog(w: Wiring): void {
  const kit = import('./ride-log-kit')
    .then(({ createRideLogKit }) => createRideLogKit(w))
    .catch((e) => {
      w.log(`carnet des sorties indisponible : ${e instanceof Error ? e.message : e}`);
      return undefined;
    });
  type Kit = NonNullable<Awaited<typeof kit>>;
  const use = (act: (k: Kit) => void) => void kit.then((k) => k && act(k));

  w.rideLogAccount = (user, adoptDevice) => use((k) => k.account(user, adoptDevice));
  w.rideLogSettled = () => kit.then((k) => k?.flush());
  w.rideSession.on('started', (massKg) => use((k) => k.open(massKg)));
  w.rideSession.on('tick', (frame) => use((k) => k.tick(frame)));
  w.rideSession.on('relocated', () => use((k) => k.relocated()));
  w.rideSession.on('paused', () => use((k) => k.flush()));
  w.rideSession.on('stopped', () => use((k) => k.close()));
  w.workoutSession.on('started', () => use((k) => k.workoutStarted()));
  w.workoutSession.on('stepped', (targetW, stepIndex) => use((k) => k.workoutTarget(targetW, stepIndex)));
  w.workoutSession.on('ended', ({ completed }) => use((k) => k.workoutEnded(!!completed)));
}
