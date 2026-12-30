import * as THREE from 'three/webgpu';
import { attribute, float, int, mix, normalView, normalWorld, positionLocal, positionViewDirection, reflectVector, smoothstep, uniform, uniformArray, vec3 } from 'three/tsl';
import type { Logo, Shape } from '../../domain/progress/wardrobe/pieces';
import { DEFAULT_FINISH, GLASSES_REGIONS, REGION, REGION_NAMES, type Finish, type RegionName } from './asset-contract';

/**
 * Les couleurs d'une tenue, zone par zone, et les formes portées : le modèle de lunettes (absent : le grand écran), le
 * vélo (absent : celui de route) et ses options.
 */
export type Kit = Partial<Record<RegionName, Partial<Finish>>> &
  Shape & {
    logo?: Logo;
    /** Le nom au dos de la combinaison, pour un autre coureur ; absent : le mien (`wearer-name.ts`). */
    wearer?: string;
  };

/** Zones qui suivent la couleur choisie pour une autre : les lunettes pour le grand écran, les autres coques pour le casque. */
export const FOLLOWS: Partial<Record<RegionName, RegionName>> = { lensHalf: 'lens', lensRound: 'lens', eyewearHalf: 'eyewear', shell: 'helmet', shellAlt: 'helmetAlt', visor: 'lens', leather: 'helmet' };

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

/** Les zones de chair : la peau, et celle des gants quand on roule mains nues (elle est alors la main elle-même). */
export function fleshOf(kit: Kit): number[] {
  return REGION_NAMES.map((name) => (name === 'skin' || (name === 'glove' && !kit.glove) ? 1 : 0));
}

/** Part de la lumière directe que garde un creux entièrement occulté : le relief se lit même en plein soleil. */
const AO_DIRECT_FLOOR = 0.55;
/** Force du liseré de contre-jour. */
const RIM_STRENGTH = 0.55;
/**
 * La chair (peau et yeux) s'éclaire plus doucement que le reste : des creux à peine assombris, et une lumière d'appoint
 * à la couleur de la peau, dosée sur la clarté du ciel (elle s'éteint avec le jour). Sans elle le visage sortait hâlé et
 * dur, les yeux éteints.
 */
const SOFT = { aoFloor: 0.9, aoAmbient: 0.4, fill: 0.34, eyeFill: 0.55, hairFill: 0.22, greying: 0.18 };
const EYES = new Set<RegionName>(['eyeWhite', 'iris']);
const LUMA = [0.2126, 0.7152, 0.0722] as const;
/** La visière, miroir sans carte d'environnement : la teinte des verres, moins métallique pour rester vive. */
const VISOR_METALNESS = 0.2;
/** La visière, bien plus grande qu'un verre, garde moins de reflet : il la délavait. */
const VISOR_SHEEN = 0.3;
/** Reflet des verres : de face, et ce qui s'y ajoute vers les bords. */
const LENS_SHEEN = { face: 0.45, edge: 0.3 };
/** Part du liseré gardée sur la peau. */
const SKIN_RIM = 0.3;
const LENSES = new Set<RegionName>(['lens', 'lensHalf', 'lensRound', 'visor']);

/**
 * La finition de chaque zone pour cette tenue. La tige de la chaussure de running prend les chaussures choisies au
 * vestiaire ; sans choix, la couleur du maillot.
 */
export function finishesOf(kit: Kit): Finish[] {
  const jersey = kit.jersey?.color === undefined ? undefined : { color: kit.jersey.color };
  return REGION_NAMES.map((name) => {
    // Mains nues : la zone des gants suit la peau de ce coureur.
    const follows = FOLLOWS[name] ?? (name === 'glove' && !kit.glove ? 'skin' : undefined);
    const finish = { ...DEFAULT_FINISH[name], ...(name === 'runUpper' ? (kit.shoe ?? jersey) : undefined), ...(follows ? kit[follows] : undefined), ...kit[name] };
    return name === 'visor' ? { ...finish, metalness: VISOR_METALNESS } : finish;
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
  private readonly regionSkin: number[];
  /** Prévenu à chaque repeinte (avec les zones seules dessinées, le cas échéant) : l'écusson du maillot suit la tenue (`ChestLogo`). */
  onPaint?: (kit: Kit, only?: readonly RegionName[]) => void;
  /** Prévenu à chaque repeinte : la coque d'un autre modèle de casque suit la tenue (`HelmetSwap`). */
  onShape?: (kit: Kit) => void;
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
    fleshOf(kit).forEach((s, i) => (this.regionSkin[i] = s));
    this.onPaint?.(kit, only);
    this.onShape?.(kit);
  }

  /** Cache des zones jusqu'à la prochaine repeinte : la coque d'origine sous celle d'un autre modèle. */
  hide(regions: readonly RegionName[]): void {
    for (const name of regions) this.regionShown[REGION[name]] = 0;
  }

  /** Les zones dessinées en ce moment, 1 ou 0, dans l'ordre des zones. */
  get shown(): readonly number[] {
    return this.regionShown;
  }

  constructor(kit: Kit = {}) {
    super();
    this.kit = kit;
    const finishes = finishesOf(kit);
    this.regionColors = finishes.map((f) => new THREE.Color(f.color));
    this.regionRoughness = finishes.map((f) => f.roughness);
    this.regionMetalness = finishes.map((f) => f.metalness);
    this.regionShown = shownOf(kit);
    this.regionSkin = fleshOf(kit);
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
    // Peinture (tools/assets/mesh.ts, `paint`) : lèvres, sourcils, joues, iris, mèches. Un écart relatif à la couleur de
    // la zone : à zéro, la zone garde la sienne.
    const paint = attribute('_paint', 'vec3');
    const onSkin = uniformArray(this.regionSkin, 'float').element(region) as unknown as ReturnType<typeof float>;
    const eyes = uniformArray(REGION_NAMES.map((n) => (EYES.has(n) ? 1 : 0)), 'float').element(region) as unknown as ReturnType<typeof float>;
    const flesh = onSkin.add(eyes);
    const painted = base.mul(vec3(1, 1, 1).add(paint));
    const toned = mix(painted, vec3(painted.dot(vec3(...LUMA))), onSkin.mul(SOFT.greying));
    this.colorNode = toned.mul(mix(mix(float(AO_DIRECT_FLOOR), float(SOFT.aoFloor), flesh), float(1), ao)) as unknown as ColorNode;
    this.aoNode = mix(ao, mix(float(1), ao, float(SOFT.aoAmbient)), flesh) as unknown as FloatNode;
    this.roughnessNode = uniformArray(this.regionRoughness, 'float').element(region) as unknown as FloatNode;
    this.metalnessNode = uniformArray(this.regionMetalness, 'float').element(region) as unknown as FloatNode;

    // Liseré : fort là où la surface fuit le regard, et seulement sur les faces tournées vers le ciel.
    const grazing = float(1).sub(normalView.dot(positionViewDirection).saturate()).pow(3);
    const skyward = smoothstep(-0.35, 0.55, normalWorld.y);
    const tint = mix(toned, this.rimColor, 0.55);
    // Sur la peau, un liseré plus discret : fort, il traçait des traits clairs sur les arêtes vives du visage (flancs
    // du nez, angle de la mâchoire).
    const rim = tint.mul(grazing.mul(skyward).mul(ao).mul(RIM_STRENGTH).mul(mix(float(1), float(SKIN_RIM), onSkin)));
    // Verres : un reflet de Fresnel, plus fort vers les bords et sur les faces tournées vers le ciel, teinté du verre et
    // du ciel : le verre se lit comme un verre, même sans carte d'environnement.
    const glassy = uniformArray(REGION_NAMES.map((n) => (n === 'visor' ? VISOR_SHEEN : LENSES.has(n) ? 1 : 0)), 'float').element(region) as unknown as ReturnType<typeof float>;
    const fresnel = float(1).sub(normalView.dot(positionViewDirection).saturate()).pow(2);
    // Le ciel reflété : clair quand le verre renvoie vers le haut, sombre vers le sol ; un dégradé sur toute la largeur.
    const sky = smoothstep(-0.9, 0.5, reflectVector.y);
    const sheen = mix(base, this.rimColor, 0.75).mul(fresnel.mul(LENS_SHEEN.edge).add(LENS_SHEEN.face).mul(sky).mul(glassy));
    const hairs = uniformArray(REGION_NAMES.map((n) => (n === 'hair' ? 1 : 0)), 'float').element(region) as unknown as ReturnType<typeof float>;
    const fill = toned.mul(onSkin.mul(SOFT.fill).add(eyes.mul(SOFT.eyeFill)).add(hairs.mul(SOFT.hairFill)).mul((this.rimColor as unknown as ReturnType<typeof vec3>).dot(vec3(...LUMA))));
    this.emissiveNode = rim.add(sheen).add(fill) as unknown as ColorNode;
  }
}
