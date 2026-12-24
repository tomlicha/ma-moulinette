import { hash } from './building-parts';
import { PARKED_LAT_M, PARKING_LIFT_M, placeOnStreet, RADIUS, SIDEWALK_LIFT_M, SLOT_M, type Street, type StreetPart, type StreetPlacement } from './street-layout';

/**
 * Ce que l'hiver ajoute à la rue des tronçons de ville : des règles seules. Des bancs de neige le long de la bordure,
 * une déneigeuse de temps en temps sur la bande, une chenillette plus rare sur le trottoir.
 */

/** Milieu d'un banc de neige, et de la chenillette, depuis l'axe, en m. */
const BANK_LAT_M = 5.95;
const CHENILLETTE_LAT_M = 6.85;
const PLAIN = 0xffffff;

/** `free(x, z, r)` : la place est-elle libre ? `snow(x, z)` : la part d'hiver. */
export function winterItems(
  street: Street,
  free: (x: number, z: number, r: number) => boolean,
  snow: (x: number, z: number) => number = () => 1,
): StreetPlacement[] {
  const out: StreetPlacement[] = [];
  const slots = Math.floor((street.to - street.from) / SLOT_M);
  for (const side of [1, -1]) {
    const shift = side === 1 ? 0 : 29; // les deux côtés ne se répondent pas
    /** L'objet à cette place, s'il neige et s'il est libre à `reach` m devant et derrière. */
    const put = (part: StreetPart, s: number, lat: number, lift: number, reach = 0) => {
      const item = placeOnStreet(street, part, s, side, lat, lift, PLAIN);
      if (snow(item.x, item.z) <= 0.5) return;
      for (const d of reach ? [-reach, 0, reach] : [0]) {
        const p = placeOnStreet(street, part, s + d, side, lat, lift, PLAIN);
        if (!free(p.x, p.z, RADIUS[part])) return;
      }
      // Un banc sur deux est retourné : la même forme ne se répète pas à l'œil.
      if (part === 'snowbank' && hash(s, side * 7.1) < 0.5) item.yaw += Math.PI;
      if (part === 'snowbank' && hash(s, side * 7.1) < 0.5) item.pitch = -item.pitch;
      out.push(item);
    };
    for (let k = 0; k < slots; k++) {
      const s = street.from + (k + 0.5) * SLOT_M;
      const at = k + shift;
      if (at % 47 === 11) put('plow', s, PARKED_LAT_M, PARKING_LIFT_M);
      if (at % 61 === 36) put('chenillette', s, CHENILLETTE_LAT_M, SIDEWALK_LIFT_M);
      put('snowbank', s, BANK_LAT_M, PARKING_LIFT_M, SLOT_M / 2);
    }
  }
  return out;
}
