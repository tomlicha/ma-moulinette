/**
 * La séance de groupe une fois partie : la bascule à l'heure, la dérive et le recalage, ma place dans le peloton selon mon
 * effort (docs/design/groupe.md). Chargé à part (composition/online-kit.ts).
 */
import { GroupDeparture } from '../app/group-departure';
import type { GroupPlan } from '../app/group-session';
import { GroupDrift } from '../domain/group/drift';
import { EffortZone, referenceW } from '../domain/group/effort-zone';
import type { RidePacing } from '../domain/group/group-pace';
import type { Wiring } from './wiring';

/** `pace` : le rythme d'un groupe. Fourni par l'appelant : l'importer d'ici éclaterait des modules du lancement en fichiers de plus. */
export function createGroupRideKit(w: Wiring, pace: (plan: GroupPlan) => RidePacing, closePanel: () => void): GroupDeparture {
  const groups = w.group;
  const drift = new GroupDrift();
  const effort = new EffortZone();
  let saidMs = -Infinity;
  // La vue place mon coureur d'après mon effort dès qu'il change, sans attendre l'aller et retour par la salle.
  const packInfo = w.packInfo;
  w.packInfo = () => {
    const info = packInfo?.();
    return info && { ...info, selfZone: effort.zone };
  };

  const departure = new GroupDeparture({
    trainerConnected: () => w.trainerCtl.connected,
    runActive: () => w.runActive(),
    workout: w.workoutSession,
    ride: w.rideSession,
    stopFollowing: () => w.follow.stop('manual'),
    massKg: () => w.riderInputs.rideMassKg,
    carriedM: () => w.exporter.carriedM(),
    pace,
    elapsedS: () => groups.elapsedS(),
    enterRide: () => {
      drift.reset();
      // Le même trajet pour tous, donc la même simulation : au carrefour, le choix du créateur du groupe, relayé par la salle.
      // En balade, personne ne choisit : le parcours l'emporte, pour qu'on puisse toujours se rattraper.
      w.journey.setGroupRouting({
        choiceFor: (leg) => groups.routeFor(leg),
        get decides() {
          return groups.formed && groups.isLeader;
        },
        get fixed() {
          return groups.group?.workout.freeRide === true;
        },
        decide: (leg, index) => groups.decide(leg, index),
      });
      closePanel();
      // Le récapitulatif d'un échauffement arrêté : son envoi programmé couperait en deux la sortie qui continue.
      w.recap.withdraw();
      w.router.go('sortie');
      // Après le routeur : déjà sur la Sortie, il arme le départ automatique tout de suite, avant que la sortie ne roule, et la
      // séance d'avant, remise à la fin du groupe, partirait toute seule au coup de pédale suivant.
      w.autoStart.disarm();
    },
  });

  groups.on('resync', (plan) => {
    w.journey.refreshRouting();
    // Une balade n'a pas de rythme à retrouver.
    if (plan.workout.freeRide) return;
    w.rideSession.repace(pace(plan));
    drift.reset();
    w.log('séance de groupe : recalé sur le groupe');
    w.followNotice('Recalé sur le groupe.');
  });

  // Chaque pas de la sortie en groupe : sans pédaler pendant une minute, on sort du groupe.
  let lastMs = performance.now();
  w.rideSession.on('started', () => {
    lastMs = performance.now();
    drift.reset();
    effort.reset();
  });
  w.rideSession.on('tick', ({ snapshot, powerW }) => {
    const now = performance.now();
    const dtS = Math.min(1, (now - lastMs) / 1000);
    lastMs = now;
    // Une balade laisse chacun à sa vraie place : ni décrochage, ni place dans le peloton, ni dérive (composition/balade-kit.ts).
    if (!groups.formed) return effort.reset();
    groups.update(dtS, powerW);
    place(now, dtS, powerW);
    // Les autres membres qui roulent et que la salle nous montre : on doit être avec eux.
    // Leurs positions reçues, pas leurs places à l'écran : c'est elles qui disent si l'on s'est écarté.
    const seen = w.ridersHere().filter((r) => r.riding && r.groupRank! >= 0);
    const p = w.journey.pointAt(snapshot.distanceM);
    if (drift.update(dtS, p, seen.map((r) => r.point), groups.members().length - 1)) groups.resync();
  });

  /** Ma place selon l'écart à la consigne ; le groupe l'apprend quand elle n'est pas celle qu'il me connaît. */
  function place(nowMs: number, dtS: number, powerW: number): void {
    const state = w.workoutSession.state;
    const ftpW = w.workoutSession.runner?.ftpW;
    // En course à pied, la consigne est une allure : rien à comparer à des watts.
    if (!state || state.done || !ftpW || w.workoutSession.workout?.sport === 'run') effort.reset();
    else effort.update(dtS, powerW, referenceW(state.step, state.stepElapsedS, ftpW, powerW), state.stepElapsedS);
    const me = groups.members().find((m) => m.slot === w.world.slot);
    if (!me || effort.zone === (me.zone ?? 'pack') || nowMs - saidMs < 1000) return;
    saidMs = nowMs;
    w.world.zoneGroup(effort.zone);
  }

  return departure;
}
