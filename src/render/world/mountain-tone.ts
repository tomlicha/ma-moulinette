import * as THREE from 'three/webgpu';
import { fbm, smoothstep } from '../core/noise';
import { PALETTE } from '../core/palette';
import { rockiness, treelineFactor } from './vegetation';

/**
 * La couleur d'un versant vu de loin. Une seule règle pour les trois reliefs d'une sortie (le relief lointain du réseau,
 * les massifs mesurés, la chaîne inventée) : sans elle, chacun avait ses verts et ses altitudes, et on voyait les coutures.
 *
 * `eco` est l'étage de végétation (`WorldLayout.ecoAlt`) : la limite des arbres y tombe à 340 quelle que soit la région.
 */
export interface Slope {
  x: number;
  z: number;
  eco: number;
  /** Composante verticale de la normale du versant tel qu'il est dessiné. */
  ny: number;
  /** Couvert forestier (`forestCover`), de 0 à 1 ; la limite des arbres est appliquée ici. */
  woods: number;
  /** Part de vraie montagne (`WorldLayout.realWeight`). */
  wild: number;
  /** Part des feuillus en couleurs d'automne (`WorldLayout.fallAt`). */
  fall: number;
}

/** La roche l'emporte entre ces deux étages, même à plat. */
const ROCK_ECO = { from: 380, to: 480 } as const;
/** Ligne des neiges éternelles : 2 950 m à l'Alpe d'Huez. */
export const SNOW_ECO = 570;
/** La chaîne inventée compte en hauteur à l'image : sa neige commence à 880 m, soit `SNOW_ECO`. */
export const CHAIN_ECO = SNOW_ECO / 880;

/** Le ton moyen des parois : celui vers lequel la roche dessinée au pixel se fond au loin (`cliffRock`). */
const FAR_ROCK = PALETTE.cliff.clone().lerp(PALETTE.cliffLight, 0.2).lerp(PALETTE.cliffDark, 0.08);

const meadow = new THREE.Color();
const rock = new THREE.Color();
const canopy = new THREE.Color();

export function mountainTone(s: Slope, out: THREE.Color): THREE.Color {
  const { x, z, eco, ny, wild } = s;
  // Pré par grandes plaques : des mailles de 96 à 250 m ne portent rien de plus fin sans grésiller.
  meadow.copy(PALETTE.grassDark).lerp(PALETTE.grassLight, 0.15 + 0.4 * smoothstep(-0.35, 0.35, fbm(x * 0.0016, z * 0.0016, 2)));
  out.copy(meadow);

  const woods = s.woods * treelineFactor(eco);
  if (woods > 0) {
    canopy.copy(PALETTE.canopy);
    if (s.fall > 0) {
      const stand = fbm(x * 0.0037 + 51.3, z * 0.0037 + 88.1, 2);
      canopy.lerp(PALETTE.maple[stand < -0.1 ? 0 : stand < 0.15 ? 1 : 2]!, 0.75 * s.fall);
    }
    out.lerp(canopy, 0.7 * woods);
  }

  out.lerp(PALETTE.alpage, 0.85 * smoothstep(240, 330, eco + 20 * fbm(x * 0.004, z * 0.004, 2)));

  // Roche : en altitude, et sur les faces raides (dès 40° dans le pays inventé, dès 48° dans une vraie montagne).
  const steep = Math.max(rockiness(ny) * (1 - wild), 0.9 * smoothstep(0.66, 0.5, ny) * wild);
  const bare = Math.max(smoothstep(ROCK_ECO.from, ROCK_ECO.to, eco), steep);
  if (bare > 0) {
    rock.copy(FAR_ROCK).lerp(PALETTE.cliffDark, 0.45 * smoothstep(-0.3, 0.4, fbm(x * 0.003 + 7, z * 0.003 - 2, 2)));
    out.lerp(rock, bare);
  }

  const line = SNOW_ECO + 30 * fbm(x * 0.0007, z * 0.0007, 2);
  return out.lerp(PALETTE.snow, smoothstep(line - 25, line + 25, eco) * smoothstep(0.45, 0.6, ny));
}
