/** La séance de groupe une fois partie : la bascule à l'heure, la dérive et le recalage (docs/design/groupe.md). Chargé à part (composition/online-kit.ts). */
import { GroupDeparture } from '../app/group-departure';
import type { GroupPlan } from '../app/group-session';
import { GroupDrift } from '../domain/group/drift';
import type { RidePacing } from '../domain/group/group-pace';
import type { Wiring } from './wiring';

/** `pace` : le rythme d'un groupe. Fourni par l'appelant : l'importer d'ici éclaterait des modules du lancement en fichiers de plus. */
export function createGroupRideKit(w: Wiring, pace: (plan: GroupPlan) => RidePacing, closePanel: () => void): GroupDeparture {
  const groups = w.group;
  const drift = new GroupDrift();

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
      w.journey.setGroupRouting({
        choiceFor: (leg) => groups.routeFor(leg),
        get decides() {
          return groups.isLeader;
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
  });
  w.rideSession.on('tick', ({ snapshot, powerW }) => {
    const now = performance.now();
    const dtS = Math.min(1, (now - lastMs) / 1000);
    lastMs = now;
    if (!groups.running) return;
    groups.update(dtS, powerW);
    // Les autres membres qui roulent et que la salle nous montre : on doit être avec eux.
    // Leurs positions reçues, pas leurs places à l'écran : c'est elles qui disent si l'on s'est écarté.
    const seen = w.ridersHere().filter((r) => r.riding && r.groupRank! >= 0);
    const p = w.journey.pointAt(snapshot.distanceM);
    if (drift.update(dtS, p, seen.map((r) => r.point), groups.members().length - 1)) groups.resync();
  });

  return departure;
}
