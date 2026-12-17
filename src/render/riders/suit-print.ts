import * as THREE from 'three/webgpu';
import { DEFAULT_FINISH, REGION } from '../core/asset-contract';
import { aroundSleeve, aroundTrunk, buildDecal, onTrunkSide, type DecalTarget, type Projection, type Bounds } from './decal-geometry';
import { drawBack, drawFront, drawHexBand, drawSleeve, isSuit, NAVY, SIZES, type SuitLogo } from './suit-art';
import logoUrl from '../../assets/logos/my-triathlon.png?url';
import { wearerName } from './wearer-name';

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
  private readonly materials: THREE.MeshStandardMaterial[] = [];
  private shown?: SuitLogo;
  private back?: HTMLCanvasElement;
  private backTexture?: THREE.CanvasTexture;
  private readonly sources: THREE.SkinnedMesh[];
  private unsubscribe?: () => void;

  constructor(sources: THREE.SkinnedMesh[]) {
    this.sources = sources;
  }

  /**
   * Montre la combinaison de ce pays, ou la retire (`undefined`). Les dessins ne se préparent que lorsqu'on la porte.
   * `legs` : le cuissard est dessiné (la photo du seul maillot ne montre pas le recouvrement de ses côtés).
   */
  apply(suit: SuitLogo | undefined, legs = true): void {
    if (suit !== this.shown) {
      this.shown = suit;
      this.unsubscribe?.();
      this.unsubscribe = undefined;
      this.dispose();
      if (suit && typeof document !== 'undefined') {
        this.build(suit);
        this.unsubscribe = wearerName.subscribe(() => this.drawBack());
      }
    }
    for (const m of this.legMeshes) m.visible = legs;
  }

  private drawBack(): void {
    if (!this.back || !this.backTexture) return;
    const ctx = this.back.getContext('2d')!;
    drawBack(ctx, logoImage, wearerName.get());
    this.backTexture.needsUpdate = true;
  }

  private build(suit: SuitLogo): void {
    const around = canvasOf(SIZES.around);
    drawHexBand(around.getContext('2d')!);
    const front = canvasOf(SIZES.front);
    drawFront(front.getContext('2d')!, logoImage);
    this.back = canvasOf(SIZES.back);
    const sleeve = canvasOf(SIZES.sleeve);
    drawSleeve(sleeve.getContext('2d')!, suit);
    const sleeveTexture = textureOf(sleeve, true);
    this.backTexture = textureOf(this.back, false);
    this.drawBack();

    const trunk = (key: string, texture: THREE.CanvasTexture, projection: Layer['projection']): Layer => ({ key, target: TRUNK_TARGET, projection, texture });
    const arm = (side: 'l' | 'r'): Layer => ({
      key: `sleeve-${side}`,
      target: { frame: `upperarm_${side}`, carriers: new Set([`upperarm_${side}`]), regions: SLEEVE },
      projection: (source) => aroundSleeve(towardChest(source, `upperarm_${side}`)),
      texture: sleeveTexture,
    });
    // Le liseré blanc sur le côté du cuissard est de la zone du maillot : le marine le recouvre.
    const navy = canvasOf({ width: 4, height: 4 });
    const ctx = navy.getContext('2d')!;
    ctx.fillStyle = NAVY;
    ctx.fillRect(0, 0, 4, 4);
    const leg = (side: 'l' | 'r'): Layer => ({
      key: `leg-${side}`,
      target: { frame: `thigh_${side}`, carriers: new Set([`thigh_${side}`]), regions: new Set([REGION.jersey]) },
      projection: () => () => () => [[0.5, 0.5], [0.5, 0.5], [0.5, 0.5]],
      texture: textureOf(navy, false),
    });
    const layers: Layer[] = [
      trunk('around', textureOf(around, true), () => aroundTrunk),
      trunk('front', textureOf(front, false), () => onTrunkSide(1)),
      trunk('back', this.backTexture, () => onTrunkSide(-1, BACK_REACH)),
      arm('l'),
      arm('r'),
      leg('l'),
      leg('r'),
    ];
    for (const layer of layers) {
      const material = new THREE.MeshStandardMaterial({ map: layer.texture, roughness: DEFAULT_FINISH.shorts.roughness, metalness: 0, transparent: true, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2 });
      this.materials.push(material);
      for (const source of this.sources) {
        let byLayer = geometries.get(source.geometry);
        if (!byLayer) geometries.set(source.geometry, (byLayer = new Map()));
        let geometry = byLayer.get(layer.key);
        if (geometry === undefined) byLayer.set(layer.key, (geometry = buildDecal(source, layer.target, layer.projection(source, layer.target)) ?? null));
        if (!geometry) continue;
        const mesh = new THREE.SkinnedMesh(geometry, material);
        source.parent!.add(mesh);
        mesh.bind(source.skeleton, new THREE.Matrix4());
        mesh.frustumCulled = false;
        this.meshes.push(mesh);
        if (layer.key.startsWith('leg')) this.legMeshes.push(mesh);
      }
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
  }
}

export { isSuit, type SuitLogo };
