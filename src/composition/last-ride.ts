import type { Wiring } from './wiring';

/**
 * La sauvegarde de la dernière sortie (app/last-ride-backup.ts) et son accès sur l'accueil. Comme le carnet, son code est
 * chargé à part ; le compte et les sorties terminées attendent son arrivée et lui parviennent dans l'ordre.
 */
export function composeLastRide(w: Wiring): void {
  const kit = import('./last-ride-kit')
    .then(({ createLastRideKit }) => createLastRideKit(w))
    .catch((e) => {
      w.log(`dernière sortie indisponible : ${e instanceof Error ? e.message : e}`);
      return undefined;
    });
  type Kit = NonNullable<Awaited<typeof kit>>;
  const use = (act: (k: Kit) => void) => void kit.then((k) => k && act(k));

  w.lastRideAccount = (account) => use((k) => k.account(account));
  w.exporter.on('recorded', (rec, names, outing) => use((k) => k.record(rec, names, outing)));
}
