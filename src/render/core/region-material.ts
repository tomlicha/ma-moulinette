import * as THREE from 'three/webgpu';
import { attribute, float, int, mix, normalView, normalWorld, positionLocal, positionViewDirection, reflectVector, smoothstep, uniform, uniformArray, vec3 } from 'three/tsl';
import type { Glasses } from '../../domain/progress/wardrobe/glasses';
import type { Logo } from '../../domain/progress/wardrobe/pieces';
import { DEFAULT_FINISH, GLASSES_REGIONS, REGION, REGION_NAMES, type Finish, type RegionName } from './asset-contract';

/** Les couleurs d'une tenue, zone par zone, et le modèle de lunettes porté (absent : le grand écran). */
export type Kit = Partial<Record<RegionName, Partial<Finish>>> & { glasses?: Glasses; logo?: Logo };

/** Zones des lunettes qui suivent la couleur choisie pour celles du grand écran. */
export const FOLLOWS: Partial<Record<RegionName, RegionName>> = { lensHalf: 'lens', lensRound: 'lens', eyewearHalf: 'eyewear' };

/**
 * Pour chaque zone, 1 si elle se dessine, 0 si elle appartient à une paire de lunettes qu'on ne porte pas, ou si
 * `only` est donné et ne la nomme pas (une pièce seule, pour sa vignette).
 */
export function shownOf(kit: Kit, only?: readonly RegionName[]): number[] {
  const worn = kit.glasses ?? 'shield';
  const hidden = new Set<RegionName>();
  for (const [model, { lens, frame }] of Object.entries(GLASSES_REGIONS)) if (model !== worn) hidden.add(lens).add(frame);
  const kept = only && new Set(only);
  return REGION_NAMES.map((name) => (hidden.has(name) || (kept && !kept.has(name)) ? 0 : 1));
}

/** Part de la lumière directe que garde un creux entièrement occulté : le relief se lit même en plein soleil. */
const AO_DIRECT_FLOOR = 0.55;
/** Force du liseré de contre-jour. */
const RIM_STRENGTH = 0.55;
/**
 * Rougeur de la peau (lèvres, joues, bout du nez) : facteur appliqué à la couleur de peau là où la teinte `_tint.x`
 * vaut 1. `_tint.y` mène la peau vers la couleur des cheveux (sourcils, au bord adouci).
 */
export const FLUSH: readonly [number, number, number] = [1.0, 0.8, 0.78];
/**
 * Couleur des sourcils, relative à celle des cheveux : plus sombre, comme des poils clairsemés sur leur ombre. Peints
 * sur la peau, à la couleur des cheveux, ils se lisaient comme une ombre portée et non comme des sourcils.
 */
export const BROW_SHADE = 0.4;
/** Reflet des verres : de face, et ce qui s'y ajoute vers les bords. */
const LENS_SHEEN = { face: 0.45, edge: 0.3 };
/** Part du liseré gardée sur la peau. */
const SKIN_RIM = 0.3;
const LENSES = new Set<RegionName>(['lens', 'lensHalf', 'lensRound']);

/**
 * La finition de chaque zone pour cette tenue. La tige de la chaussure de running prend les chaussures choisies au
 * vestiaire ; sans choix, la couleur du maillot.
 */
export function finishesOf(kit: Kit): Finish[] {
  const jersey = kit.jersey?.color === undefined ? undefined : { color: kit.jersey.color };
  return REGION_NAMES.map((name) => {
    const follows = FOLLOWS[name];
    return { ...DEFAULT_FINISH[name], ...(name === 'runUpper' ? (kit.shoe ?? jersey) : undefined), ...(follows ? kit[follows] : undefined), ...kit[name] };
  });
}

/**
 * Matière à zones : chaque sommet porte le numéro de sa zone (`_region`), la matière y lit couleur, rugosité et
 * métal dans trois tableaux. Un coureur entier (corps, vêtements, vélo) se dessine ainsi avec une seule matière
 * et se recolore en changeant les tableaux, sans dupliquer le modèle.
 *
 * Deux touches donnent le rendu arcade, sans passe de rendu supplémentaire :
 * - l'occlusion ambiante précalculée (`_ao`) assombrit les creux, sur la lumière ambiante et un peu sur la directe ;
 * - un liseré de contre-jour, teinté par le ciel, éclaire les bords de la silhouette tournés vers le haut : le
 *   coureur se détache de la route et du décor.
 */
export class RegionMaterial extends THREE.MeshStandardNodeMaterial {
  /** Couleurs des zones, modifiables en place (maillot d'équipe, couleur du vélo). */
  readonly regionColors: THREE.Color[];
  /** Teinte du liseré : la couleur du ciel de la scène. */
  readonly rimColor = uniform(new THREE.Color(0xcfe4ff));
  private readonly regionRoughness: number[];
  private readonly regionMetalness: number[];
  private readonly regionShown: number[];
  /** Prévenu à chaque repeinte (avec les zones seules dessinées, le cas échéant) : l'écusson du maillot suit la tenue (`ChestLogo`). */
  onPaint?: (kit: Kit, only?: readonly RegionName[]) => void;
  private kit: Kit = {};

  /** La dernière tenue peinte : un personnage qui change de modèle la remet sur le nouveau (écusson compris). */
  get worn(): Kit {
    return this.kit;
  }

  /**
   * Repeint les zones en place : une zone absente de la tenue reprend sa finition d'origine ; met les lunettes portées.
   * `only` : seules ces zones se dessinent (la photo d'une pièce seule).
   */
  paint(kit: Kit, only?: readonly RegionName[]): void {
    this.kit = kit;
    finishesOf(kit).forEach((f, i) => {
      this.regionColors[i]!.set(f.color);
      this.regionRoughness[i] = f.roughness;
      this.regionMetalness[i] = f.metalness;
    });
    shownOf(kit, only).forEach((s, i) => (this.regionShown[i] = s));
    this.onPaint?.(kit, only);
  }

  constructor(kit: Kit = {}) {
    super();
    this.kit = kit;
    const finishes = finishesOf(kit);
    this.regionColors = finishes.map((f) => new THREE.Color(f.color));
    this.regionRoughness = finishes.map((f) => f.roughness);
    this.regionMetalness = finishes.map((f) => f.metalness);
    this.regionShown = shownOf(kit);
    const region = int(attribute('_region', 'float').add(0.5));
    // Les lunettes qu'on ne porte pas : leurs sommets sont repliés sur un point (ni dessin, ni ombre portée).
    type PositionNode = NonNullable<THREE.MeshStandardNodeMaterial['positionNode']>;
    this.positionNode = positionLocal.mul(uniformArray(this.regionShown, 'float').element(region) as unknown as ReturnType<typeof float>) as unknown as PositionNode;
    type ColorNode = NonNullable<THREE.MeshStandardNodeMaterial['colorNode']>;
    type FloatNode = NonNullable<THREE.MeshStandardNodeMaterial['roughnessNode']>;
    // L'élément d'un tableau d'uniformes n'a pas de type de nœud précis : on le déclare comme un vecteur de couleur.
    const colors = uniformArray(this.regionColors, 'color');
    const base = colors.element(region) as unknown as ReturnType<typeof vec3>;
    const ao = attribute('_ao', 'float');
    // Peau nuancée (tools/assets/mesh.ts, `tint`) : sur la seule zone de peau.
    const skinTint = attribute('_tint', 'vec2');
    const onSkin = uniformArray(REGION_NAMES.map((n) => (n === 'skin' ? 1 : 0)), 'float').element(region) as unknown as ReturnType<typeof float>;
    const hair = colors.element(int(REGION.hair)) as unknown as ReturnType<typeof vec3>;
    const flushed = base.mul(mix(vec3(1, 1, 1), vec3(...FLUSH), skinTint.x));
    const toned = mix(base, mix(flushed, hair.mul(BROW_SHADE), skinTint.y), onSkin);
    this.colorNode = toned.mul(mix(float(AO_DIRECT_FLOOR), float(1), ao)) as unknown as ColorNode;
    this.aoNode = ao as unknown as FloatNode;
    this.roughnessNode = uniformArray(this.regionRoughness, 'float').element(region) as unknown as FloatNode;
    this.metalnessNode = uniformArray(this.regionMetalness, 'float').element(region) as unknown as FloatNode;

    // Liseré : fort là où la surface fuit le regard, et seulement sur les faces tournées vers le ciel.
    const grazing = float(1).sub(normalView.dot(positionViewDirection).saturate()).pow(3);
    const skyward = smoothstep(-0.35, 0.55, normalWorld.y);
    const tint = mix(base, this.rimColor, 0.55);
    // Sur la peau, un liseré plus discret : fort, il traçait des traits clairs sur les arêtes vives du visage (flancs
    // du nez, angle de la mâchoire).
    const rim = tint.mul(grazing.mul(skyward).mul(ao).mul(RIM_STRENGTH).mul(mix(float(1), float(SKIN_RIM), onSkin)));
    // Verres : un reflet de Fresnel, plus fort vers les bords et sur les faces tournées vers le ciel, teinté du verre et
    // du ciel : le verre se lit comme un verre, même sans carte d'environnement.
    const glassy = uniformArray(REGION_NAMES.map((n) => (LENSES.has(n) ? 1 : 0)), 'float').element(region) as unknown as ReturnType<typeof float>;
    const fresnel = float(1).sub(normalView.dot(positionViewDirection).saturate()).pow(2);
    // Le ciel reflété : clair quand le verre renvoie vers le haut, sombre vers le sol ; un dégradé sur toute la largeur.
    const sky = smoothstep(-0.9, 0.5, reflectVector.y);
    const sheen = mix(base, this.rimColor, 0.75).mul(fresnel.mul(LENS_SHEEN.edge).add(LENS_SHEEN.face).mul(sky).mul(glassy));
    this.emissiveNode = rim.add(sheen) as unknown as ColorNode;
  }
}
