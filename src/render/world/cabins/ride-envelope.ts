/**
 * Ce qu'un trajet en cabine (ascenseur, téléphérique) fait monter puis redescendre, selon la seule part du trajet faite
 * (0 à 1) : aucun état, une sortie reprise au milieu montre la même image.
 */

/** Part du trajet pendant laquelle le voile tombe, puis se lève. */
const VEIL_FADE = 0.16;
/** Aux deux bouts, la caméra reste celle de poursuite sur cette part ; puis elle prend du recul sur la suivante. */
const SWELL_HOLD = 0.06;
const SWELL_FADE = 0.24;

const smooth = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/** Monte sur `[hold, hold + fade]` depuis chaque bout ; 0 hors du trajet. */
function plateau(progress: number, hold: number, fade: number): number {
  if (!(progress > 0 && progress < 1)) return 0;
  return smooth((Math.min(progress, 1 - progress) - hold) / fade);
}

/** La force du ciel cosmique : 0 le ciel du parcours, 1 en pleine galaxie. */
export function cosmicVeil(progress: number): number {
  return plateau(progress, 0, VEIL_FADE);
}

/** Ce que la caméra prend de recul, de 0 à 1. */
export function rideSwell(progress: number): number {
  return plateau(progress, SWELL_HOLD, SWELL_FADE);
}

/**
 * La hauteur visée juste avant d'embarquer : le point visé, `windowM` devant, est alors déjà sur le trajet (des centaines
 * de mètres plus haut ou plus bas), et la caméra ne montrerait que le ciel. On reste sur la gare (`stationY`), puis on
 * rejoint la visée dans la cabine (`cabinY`) à mesure que les `toStartM` mètres restants fondent.
 */
export function boardingLookY(stationY: number, cabinY: number, toStartM: number, windowM: number): number {
  return stationY + (cabinY - stationY) * smooth(1 - toStartM / windowM);
}
