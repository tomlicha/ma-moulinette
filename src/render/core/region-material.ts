import * as THREE from 'three/webgpu';
import { abs, atan, attribute, float, fract, fwidth, int, length, mix, normalGeometry, normalView, normalWorld, positionGeometry, positionLocal, positionViewDirection, reflectVector, select, smoothstep, uniform, uniformArray, vec2, vec3, vec4 } from 'three/tsl';
import type { Logo, Shape } from '../../domain/progress/wardrobe/pieces';
import { sockAccent } from '../../domain/progress/wardrobe/sock-colours';
import { SOCK_DESIGNS, sockNode } from './sock-print';
import { DEFAULT_FINISH, GLASSES_REGIONS, REGION, REGION_NAMES, type Finish, type RegionName } from './asset-contract';

/**
 * Les couleurs d'une tenue, zone par zone, et les formes portées : le modèle de lunettes (absent : le grand écran), le
 * vélo (absent : celui de route) et ses options.
 */
export type Kit = Partial<Record<RegionName, Partial<Finish>>> &
  Shape & {
    logo?: Logo;
    /** La couleur des pois du maillot ; absente : un maillot sans pois. */
    dots?: number;
    /** Le nom au dos de la combinaison, pour un autre coureur ; absent : le mien (`wearer-name.ts`). */
    wearer?: string;
  };

/** La casquette prend les couleurs du casque, pas son vernis : c'est du tissu. */
const CLOTH_ROUGHNESS = 0.84;
const CAP_CLOTH = new Set<RegionName>(['helmet', 'helmetAlt']);

/** La rugosité de chaque zone ; `cap` : le modèle porte une casquette et non un casque. */
export function roughnessOf(kit: Kit, cap: boolean): number[] {
  return finishesOf(kit).map((f, i) => (cap && CAP_CLOTH.has(REGION_NAMES[i]!) ? Math.max(f.roughness, CLOTH_ROUGHNESS) : f.roughness));
}

/** Un modèle coiffé d'une casquette : il porte son écusson. */
export function wearsCap(model: THREE.Object3D): boolean {
  let found = false;
  model.traverse((o) => {
    const region = (o as THREE.Mesh).geometry?.getAttribute('_region');
    for (let i = 0; region && !found && i < region.count; i++) found = Math.round(region.getX(i)) === REGION.badge;
  });
  return found;
}

/** Zones qui suivent la couleur choisie pour une autre : les lunettes pour le grand écran, les autres coques pour le casque. */
export const FOLLOWS: Partial<Record<RegionName, RegionName>> = { lensHalf: 'lens', lensRound: 'lens', eyewearHalf: 'eyewear', shell: 'helmet', shellAlt: 'helmetAlt', visor: 'lens' };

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

/** Pour chaque zone, 1 si les pois s'y dessinent : les zones du maillot, quand la tenue en a. */
export function dottedOf(kit: Kit): number[] {
  return REGION_NAMES.map((name) => (kit.dots !== undefined && JERSEY_ZONES.has(name) ? 1 : 0));
}

const JERSEY_ZONES = new Set<RegionName>(['jersey', 'jerseyAlt', 'jerseyAccent']);
/** Les pois : hauteur d'une rangée (deux pois par case, en quinconce) et rayon, en m ; combien font le tour du buste. */
const DOT_SPACING_M = 0.11;
const DOT_RADIUS_M = 0.03;
const DOTS_AROUND = 6;
const DOT_WIDTH_M = 0.13;
/** Au-delà de cette part de la normale vers la tête ou les pieds, c'est le dessus des épaules : les pois s'y posent à plat. */
const DOTS_TOP = 0.88;
/** Plus loin que cela du milieu, en m, ce sont les manches : les pois s'y posent de côté. */
const DOTS_SLEEVE_X_M = 0.18;
/**
 * La taille d'un pixel, en rayons de pois, entre laquelle les pois se fondent en une teinte. Plus tôt, un téléphone, qui
 * voit le dos de loin et de biais, montrait un maillot presque blanc.
 */
const DOT_FADE = { from: 1.2, to: 2.6 };
/** Ce que le rouge des pois brille de lui-même : il reste vif à contre-jour et à l'ombre. */
const DOT_GLOW = 0.3;
/** La part du tissu couverte par les pois : la teinte qu'on voit quand ils sont plus petits qu'un pixel. */
const DOT_COVER = (2 * Math.PI * DOT_RADIUS_M ** 2) / (DOT_WIDTH_M * DOT_SPACING_M);
/** La profondeur de l'axe du buste, en m : au buste, et ce qui s'y ajoute en descendant vers le ventre. */
const DOTS_AXIS = { chestZ: 0.005, bellyZ: 0.04, bellyAtM: 0.18 };

/**
 * Les bornes des pois dans le repère du buste, en m : sous ce niveau ou plus en avant, ce sont les jambes, dont les liserés
 * (cuissard, chaussettes, chaussures) prennent aussi les zones du maillot.
 */
export const DOTS_FLOOR_M = -0.25;
const DOTS_FRONT_M = 0.17;
/** Le repère d'un maillage sans buste : tout entier sous le plancher. */
const NO_DOTS = new THREE.Matrix4().makeTranslation(0, -100, 0);
const frames = new WeakMap<THREE.Object3D, THREE.Matrix4>();

/**
 * De la géométrie d'un maillage vers le repère du buste à la pose de liaison, en mètres : les modèles sont quantifiés,
 * chacun à son échelle. Sans buste (le vélo, les chaussures à part), pas de pois.
 */
export function chestFrameOf(object: THREE.Object3D): THREE.Matrix4 {
  let frame = frames.get(object);
  if (frame) return frame;
  const mesh = object as THREE.SkinnedMesh;
  const chest = mesh.isSkinnedMesh ? mesh.skeleton.bones.findIndex((b) => b.name === 'chest') : -1;
  frame = chest < 0 ? NO_DOTS : mesh.skeleton.boneInverses[chest]!.clone().multiply(mesh.bindMatrix);
  frames.set(object, frame);
  return frame;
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
/** Part du liseré gardée sur les cheveux. */
const HAIR_RIM = 0.12;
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
 * La part de pois en ce point, de 0 à 1 : une grille en quinconce enroulée autour de l'axe du buste à la pose de liaison,
 * un nombre entier de pois par tour (aucune couture). Elle est donc portée par le corps dans toutes les poses et sur tous
 * les modèles, sans texture. Trop petits pour l'écran, les pois se fondent en une teinte.
 */
function dotsNode() {
  const frame = uniform(new THREE.Matrix4()).onObjectUpdate(({ object }) => chestFrameOf(object!));
  const at = frame.mul(vec4(positionGeometry, 1)).xyz;
  // En cases : autour du buste et le long du buste ; sur le dessus des épaules, où cette mesure s'étire, à plat.
  const top = abs(frame.mul(vec4(normalGeometry, 0)).normalize().y).greaterThan(DOTS_TOP);
  const axis = at.y.div(-DOTS_AXIS.bellyAtM).saturate().mul(DOTS_AXIS.bellyZ).add(DOTS_AXIS.chestZ);
  const around = vec2(atan(at.x, at.z.sub(axis)).mul(DOTS_AROUND / (2 * Math.PI)), at.y.div(DOT_SPACING_M));
  const flat = (pair: typeof around) => pair.div(vec2(DOT_WIDTH_M, DOT_SPACING_M));
  const cell = select(top, flat(vec2(at.x, at.z)), select(abs(at.x).greaterThan(DOTS_SLEEVE_X_M), flat(vec2(at.z, at.y)), around));
  const near = (shift: number) => length(fract(cell.add(shift)).sub(0.5).mul(vec2(DOT_WIDTH_M, DOT_SPACING_M)));
  const distance = near(0).min(near(0.5));
  const pixel = length(fwidth(at));
  const edge = pixel.mul(0.5);
  const sharp = float(1).sub(smoothstep(float(DOT_RADIUS_M).sub(edge), float(DOT_RADIUS_M).add(edge), distance));
  return mix(sharp, float(DOT_COVER), smoothstep(DOT_FADE.from, DOT_FADE.to, pixel.div(DOT_RADIUS_M))).mul(at.y.greaterThan(DOTS_FLOOR_M).and(at.z.lessThan(DOTS_FRONT_M)).toFloat());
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
  private readonly regionDotted: number[];
  private readonly dotColor = uniform(new THREE.Color());
  /** Le ton qui tranche sur la chaussette et le rang de son motif. */
  private readonly sockInk = uniform(new THREE.Color());
  private readonly sockPrint = uniform(0);
  /** Prévenu à chaque repeinte (avec les zones seules dessinées, le cas échéant) : l'écusson du maillot suit la tenue (`ChestLogo`). */
  onPaint?: (kit: Kit, only?: readonly RegionName[]) => void;
  /** Prévenu à chaque repeinte : la coque d'un autre modèle de casque suit la tenue (`HelmetSwap`). */
  onShape?: (kit: Kit) => void;
  private kit: Kit = {};
  private cap = false;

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
      this.regionMetalness[i] = f.metalness;
    });
    roughnessOf(kit, this.cap).forEach((r, i) => (this.regionRoughness[i] = r));
    shownOf(kit, only).forEach((s, i) => (this.regionShown[i] = s));
    fleshOf(kit).forEach((s, i) => (this.regionSkin[i] = s));
    dottedOf(kit).forEach((s, i) => (this.regionDotted[i] = s));
    if (kit.dots !== undefined) this.dotColor.value.set(kit.dots);
    this.dressSocks(kit);
    this.onPaint?.(kit, only);
    this.onShape?.(kit);
  }

  private dressSocks(kit: Kit): void {
    this.sockInk.value.set(sockAccent(finishesOf(kit)[REGION.sock]!.color));
    this.sockPrint.value = SOCK_DESIGNS.indexOf(kit.sockDesign ?? 'wordmark');
  }

  /** Habille `model` : sa casquette, s'il en porte une, reste en tissu quelle que soit la tenue. */
  fit(model: THREE.Object3D): void {
    this.cap = wearsCap(model);
    roughnessOf(this.kit, this.cap).forEach((r, i) => (this.regionRoughness[i] = r));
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
    this.regionDotted = dottedOf(kit);
    if (kit.dots !== undefined) this.dotColor.value.set(kit.dots);
    this.dressSocks(kit);
    const region = int(attribute('_region', 'float').add(0.5));
    // Les lunettes qu'on ne porte pas : leurs sommets sont repliés sur un point (ni dessin, ni ombre portée).
    type PositionNode = NonNullable<THREE.MeshStandardNodeMaterial['positionNode']>;
    this.positionNode = positionLocal.mul(uniformArray(this.regionShown, 'float').element(region) as unknown as ReturnType<typeof float>) as unknown as PositionNode;
    type ColorNode = NonNullable<THREE.MeshStandardNodeMaterial['colorNode']>;
    type FloatNode = NonNullable<THREE.MeshStandardNodeMaterial['roughnessNode']>;
    // L'élément d'un tableau d'uniformes n'a pas de type de nœud précis : on le déclare comme un vecteur de couleur.
    const colors = uniformArray(this.regionColors, 'color');
    const plain = colors.element(region) as unknown as ReturnType<typeof vec3>;
    const onDots = uniformArray(this.regionDotted, 'float').element(region) as unknown as ReturnType<typeof float>;
    const dotted = dotsNode().mul(onDots);
    const onSock = uniformArray(REGION_NAMES.map((n) => (n === 'sock' ? 1 : 0)), 'float').element(region) as unknown as ReturnType<typeof float>;
    const socked = sockNode(plain, this.sockInk as unknown as ReturnType<typeof vec3>, this.sockPrint as unknown as ReturnType<typeof float>);
    const base = mix(mix(plain, socked, onSock), this.dotColor as unknown as ReturnType<typeof vec3>, dotted);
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
    const hairs = uniformArray(REGION_NAMES.map((n) => (n === 'hair' ? 1 : 0)), 'float').element(region) as unknown as ReturnType<typeof float>;
    // Sur les cheveux, presque éteint : il grisait le contour de chaque mèche.
    const rim = tint.mul(grazing.mul(skyward).mul(ao).mul(RIM_STRENGTH).mul(mix(float(1), float(SKIN_RIM), onSkin)).mul(mix(float(1), float(HAIR_RIM), hairs)));
    // Verres : un reflet de Fresnel, plus fort vers les bords et sur les faces tournées vers le ciel, teinté du verre et
    // du ciel : le verre se lit comme un verre, même sans carte d'environnement.
    const glassy = uniformArray(REGION_NAMES.map((n) => (n === 'visor' ? VISOR_SHEEN : LENSES.has(n) ? 1 : 0)), 'float').element(region) as unknown as ReturnType<typeof float>;
    const fresnel = float(1).sub(normalView.dot(positionViewDirection).saturate()).pow(2);
    // Le ciel reflété : clair quand le verre renvoie vers le haut, sombre vers le sol ; un dégradé sur toute la largeur.
    const sky = smoothstep(-0.9, 0.5, reflectVector.y);
    const sheen = mix(base, this.rimColor, 0.75).mul(fresnel.mul(LENS_SHEEN.edge).add(LENS_SHEEN.face).mul(sky).mul(glassy));
    const fill = toned.mul(onSkin.mul(SOFT.fill).add(eyes.mul(SOFT.eyeFill)).add(hairs.mul(SOFT.hairFill)).mul((this.rimColor as unknown as ReturnType<typeof vec3>).dot(vec3(...LUMA))));
    const glow = (this.dotColor as unknown as ReturnType<typeof vec3>).mul(dotted.mul(DOT_GLOW));
    this.emissiveNode = rim.add(sheen).add(fill).add(glow) as unknown as ColorNode;
  }
}
