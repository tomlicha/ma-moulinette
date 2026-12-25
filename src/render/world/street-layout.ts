import { drain, type Steps } from '../../shared/util/background';
import { hash } from './building-parts';

/**
 * Ce qui se pose dans la rue des tronçons de ville, et où : des règles seules, sans rien dessiner. La coupe, depuis
 * l'axe : chaussée (3,5 m), bande de stationnement, bordure, trottoir. `city-streets.ts` pose les objets en instances.
 */

/** Bord extérieur de la bande de stationnement, de la bordure et du trottoir, depuis l'axe, en m. */
export const PARKING_OUT_M = 5.6;
export const CURB_OUT_M = 5.8;
export const SIDEWALK_OUT_M = 7.6;
/** Milieu d'une voiture garée, et du mobilier du trottoir, depuis l'axe, en m. */
const PARKED_LAT_M = 4.65;
const FURNITURE_LAT_M = 6.9;
/** Hauteur au-dessus de la route : la chaussée de la bande, et le dessus du trottoir, en m. */
export const PARKING_LIFT_M = 0.03;
export const SIDEWALK_LIFT_M = 0.16;
/** Une place le long du trottoir, en m. */
export const SLOT_M = 6;
/** Part des places libres de tout occupées par une voiture. */
const PARKED = 0.52;

export type StreetPart = 'sedan' | 'hatch' | 'suv' | 'bixi' | 'shelter' | 'bench' | 'hydrant' | 'mailbox' | 'cones' | 'steam'
  // Aux carrefours et dans les ruelles (`junction-items.ts`).
  | 'light' | 'stop' | 'stopline' | 'barrier' | 'woodfence' | 'shed' | 'bush'
  // Les signatures de Montréal : panneaux empilés le long du trottoir, terrasses devant les cafés (`terraces.ts`).
  | 'signs' | 'terrace'
  // L'hiver (`winter-street.ts`).
  | 'snowbank' | 'plow' | 'chenillette';

/** Un tronçon de rue : de `from` à `to` mètres le long de sa route. `heightAt` : le dessus de la chaussée. */
export interface Street {
  from: number;
  to: number;
  pointAt(s: number): { x: number; z: number };
  headingAt(s: number): number;
  heightAt(s: number): number;
}

/** Un objet posé. Repère de l'objet : `+z` le long de la route, `+x` vers la chaussée, pied en y = 0. */
export interface StreetPlacement {
  part: StreetPart;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Inclinaison autour de son x, pour suivre la pente, en rad. */
  pitch: number;
  color: number;
}

const CAR_COLORS = [0xd9433b, 0x2f6fd0, 0xf2f2ee, 0x3c424c, 0xb9c0c8, 0x2f9a78, 0xf0a93b, 0x7a4a9c];
/** La couleur d'instance ne change rien : les teintes sont portées par les sommets. */
const PLAIN = 0xffffff;
/** Demi-encombrement de chaque objet, pour la place qu'il lui faut, en m. */
export const RADIUS: Record<StreetPart, number> = { sedan: 1.1, hatch: 1.1, suv: 1.1, bixi: 2.5, shelter: 1.2, bench: 0.8, hydrant: 0.4, mailbox: 0.6, cones: 1.1, steam: 0.8, light: 0.3, stop: 0.3, stopline: 1.3, barrier: 1.1, woodfence: 1.2, shed: 1.8, bush: 0.4, signs: 0.3, terrace: 1.2, snowbank: 0.5, plow: 4.6, chenillette: 1.4 };

/**
 * Un objet à l'abscisse `s` du côté `side` (1 ou -1), à `lat` de l'axe et `lift` au-dessus de la chaussée, incliné comme
 * la route ; son `+x` vers la chaussée.
 */
export function placeOnStreet(street: Street, part: StreetPart, s: number, side: number, lat: number, lift: number, color: number): StreetPlacement {
  const p = street.pointAt(s);
  const h = street.headingAt(s);
  // À droite de la route, `+z` regarde vers l'avant ; à gauche, vers l'arrière.
  const forward = side === -1 ? 1 : -1;
  const rise = (street.heightAt(s + 1) - street.heightAt(s - 1)) / 2;
  return { part, x: p.x + Math.sin(h) * lat * side, y: street.heightAt(s) + lift, z: p.z - Math.cos(h) * lat * side, yaw: Math.PI / 2 - h + (side === -1 ? 0 : Math.PI), pitch: -Math.atan(rise * forward), color };
}

/** Emplacements essayés entre deux `yield` : de quoi garder chaque tranche sous quelques ms, même en hiver. */
export const SLOTS_PER_STEP = 4;

/** Les objets d'un tronçon de rue, d'un bloc (tests, outils). */
export function streetItems(street: Street, free: (x: number, z: number, r: number) => boolean): StreetPlacement[] {
  return drain(streetItemsSteps(street, free));
}

/** Les objets d'un tronçon de rue, par tranches. `free` : la place est-elle libre (ni immeuble, ni autre chaussée) ? */
export function* streetItemsSteps(street: Street, free: (x: number, z: number, r: number) => boolean): Steps<StreetPlacement[]> {
  const out: StreetPlacement[] = [];
  const slots = Math.floor((street.to - street.from) / SLOT_M);
  for (const side of [1, -1]) {
    // Les deux trottoirs ne se répondent pas : abribus et stations y sont décalés.
    const shift = side === 1 ? 0 : 17;
    const at = (k: number) => k + shift;
    const shelterAt = (k: number) => at(k) % 44 === 9;
    const bixiAt = (k: number) => at(k) % 52 === 30;
    const put = (part: StreetPart, s: number, lat: number, lift: number, color: number) => {
      const item = placeOnStreet(street, part, s, side, lat, lift, color);
      if (free(item.x, item.z, RADIUS[part])) out.push(item);
    };
    for (let k = 0; k < slots; k++) {
      if (k % SLOTS_PER_STEP === 0) yield;
      const s = street.from + (k + 0.5) * SLOT_M;
      const r = hash(s * 0.37 + side * 11.3, s * 0.11 - side * 3.1);
      const stop = [k - 1, k, k + 1].some((n) => n >= 0 && n < slots && (shelterAt(n) || bixiAt(n)));
      if (shelterAt(k)) put('shelter', s, FURNITURE_LAT_M, SIDEWALK_LIFT_M, PLAIN);
      else if (at(k) % 12 === 3) put('bench', s, FURNITURE_LAT_M, SIDEWALK_LIFT_M, PLAIN);
      else if (at(k) % 15 === 8) put('hydrant', s, PARKING_OUT_M + 0.6, SIDEWALK_LIFT_M, PLAIN);
      else if (at(k) % 34 === 21) put('mailbox', s, FURNITURE_LAT_M, SIDEWALK_LIFT_M, PLAIN);
      else if (at(k) % 10 === 6) put('signs', s, PARKING_OUT_M + 0.55, SIDEWALK_LIFT_M, PLAIN);
      // La bande de stationnement : rien devant un abribus ni une station.
      if (bixiAt(k)) put('bixi', s, PARKED_LAT_M, PARKING_LIFT_M, PLAIN);
      else if (stop) continue;
      else if (at(k) % 83 === 47) put('steam', s, PARKED_LAT_M, PARKING_LIFT_M, PLAIN);
      else if (at(k) % 37 === 13) put('cones', s, PARKED_LAT_M, PARKING_LIFT_M, PLAIN);
      else if (r < PARKED) {
        const kind = hash(s * 0.73, side * 5.9 + s);
        const jitter = (hash(s, side) - 0.5) * 0.8;
        put(kind < 0.4 ? 'sedan' : kind < 0.75 ? 'hatch' : 'suv', s + jitter, PARKED_LAT_M, PARKING_LIFT_M, CAR_COLORS[Math.floor(hash(side * 2.7 + s, s * 0.53) * CAR_COLORS.length)]!);
      }
    }
  }
  return out;
}
