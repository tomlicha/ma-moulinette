/** Le carnet des sorties : sa tenue pendant la sortie et son envoi au compte. Chargé à part (composition/ride-log.ts). */
import { rideCompany } from '../app/ride-company';
import { RideKeeper, type RideMoment } from '../app/ride-keeper';
import type { RideFrame } from '../app/ride-session';
import { plannedDay } from '../domain/workout/schedule';
import { SimulatedTrainer } from '../infra/sensors/simulator';
import { RideLog } from '../infra/storage/ride-log';
import { createRidesClient } from '../infra/sync/rides-client';
import type { Wiring } from './wiring';

export function createRideLogKit(w: Wiring) {
  let massKg = 75;
  // Les chronos des segments (docs/design/segments.md) suivent le carnet : demandés d'ici, ils ne pèsent pas sur le lancement.
  void import('./segments-kit')
    .then(({ createSegmentsKit }) => createSegmentsKit(w, { id: () => keeper.rideId, massKg: () => massKg, counts: () => !simulated(), done: (id, ms) => keeper.segmentDone(id, ms) }))
    .catch((e: unknown) => w.log(`segments indisponibles : ${e instanceof Error ? e.message : String(e)}`));
  const rides = new RideLog(w.prefs, w.log);
  const client = createRidesClient({ rides, log: w.log });
  const keeper = new RideKeeper({ save: (entry) => void rides.put(entry), progressed: (rideId) => w.progressLive(rideId), live: (entry) => w.progressTally(entry) });
  /** En développement, un scénario de bout en bout fait compter le trainer simulé pour voir des points. */
  const simulatedCounts = () => import.meta.env.DEV && (globalThis as { __moulinetteSimulatedCounts?: boolean }).__moulinetteSimulatedCounts === true;
  const simulated = () => w.trainerCtl.device instanceof SimulatedTrainer && !simulatedCounts();

  /** La séance qui démarre : la FTP avec laquelle elle se roule, et son jour prévu si c'est une des nôtres. */
  function workoutStarted(): void {
    const workout = w.workoutSession.workout;
    if (!workout || workout.sport === 'run') return;
    const choice = w.homeWorkouts.choice;
    const mine = !w.workoutSession.synced && choice.startsWith('lib:') ? w.library.get(choice.slice(4)) : undefined;
    keeper.workoutStarted(workout, w.readFtp(), mine && plannedDay(mine));
  }

  function moment({ snapshot: s, recordedM, powerW, cadenceRpm }: RideFrame): RideMoment {
    return {
      powerW,
      cadenceRpm,
      speedKmh: s.speedKmh,
      distanceM: recordedM,
      altitudeM: s.altitudeM,
      ...rideCompany({ paced: w.rideSession.paced, following: w.follow.state !== undefined, group: w.group, me: w.accountUserId }),
      simulated: simulated(),
      roads: () => w.journey.riddenRoads(s.distanceM),
    };
  }

  /** La progression à l'écran suit le carnet : ce que la sortie vient d'écrire, puis ce que le compte renvoie. */
  const follow = (sync: Promise<void>) => {
    w.progressChanged();
    void sync.then(() => w.progressChanged());
  };
  /** Ce que la sortie compte jusqu'ici est écrit, et part si possible. */
  const flush = () => {
    keeper.save();
    follow(client.now());
  };
  document.addEventListener('visibilitychange', flush);
  addEventListener('pagehide', () => keeper.save());
  addEventListener('online', () => follow(client.now()));

  return {
    open: (mass: number) => {
      massKg = mass;
      keeper.open({ courseId: w.journey.course?.id ?? '', ftpW: w.readFtp(), massKg });
    },
    tick: (frame: RideFrame) => keeper.tick(() => moment(frame)),
    relocated: () => keeper.relocated(),
    flush,
    close: () => {
      keeper.close();
      follow(client.now());
    },
    workoutStarted,
    workoutTarget: (targetW: number | undefined, stepIndex: number) => keeper.workoutTarget(targetW, stepIndex),
    workoutEnded: (completed: boolean) => keeper.workoutEnded(completed),
    account: (user: { id: string } | undefined, adoptDevice: boolean) => follow(client.setUser(user, { adoptDevice })),
  };
}
