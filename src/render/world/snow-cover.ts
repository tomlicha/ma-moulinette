import * as THREE from 'three/webgpu';
import { color, diffuseColor, float, mix, normalWorld, smoothstep } from 'three/tsl';
import type Node from 'three/src/nodes/core/Node.js';
import { PALETTE } from '../core/palette';
import type { WinterMask } from './winter';

export interface SnowCover {
  /** Inclinaison des faces, en normale verticale : nue en dessous de la première, toute blanche au-dessus de la seconde. */
  flat?: readonly [number, number];
  /** Part de neige que la surface accepte (1 : toute ; 0 : un trottoir, une grève). */
  amount?: Node<'float'>;
  /** La neige au soleil, sur une face à plat, et dans les creux, sur une face penchée. */
  tone?: THREE.Color;
  shade?: THREE.Color;
  /** Grain relatif de la neige (0 : unie), pour la neige tassée du pré. */
  grain?: Node<'float'>;
}

/**
 * La neige sur ce qui regarde le ciel : dessus des arbres, des rochers, des toits, prés à plat. Elle se pose **après**
 * la couleur propre de chaque instance et des sommets (`setupVariants` passe après `setupDiffuseColor`) : sur un érable
 * roux, elle reste blanche. Hors saison (`mask.active` faux), le matériau n'est pas touché.
 */
export function coverWithSnow(material: THREE.MeshStandardNodeMaterial, mask: WinterMask, o: SnowCover = {}): void {
  if (!mask.active || material.userData.snow === true) return;
  const [from, to] = o.flat ?? [0.55, 0.85];
  const up = normalWorld.y;
  const part = mask.node().mul(smoothstep(from, to, up)).mul(o.amount ?? float(1));
  let snow = mix(color(o.shade ?? PALETTE.snowShade), color(o.tone ?? PALETTE.snowLit), smoothstep(0.6, 1, up));
  if (o.grain) snow = snow.mul(float(1).add(o.grain));
  const variants = material.setupVariants.bind(material);
  material.setupVariants = (builder: unknown) => {
    (variants as (b: unknown) => void)(builder);
    diffuseColor.rgb.assign(mix(diffuseColor.rgb, snow, part));
  };
  material.userData.snow = true;
}
