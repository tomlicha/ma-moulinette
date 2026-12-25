import { drain, type Steps } from '../../shared/util/background';
import { hash } from './building-parts';
import { PARKING_LIFT_M, placeOnStreet, SIDEWALK_LIFT_M, SLOT_M, SLOTS_PER_STEP, type Street, type StreetPlacement } from './street-layout';

/**
 * Ce que l'hiver ajoute à la rue des tronçons de ville : des règles seules. Des bancs de neige le long de la bordure,
 * une déneigeuse de temps en temps sur la bande, une chenillette plus rare sur le trottoir.
 */

/** Milieu d'un banc de neige, de la chenillette et de la déneigeuse (plus large qu'une voiture), depuis l'axe, en m. */
const BANK_LAT_M = 5.95;
const PLOW_LAT_M = 4.8;
const CHENILLETTE_LAT_M = 6.85;
const PLAIN = 0xffffff;
/**
 * La place à vérifier : la demi-largeur, à `reach` m devant et derrière. Bien moins que l'encombrement `RADIUS`, qui
 * écarte les voitures : un engin passe au ras des façades.
 */
const FOOTPRINT = { snowbank: { half: 0.4, reach: SLOT_M / 2 }, plow: { half: 1.1, reach: 2.2 }, chenillette: { half: 0.6, reach: 0.7 } } as const;

/** `free(x, z, r)` : la place est-elle libre ? `snow(x, z)` : la part d'hiver. */
export function winterItems(street: Street, free: (x: number, z: number, r: number) => boolean, snow: (x: number, z: number) => number = () => 1): StreetPlacement[] {
  return drain(winterItemsSteps(street, free, snow));
}

/** Les mêmes, par tranches : l'hiver multiplie les essais, ce qui figeait la page d'un bloc au lancement. */
export function* winterItemsSteps(
  street: Street,
  free: (x: number, z: number, r: number) => boolean,
  snow: (x: number, z: number) => number = () => 1,
): Steps<StreetPlacement[]> {
  const out: StreetPlacement[] = [];
  const slots = Math.floor((street.to - street.from) / SLOT_M);
  for (const side of [1, -1]) {
    const shift = side === 1 ? 0 : 29; // les deux côtés ne se répondent pas
    /** L'objet à cette place, s'il neige et si la place est libre d'un bout à l'autre. */
    const put = (part: keyof typeof FOOTPRINT, s: number, lat: number, lift: number) => {
      const item = placeOnStreet(street, part, s, side, lat, lift, PLAIN);
      if (snow(item.x, item.z) <= 0.5) return;
      const { half, reach } = FOOTPRINT[part];
      for (const d of [-reach, 0, reach]) {
        const p = placeOnStreet(street, part, s + d, side, lat, lift, PLAIN);
        if (!free(p.x, p.z, half)) return;
      }
      // Un banc sur deux est retourné : la même forme ne se répète pas à l'œil.
      if (part === 'snowbank' && hash(s, side * 7.1) < 0.5) {
        item.yaw += Math.PI;
        item.pitch = -item.pitch;
      }
      out.push(item);
    };
    for (let k = 0; k < slots; k++) {
      if (k % SLOTS_PER_STEP === 0) yield;
      const s = street.from + (k + 0.5) * SLOT_M;
      const at = k + shift;
      if (at % 97 === 11) put('plow', s, PLOW_LAT_M, PARKING_LIFT_M);
      if (at % 151 === 36) put('chenillette', s, CHENILLETTE_LAT_M, SIDEWALK_LIFT_M);
      put('snowbank', s, BANK_LAT_M, PARKING_LIFT_M);
    }
  }
  return out;
}
