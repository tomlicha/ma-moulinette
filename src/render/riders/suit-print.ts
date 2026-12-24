import * as THREE from 'three/webgpu';
import { attribute } from 'three/tsl';
import { DEFAULT_FINISH, REGION } from '../core/asset-contract';
import { aroundSleeve, aroundTrunk, buildDecal, onThighSide, onTrunkSide, type DecalTarget, type Projection, type Bounds } from './decal-geometry';
import { isSuit, SIZES, SUIT_ART, type SuitLogo } from './suit-art';
import logoUrl from '../../assets/logos/my-triathlon.png?url';
import { drain, type Steps } from '../../shared/util/background';
import { wearerName } from './wearer-name';

/** Déroule les étapes d'une construction en laissant passer des images entre elles. */
export type Slice = (steps: Steps) => Promise<unknown>;

type Drawn = CanvasImageSource & { width: number; height: number };

/** Le logo du sponsor, chargé une fois ; `undefined` s'il ne se charge pas (la combinaison se passe de logo). */
let logoLoading: Promise<Drawn | undefined> | undefined;
let logoImage: Drawn | undefined;
let settled = false;

/** Le logo est chargé (ou n'a pas pu l'être) : on peut dessiner sans attendre. */
export const suitReady = (): boolean => settled;

/** Charge ce que la combinaison imprime (le logo, la police du nom) : à attendre avant un dessin unique (miroir, portrait, photo d'une pièce). */
export function preloadSuit(): Promise<void> {
  logoLoading ??= new Promise<Drawn | undefined>((resolve) => {
    const image = new Image();
    image.onload = () => resolve((logoImage = image));
    image.onerror = () => resolve(undefined);
    image.src = logoUrl;
  });
  const font = typeof document !== 'undefined' && document.fonts ? document.fonts.load('800 40px "Barlow Condensed"').catch(() => undefined) : undefined;
  return Promise.all([logoLoading, font]).then(() => {
    settled = true;
  });
}

/** Le dos, penché sur le vélo, s'arrête plus bas que le devant : sa texture ne couvre que cette part de la hauteur du tronc. */
const BACK_REACH = 0.6;
const TRUNK = ['pelvis', 'spine', 'chest', 'neck'] as const;
const JERSEY = new Set<number>([REGION.jersey, REGION.jerseyAlt, REGION.jerseyAccent]);
const SLEEVE = new Set<number>([REGION.jersey, REGION.jerseyAlt]);
const TRUNK_TARGET: DecalTarget = { frame: 'chest', carriers: new Set(TRUNK), regions: JERSEY };
/** Au raccord du buste et des manches, chaque dessin s'efface sur la largeur de quelques triangles au lieu de s'arrêter en dentelle. */
const BLEND: readonly [number, number] = [0.15, 0.75];
const TRUNK_BLENDED: DecalTarget = { ...TRUNK_TARGET, feather: BLEND };

function canvasOf(size: { width: number; height: number }): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size.width;
  c.height = size.height;
  return c;
}

function textureOf(canvas: HTMLCanvasElement, repeat: boolean): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** Une couche du dessin : où elle se pose sur le modèle, et la texture qu'elle y porte. */
interface Layer {
  key: string;
  target: DecalTarget;
  projection: (source: THREE.SkinnedMesh, target: DecalTarget) => (b: Bounds) => Projection;
  texture: THREE.CanvasTexture;
  /** Un dessin posé sur un fond imprimé (nom, fermeture éclair) : il se dessine après les fonds. */
  over?: boolean;
  /** Un aplat qui doit rester de la couleur de son voisin (le recouvrement du cuissard) : il ne brille pas de lui-même. */
  flat?: boolean;
}

/** Une géométrie par modèle et par couche, partagée par tous les coureurs qui le portent. */
const geometries = new WeakMap<THREE.BufferGeometry, Map<string, THREE.BufferGeometry | null>>();

/** La direction du buste vue depuis l'os du bras, à la pose de liaison : elle place la couture de la manche sous le bras. */
function towardChest(source: THREE.SkinnedMesh, arm: string): THREE.Vector3 {
  const { bones, boneInverses } = source.skeleton;
  const chest = boneInverses[bones.findIndex((b) => b.name === 'chest')]!;
  const own = boneInverses[bones.findIndex((b) => b.name === arm)]!;
  return new THREE.Vector3().setFromMatrixPosition(chest.clone().invert()).applyMatrix4(own);
}

/**
 * La combinaison de triathlon imprimée sur le personnage, portée par son squelette (comme l'écusson, `ChestLogo`) :
 * pourtour d'hexagones à la ceinture, logo sur la poitrine, logo et nom dans le dos, manches aux coups de pinceau.
 * Une couche par dessin, éclairée comme le tissu ; les textures sont à elle (le nom change d'un cycliste à l'autre).
 */
export class SuitPrint {
  private readonly meshes: THREE.Mesh[] = [];
  /** Les recouvrements des côtés du cuissard : à part, ils suivent le cuissard. */
  private readonly legMeshes: THREE.Mesh[] = [];
  private readonly materials: THREE.MeshStandardNodeMaterial[] = [];
  private shown?: SuitLogo;
  /** Le nom du porteur s'il n'est pas moi. */
  private wearer?: string;
  private back?: HTMLCanvasElement;
  private backTexture?: THREE.CanvasTexture;
  private readonly sources: THREE.SkinnedMesh[];
  private readonly parentOf: (source: THREE.SkinnedMesh) => THREE.Object3D;
  private unsubscribe?: () => void;
  private legs = true;
  /** La construction par tranches en route : rien n'en est posé sur le personnage. */
  private job?: { suit: SuitLogo; steps: Steps; done: Promise<void> };

  /** `parentOf` : où poser les dessins d'un maillage (à côté de lui par défaut). */
  constructor(sources: THREE.SkinnedMesh[], parentOf: (source: THREE.SkinnedMesh) => THREE.Object3D = (s) => s.parent!) {
    this.sources = sources;
    this.parentOf = parentOf;
  }

  /**
   * Montre la combinaison de ce pays, ou la retire (`undefined`). Les dessins ne se préparent que lorsqu'on la porte.
   * `legs` : le cuissard est dessiné (la photo du seul maillot ne montre pas le recouvrement de ses côtés).
   * `wearer` : le nom à imprimer dans le dos d'un autre que moi ; absent, c'est le mien, redessiné quand il change.
   * `slice` : une combinaison à construire l'est par tranches (`building`), et rien n'en paraît avant la fin. Sans
   * `slice`, tout est fait au retour.
   */
  apply(suit: SuitLogo | undefined, legs = true, wearer?: string, slice?: Slice): void {
    const renamed = wearer !== this.wearer;
    this.wearer = wearer;
    this.legs = legs;
    // Une construction en route pour une autre combinaison ou un autre nom est abandonnée.
    if (this.job && (renamed || this.job.suit !== suit)) this.cancel();
    if (this.job) return;
    if (suit !== this.shown) {
      this.dispose();
      this.follow();
      if (!suit || typeof document === 'undefined') this.shown = suit;
      else if (slice) this.start(suit, slice);
      else {
        this.shown = suit; // même en échec : une repeinte ne recommence pas
        drain(this.build(suit));
      }
    } else if (renamed) {
      this.drawBack();
      this.follow();
    }
    for (const m of this.legMeshes) m.visible = legs;
  }

  /** La construction par tranches en route : résolue quand la combinaison est posée ou abandonnée. */
  get building(): Promise<void> | undefined {
    return this.job?.done;
  }

  private start(suit: SuitLogo, slice: Slice): void {
    const job = { suit, steps: this.build(suit), done: Promise.resolve() };
    this.job = job;
    job.done = slice(job.steps).then(
      () => {
        if (this.job === job) this.job = undefined;
      },
      (e: unknown) => {
        if (this.job !== job) return;
        this.job = undefined;
        this.shown = suit; // ce porteur reste sans dessin : recommencer échouerait de même
        console.warn('rendu 3D : combinaison impossible à dessiner', e);
      },
    );
  }

  /** Arrête la construction en route : ce qui était fait est libéré. */
  private cancel(): void {
    const job = this.job;
    this.job = undefined;
    job?.steps.return();
  }

  /** Suit mon nom quand c'est moi qui porte la combinaison, et elle seulement. */
  private follow(): void {
    this.unsubscribe?.();
    const mine = this.wearer === undefined && this.backTexture;
    this.unsubscribe = mine ? wearerName.subscribe(() => this.drawBack()) : undefined;
  }

  private drawBack(): void {
    if (!this.shown || !this.back || !this.backTexture) return;
    const ctx = this.back.getContext('2d')!;
    SUIT_ART[this.shown].back(ctx, logoImage, this.wearer ?? wearerName.get());
    this.backTexture.needsUpdate = true;
  }

  /**
   * Prépare la combinaison à l'écart, un canevas ou un dessin posé par étape, et ne la met sur le personnage qu'à la
   * dernière. Abandonnée en route (`return`) ou en échec, elle libère ce qui était fait.
   */
  private *build(suit: SuitLogo): Steps {
    const art = SUIT_ART[suit];
    const size = (k: keyof typeof SIZES) => art.sizes?.[k] ?? SIZES[k];
    const textures: THREE.CanvasTexture[] = [];
    const materials: THREE.MeshStandardNodeMaterial[] = [];
    const meshes: { mesh: THREE.SkinnedMesh; source: THREE.SkinnedMesh; leg: boolean }[] = [];
    let posed = false;
    const print = (dims: { width: number; height: number }, draw: (ctx: CanvasRenderingContext2D) => void, repeat = false) => {
      const canvas = canvasOf(dims);
      draw(canvas.getContext('2d')!);
      const texture = textureOf(canvas, repeat);
      textures.push(texture);
      return { canvas, texture };
    };
    try {
      const around = print(size('around'), (ctx) => art.around(ctx), true).texture;
      yield;
      const front = print(size('front'), (ctx) => art.front(ctx, logoImage)).texture;
      yield;
      const back = print(size('back'), (ctx) => art.back(ctx, logoImage, this.wearer ?? wearerName.get()));
      yield;
      const sleeveTexture = print(size('sleeve'), (ctx) => art.sleeve(ctx), true).texture;
      yield;
      // Le liseré clair sur le côté du cuissard est de la zone du maillot : la couleur du cuissard le recouvre.
      const cover = print({ width: 4, height: 4 }, (ctx) => {
        ctx.fillStyle = art.legCover;
        ctx.fillRect(0, 0, 4, 4);
      }).texture;
      yield;
      // Un dessin sur le côté extérieur de la cuisse (le nom du club), par-dessus le recouvrement du cuissard.
      let thighTexture: THREE.CanvasTexture | undefined;
      if (art.thigh) {
        thighTexture = print(size('thigh'), (ctx) => art.thigh!(ctx)).texture;
        yield;
      }
      // Le revers de jambe, imprimé sur toute la bande qui fait le tour de la cuisse.
      let cuffTexture: THREE.CanvasTexture | undefined;
      if (art.cuff) {
        cuffTexture = print(size('cuff'), (ctx) => art.cuff!(ctx), true).texture;
        yield;
      }

      const trunk = (key: string, texture: THREE.CanvasTexture, projection: Layer['projection'], over = false): Layer => ({ key, target: over ? TRUNK_TARGET : TRUNK_BLENDED, projection, texture, over });
      const arm = (side: 'l' | 'r'): Layer => ({
        key: `sleeve-${side}`,
        target: { frame: `upperarm_${side}`, carriers: new Set([`upperarm_${side}`]), regions: SLEEVE, feather: BLEND },
        projection: (source) => aroundSleeve(towardChest(source, `upperarm_${side}`)),
        texture: sleeveTexture,
      });
      const leg = (side: 'l' | 'r'): Layer => ({
        key: `leg-${side}`,
        target: { frame: `thigh_${side}`, carriers: new Set([`thigh_${side}`]), regions: new Set([REGION.jersey]), soft: true },
        projection: () => () => () => [[0.5, 0.5], [0.5, 0.5], [0.5, 0.5]],
        texture: cover,
        flat: true,
      });
      const thighText = (side: 'l' | 'r'): Layer => ({
        key: `leg-text-${side}`,
        target: { frame: `thigh_${side}`, carriers: new Set([`thigh_${side}`]), regions: new Set([REGION.shorts, REGION.jersey]) },
        projection: () => onThighSide(side === 'l' ? 1 : -1),
        texture: thighTexture!,
        over: true,
      });
      const cuff = (side: 'l' | 'r'): Layer => ({
        key: `leg-cuff-${side}`,
        target: { frame: `thigh_${side}`, carriers: new Set([`thigh_${side}`]), regions: new Set([REGION.shortsBand]) },
        projection: () => aroundSleeve(new THREE.Vector3(side === 'l' ? -1 : 1, 0, 0)),
        texture: cuffTexture!,
      });
      // Les dessins posés sur un fond imprimé (nom, fermeture éclair) passent devant lui.
      const layers: Layer[] = [
        trunk('around', around, () => aroundTrunk),
        trunk('front', front, () => onTrunkSide(1), true),
        trunk('back', back.texture, () => onTrunkSide(-1, BACK_REACH), true),
        arm('l'),
        arm('r'),
        leg('l'),
        leg('r'),
        ...(thighTexture ? [thighText('l'), thighText('r')] : []),
        ...(cuffTexture ? [cuff('l'), cuff('r')] : []),
      ];
      for (const [order, layer] of layers.entries()) {
        const faded = layer.target.feather !== undefined || layer.target.soft === true;
        const material = new THREE.MeshStandardNodeMaterial({
          map: layer.texture,
          // Une impression sublimée garde ses couleurs vives à l'ombre : la texture brille un peu d'elle-même.
          ...(art.emissive && !layer.flat ? { emissive: 0xffffff, emissiveMap: layer.texture, emissiveIntensity: art.emissive } : {}),
          roughness: DEFAULT_FINISH.shorts.roughness,
          metalness: 0,
          // Fondu, bords de lettres lissés : les couches se mêlent au lieu de se découper ; elles ne s'écrivent pas dans la
          // profondeur et passent dans l'ordre (les fonds, puis les dessins posés dessus).
          transparent: true,
          alphaTest: 0.01,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        });
        if (faded) material.opacityNode = attribute('fade', 'float');
        materials.push(material);
        for (const source of this.sources) {
          let byLayer = geometries.get(source.geometry);
          if (!byLayer) geometries.set(source.geometry, (byLayer = new Map()));
          let geometry = byLayer.get(layer.key);
          if (geometry === undefined) byLayer.set(layer.key, (geometry = buildDecal(source, layer.target, layer.projection(source, layer.target)) ?? null));
          if (geometry) {
            const mesh = new THREE.SkinnedMesh(geometry, material);
            mesh.bind(source.skeleton, new THREE.Matrix4());
            mesh.frustumCulled = false;
            mesh.userData.noShadow = true; // comme l'écusson : le corps porte déjà l'ombre
            mesh.renderOrder = (layer.over ? 200 : 100) + order;
            meshes.push({ mesh, source, leg: layer.key.startsWith('leg') });
          }
          yield;
        }
      }

      for (const { mesh, source, leg: onLeg } of meshes) {
        this.parentOf(source).add(mesh);
        this.meshes.push(mesh);
        if (onLeg) this.legMeshes.push(mesh);
      }
      this.materials.push(...materials);
      this.back = back.canvas;
      this.backTexture = back.texture;
      this.shown = suit;
      posed = true;
      for (const m of this.legMeshes) m.visible = this.legs;
      this.follow();
    } finally {
      if (!posed) for (const made of [...textures, ...materials]) made.dispose();
    }
  }

  /** Retire les dessins du personnage et libère leurs textures (la combinaison change de pays). */
  private dispose(): void {
    for (const m of this.meshes) m.removeFromParent();
    for (const m of this.materials) {
      m.map?.dispose();
      m.dispose();
    }
    this.meshes.length = 0;
    this.legMeshes.length = 0;
    this.materials.length = 0;
    this.back = undefined;
    this.backTexture = undefined;
    this.shown = undefined;
  }
}

export { isSuit, type SuitLogo };
