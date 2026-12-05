import * as THREE from 'three/webgpu';
import type { Kit } from '../core/region-material';
import { hueOf } from './others-model';

// À part de `others.ts` : le garage habille ses amis sans charger le code du monde.

/** Maillot d'un coureur : une teinte par place, espacées par le nombre d'or pour que deux voisins se distinguent. */
export function kitFor(slot: number): Kit {
  const hue = hueOf(slot);
  const jersey = new THREE.Color().setHSL(hue, 0.7, 0.52).getHex();
  const frame = new THREE.Color().setHSL((hue + 0.5) % 1, 0.55, 0.42).getHex();
  return { jersey: { color: jersey }, frame: { color: frame } };
}
