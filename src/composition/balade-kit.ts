/**
 * La balade partie (docs/design/groupe.md) : le départ (arrivé en retard, on rejoint le gros du groupe), les distances
 * qu'on se dit, l'aide et la fin. Chargé à part (composition/online-kit.ts).
 */
import { BaladeRide } from '../app/balade-ride';
import type { GroupDeparture } from '../app/group-departure';
import type { GroupPlan } from '../app/group-session';
import { baladeLine } from '../ui/online/online-model';
import type { Wiring } from './wiring';

/** Au-delà de ce retard sur le départ, on n'est plus sur la ligne avec les autres, en s. */
export const LATE_S = 15;
/** En retard, on attend au plus ce temps qu'un membre dise où il est, en ms. */
export const JOIN_WAIT_MS = 3000;
const JOIN_POLL_MS = 250;

export function createBaladeKit(w: Wiring, departure: Pick<GroupDeparture, 'departBalade' | 'departing'>): { start(plan: GroupPlan): void } {
  const groups = w.group;
  const balade = new BaladeRide({
    now: () => performance.now(),
    say: (distanceM, pedalling) => w.world.sayDistance(distanceM, pedalling),
    members: () => groups.members(),
    selfSlot: () => w.world.slot,
  });
  /** La balade qu'on roule ; `undefined` hors balade. */
  let current: { id: string; durationS: number } | undefined;
  let help = 0;
  let line = '';

  const show = (text: string) => {
    if (text !== line) w.crowd.setGroupLine((line = text));
  };
  const stop = () => {
    balade.reset();
    if (!current) return;
    current = undefined;
    help = 0;
    line = '';
    w.boost = undefined;
    w.ridePanel.setFollowEnabled(!w.workoutSession.running);
  };

  // La salle : ce que les autres disent de leur distance (entendu dès avant le départ, pour qui arrive en retard).
  const previous = w.world.onGroup;
  w.world.onGroup = (msg) => {
    previous?.(msg);
    if (msg.type === 'groupDistance') balade.hear(msg.slot, msg.distanceM, msg.pedalling);
  };
  groups.on('left', stop);
  w.workoutSession.on('started', () => {
    if (current && !departure.departing) groups.leave('manual');
  });
  w.rideSession.on('tick', ({ snapshot, powerW }) => {
    if (!current) return;
    if (groups.group?.id !== current.id) return stop();
    if (groups.elapsedS() >= current.durationS) return groups.leave('ended');
    const out = balade.tick(snapshot.distanceM, powerW);
    help = out.help;
    show(baladeLine(groups.members().length, out.gapM, out.help));
  });

  function go(plan: GroupPlan, atM: number): void {
    const out = departure.departBalade(plan, atM);
    if (!out.ok) return groups.leave(out.reason);
    current = { id: plan.id, durationS: plan.workout.steps[0]!.durationS };
    help = 0;
    w.boost = () => 1 + help;
    // Pas de suivi en balade : c'est l'élastique qui tient le groupe.
    w.ridePanel.setFollowEnabled(false);
    show(baladeLine(groups.members().length, undefined, 0));
    w.log(`balade de groupe : ${plan.name}, départ à ${Math.round(atM)} m`);
  }

  return {
    start(plan) {
      if (groups.elapsedS() <= LATE_S) return go(plan, 0);
      const since = performance.now();
      const wait = () => {
        if (groups.group?.id !== plan.id) return; // quitté pendant l'attente
        const atM = balade.joinAt();
        if (atM === undefined && performance.now() - since < JOIN_WAIT_MS) return void setTimeout(wait, JOIN_POLL_MS);
        go(plan, atM ?? 0);
      };
      wait();
    },
  };
}
