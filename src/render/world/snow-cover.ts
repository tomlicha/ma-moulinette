import * as THREE from 'three/webgpu';
import { color, diffuseColor, float, mix, normalWorld, smoothstep, vec4 } from 'three/tsl';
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

/** Les toits : la neige ne tient que sur les faces presque à plat, pas sur les murs. */
export const ROOF_SNOW: SnowCover = { flat: [0.7, 0.92] };

/**
 * La neige sur ce qui regarde le ciel : dessus des arbres, des rochers, des toits, prés à plat. Elle se pose **après**
 * la couleur propre de chaque instance et des sommets (à la fin de `setupDiffuseColor`, qui les multiplie) : sur un
 * érable roux, elle reste blanche. Hors saison (`mask.active` faux), le matériau n'est pas touché.
 *
 * Deux pièges de three.js : une couleur posée dans `setupVariants` est perdue ; et la clé du cache des programmes ne voit
 * pas les nœuds tenus par une fonction. `snowKey`, propriété propre du matériau, entre dans cette clé : deux neiges
 * différentes n'ont jamais le même programme.
 */
export function coverWithSnow(material: THREE.MeshStandardNodeMaterial, mask: WinterMask, o: SnowCover = {}): void {
  if (!mask.active || material.userData.snow === true) return;
  const [from, to] = o.flat ?? [0.55, 0.85];
  const up = normalWorld.y;
  const part = mask.node().mul(smoothstep(from, to, up)).mul(o.amount ?? float(1));
  let snow = mix(color(o.shade ?? PALETTE.snowShade), color(o.tone ?? PALETTE.snowLit), smoothstep(0.6, 1, up));
  if (o.grain) snow = snow.mul(float(1).add(o.grain));
  const diffuse = material.setupDiffuseColor.bind(material) as (builder: unknown) => void;
  material.setupDiffuseColor = ((builder: unknown) => {
    diffuse(builder);
    diffuseColor.assign(vec4(mix(diffuseColor.rgb, snow, part), diffuseColor.a));
  }) as typeof material.setupDiffuseColor;
  const id = (n?: Node<'float'>) => (n ? `#${n.id}` : '-');
  (material as unknown as { snowKey: string }).snowKey = `neige ${from} ${to} ${(o.tone ?? PALETTE.snowLit).getHex()} ${(o.shade ?? PALETTE.snowShade).getHex()} ${id(o.amount)} ${id(o.grain)}`;
  material.userData.snow = true;
}
