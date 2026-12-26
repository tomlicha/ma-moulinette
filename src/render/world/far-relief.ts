import * as THREE from 'three/webgpu';
import { attribute, normalViewGeometry, varying, vec3 } from 'three/tsl';
import { cloudShade, distantFacets } from '../core/shade';
import { coverWithSnow, type SnowCover } from './snow-cover';
import type { WinterMask } from './winter';

/** L'attribut de sommet qui porte la couleur d'un relief vu de loin (`mountain-tone.ts`). */
export const FAR_COLOR = 'farColor';

/** La couleur vue de loin : une par facette, celle de son premier sommet, sans dégradé. */
export function farTone() {
  return varying(attribute(FAR_COLOR, 'vec3')).setInterpolation(THREE.InterpolationSamplingType.FLAT);
}

/**
 * La matière de tout relief vu de loin : une couleur par facette (celle de son premier sommet, sans dégradé : le même
 * style que les arbres, et pas de taches floues entre deux mailles de 96 ou 250 m), des facettes nettes (les mêmes que
 * celles du sol, au loin) et les ombres des nuages. Aucun bruit ni texture de sol calculés au pixel : c'est la plus grande surface de
 * l'image en montagne. Éclairage diffus seul (Lambert) : à cette rugosité, le reflet ne se voyait pas.
 */
export function farReliefMaterial(winter?: WinterMask, snow: SnowCover = { flat: [0.3, 0.6] }): THREE.MeshLambertNodeMaterial {
  const material = new THREE.MeshLambertNodeMaterial();
  material.colorNode = vec3(farTone().mul(cloudShade())) as unknown as NonNullable<THREE.MeshLambertNodeMaterial['colorNode']>;
  material.normalNode = distantFacets(normalViewGeometry) as unknown as NonNullable<THREE.MeshLambertNodeMaterial['normalNode']>;
  // Vue en hiver, la montagne est blanche elle aussi, jusqu'en bas ; seules les parois les plus raides restent sombres.
  if (winter) coverWithSnow(material, winter, snow);
  return material;
}
