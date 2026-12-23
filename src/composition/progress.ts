import { byId as $ } from '../ui/shared/dom';
import type { Wiring } from './wiring';

/**
 * La progression à l'écran (docs/design/progression.md) : le niveau sur la pastille du coureur, l'écran Progression qu'elle
 * ouvre, les points du récapitulatif, la barre de niveau en route. Le reste est chargé à part (budget du lancement).
 */
export function composeProgress(w: Wiring): void {
  const kit = import('./progress-kit')
    .then(({ createProgressKit }) => createProgressKit(w))
    .catch((e) => {
      w.log(`progression indisponible : ${e instanceof Error ? e.message : e}`);
      return undefined;
    });

  w.progressChanged = () => void kit.then((k) => k?.refresh());
  w.progressLive = (rideId) => void kit.then((k) => k?.live(rideId));
  w.progressTally = (entry) => void kit.then((k) => k?.tally(entry));
  // Au tour suivant : une séance qui finit ouvre le récapitulatif avant que le carnet n'ait entendu qu'elle est finie.
  w.progressRecap = (fromMs, toMs) =>
    void setTimeout(() => void w.rideLogSettled().then(async () => (await kit)?.recap(fromMs, toMs)));
  // La pastille du coureur ouvre la progression (la fiche y a son bouton) ; à défaut de progression, la fiche.
  $('home-rider-open').addEventListener('click', () =>
    void kit.then((k) => {
      if (k) k.open();
      else if (!w.openGarageRider?.()) w.riderProfile.open();
    }),
  );
}
