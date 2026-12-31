import { HeardJerseys } from '../app/heard-jerseys';
import { RecordJersey } from '../app/record-jersey';
import type { SegmentsResponse } from '../infra/net/segments';
import type { Wiring } from './wiring';

/**
 * Mon maillot : les classements sans aucun segment demandé (server/segments.ts). Écrit ici plutôt qu'importé du client des
 * segments : partagé avec eux, celui-ci ferait un fragment de plus à annoncer au lancement, dont le budget est plein.
 */
async function fetchOwn(): Promise<SegmentsResponse | undefined> {
  try {
    const res = await fetch('/api/segments?ids=', { credentials: 'same-origin' });
    return res.ok ? ((await res.json()) as SegmentsResponse) : undefined;
  } catch {
    return undefined; // sans réseau : on garde ce qu'on sait
  }
}

/**
 * Les maillots des records : à pois rouges (montées) et vert (sprints). Ceux des autres viennent de la salle, le mien du
 * serveur ; la page n'en décide aucun. Chargé avec la présence (presence-kit.ts).
 */
export function startJerseys(w: Wiring): RecordJersey {
  const heard = new HeardJerseys();
  /** Le catalogue, au premier maillot à poser. */
  let dress: typeof import('../domain/progress/wardrobe/wardrobe').withRecordJersey | undefined;
  const lookOf = w.world.lookOf;
  w.world.lookOf = (slot) => (dress ? heard.dress(slot, lookOf(slot), dress) : lookOf(slot));
  w.world.onOther = (msg) => {
    const changed = heard.hear(msg);
    // La salle dit aussi le mien : s'il diffère de ce que je porte, je relis sans attendre (le serveur reste juge).
    const me = w.world.slot;
    if (msg.type === 'jerseys' && me !== undefined && heard.of(me) !== own.current) void own.refresh();
    if (!changed) return;
    void import('../domain/progress/wardrobe/wardrobe').then((m) => {
      dress = m.withRecordJersey;
      w.world.onLook?.();
    });
  };
  w.world.sendGroup({ type: 'jerseysChanged' }); // ce que la salle a dit avant que ce module soit là

  /** En roulant, seule la route se voit : le portrait (un second moteur 3D, la page figée) et le garage attendent la fin. */
  let later = false;
  const redress = () => {
    if (!w.rideSession.active) {
      later = false;
      w.dressSport(); // la route et le portrait
      return w.garageRedress?.();
    }
    later = true;
    void import('../domain/progress/wardrobe/wardrobe').then((m) => {
      const { bike, run } = m.kitsOf(w.wardrobe.current(), own.current, w.segmentJersey?.());
      void w.rideViews.view?.dress(bike, run);
    });
  };
  const own: RecordJersey = new RecordJersey({
    userId: () => w.accountUserId,
    fetch: fetchOwn,
    changed: () => {
      w.ownJersey = () => own.current;
      redress();
    },
  });
  w.segmentJerseyChanged = redress; // enfilé ou quitté au fil d'un segment
  w.recordsChanged = () => {
    void own.refresh();
    w.world.sendGroup({ type: 'jerseysChanged' });
  };
  w.rideSession.on('started', () => void own.refresh());
  w.rideSession.on('stopped', () => {
    if (later) redress();
  });
  // Une vue neuve est habillée de la tenue gardée (composition/wardrobe.ts) ; sans tenue gardée, le maillot se pose ici.
  w.rideViews.on('ready', () => {
    if (w.ownJersey) redress();
  });
  return own;
}
