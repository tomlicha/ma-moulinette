import type { RideView } from '../render/ride-view';
import type { RideViewLoader } from './ride-view-loader';

/**
 * La vue en place une fois prête à montrer sans rien compiler (`RideView.prepared`) : le départ du garage l'attend
 * (docs/superpowers/specs/2026-12-08-garage-vers-sortie-design.md). Lance la construction si rien n'est lancé. Une vue
 * refaite entre-temps (autre monde, GPU perdu) : on attend la suivante. Rejette quand on renonce à la vue. Chargé avec le
 * départ, à part du lancement.
 */
export function whenPrepared(loader: Pick<RideViewLoader, 'view' | 'gaveUp' | 'on' | 'start'>): Promise<RideView> {
  if (loader.gaveUp) return Promise.reject(new Error('vue 3D indisponible'));
  return new Promise<RideView>((resolve, reject) => {
    const offs: (() => void)[] = [];
    const finish = (settle: () => void) => {
      for (const off of offs) off();
      settle();
    };
    const wait = (view: RideView) =>
      view.prepared().then(
        () => loader.view === view && finish(() => resolve(view)),
        () => {}, // vue jetée ou perdue : la suivante est attendue (`ready`)
      );
    offs.push(loader.on('ready', (view) => void wait(view)));
    offs.push(loader.on('unavailable', (e) => finish(() => reject(e))));
    if (loader.view) void wait(loader.view);
    loader.start();
  });
}
