import * as THREE from 'three/webgpu';
import type { WardrobeSport } from '../../domain/progress/wardrobe/pieces';
import { bikeBuildOf } from '../../domain/progress/wardrobe/bike-model';
import type { Figure } from '../../shared/figure';
import { REGION } from '../core/asset-contract';
import { finishesOf, type Kit } from '../core/region-material';
import { showBikeOptions } from '../core/bike-options';
import { releasable } from '../core/release';
import { createRenderer } from '../core/renderer';
import { loadHelmet } from '../core/helmet-assets';
import { preloadLogo } from './chest-logo';
import { SOCK_END, sockGeometry } from './generic-sock';
import { knitTexture } from './sock-knit';
import { sockColours } from '../../domain/progress/wardrobe/sock-colours';
import { shotPose, sphereOf, type Framing } from './piece-framing';
import { loadPosedFigure, type PosedFigure } from './posed-figure';

const FOV = 28;

/**
 * Le studio des photos du vestiaire (docs/superpowers/specs/2026-12-15-vestiaire-garage-design.md) : le vrai modèle du
 * personnage `figure` (debout, ou sur son vélo), dont on ne dessine que les zones d'une pièce, photographiée seule et
 * cadrée sur ses propres sommets. Un moteur de rendu à part, sur fond transparent, gardé le temps du vestiaire.
 */
export class PieceStudio {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 20);
  private readonly copy = document.createElement('canvas');
  /** Un personnage par sport et par vélo, chargé à la première photo qui le demande. */
  private readonly posed = new Map<string, Promise<PosedFigure>>();
  private queue: Promise<unknown> = Promise.resolve();
  private sock?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial[]>;
  /** Libéré : les photos encore en file échouent au lieu de rendre sur un moteur détruit. */
  private disposed = false;

  private constructor(
    private readonly renderer: THREE.WebGPURenderer,
    private readonly canvas: HTMLCanvasElement,
    private readonly figure: Figure,
    private readonly release: () => void,
  ) {
    this.copy.width = this.copy.height = canvas.width;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.8));
    // Les lumières suivent la caméra : chaque pièce est éclairée de trois quarts face, avec un liseré derrière.
    const key = new THREE.DirectionalLight(0xfff1dc, 2.2);
    key.position.set(-1.4, 2.6, 2.4);
    const rim = new THREE.DirectionalLight(0xdfe8ff, 1.2);
    rim.position.set(1.6, 1.2, -2);
    this.camera.add(key, rim);
    this.scene.add(this.camera);
  }

  static async create(figure: Figure, size: number): Promise<PieceStudio> {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const { renderer } = await createRenderer(canvas, false, { alpha: true });
    const release = releasable(renderer);
    renderer.setPixelRatio(1);
    renderer.setSize(size, size, false);
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = false;
    return new PieceStudio(renderer, canvas, figure, release);
  }

  /** La photo de la pièce cadrée par `framing`, peinte de `kit` ; une à la fois, dans l'ordre demandé. */
  shoot(framing: Framing, kit: Kit): Promise<Blob> {
    const shot = this.queue.then(() => this.take(framing, kit));
    this.queue = shot.catch(() => undefined);
    return shot;
  }

  private figureFor(sport: WardrobeSport, { bike, wheels }: Kit): Promise<PosedFigure> {
    const key = sport === 'run' ? sport : `${sport}:${bikeBuildOf({ bike, wheels })}`;
    let posed = this.posed.get(key);
    if (!posed) {
      posed = loadPosedFigure(sport, { bike, wheels }, this.figure).then(async (p) => {
        // Vue de près et seule, une pièce montre son envers (l'intérieur du maillot par l'encolure).
        p.material.side = THREE.DoubleSide;
        this.scene.add(p.group);
        p.group.updateMatrixWorld(true);
        // Matières compilées d'avance : sinon la première copie attend le GPU.
        await this.renderer.compileAsync(this.scene, this.camera);
        return p;
      });
      posed.catch(() => this.posed.delete(key));
      this.posed.set(key, posed);
    }
    return posed;
  }

  private async take(framing: Framing, kit: Kit): Promise<Blob> {
    this.alive();
    const sphere = framing.stand ? this.standIn(framing, kit) : await this.onFigure(framing, kit);
    this.alive();
    const c = sphere.center;
    this.camera.position.fromArray(shotPose([c.x, c.y, c.z], sphere.radius, framing.view, FOV));
    this.camera.near = Math.max(0.005, sphere.radius * 0.2);
    this.camera.far = sphere.radius * 20 + 1;
    this.camera.lookAt(c);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);
    this.renderer.render(this.scene, this.camera);
    // Copie immédiate : le contenu d'un canevas WebGPU n'est garanti qu'avant la fin de la tâche en cours.
    const g = this.copy.getContext('2d')!;
    g.clearRect(0, 0, this.copy.width, this.copy.height);
    g.drawImage(this.canvas, 0, 0);
    const blob = await new Promise<Blob | null>((ok) => this.copy.toBlob(ok, 'image/png'));
    if (!blob) throw new Error('vestiaire : photo impossible');
    return blob;
  }

  /** Seul en scène : ce qui est montré ; le reste caché. */
  private solo(shown: THREE.Object3D): void {
    for (const child of this.scene.children) if (child !== this.camera && !(child as THREE.Light).isLight) child.visible = child === shown;
  }

  /** La pièce sur le vrai personnage, seules ses faces gardées. */
  private async onFigure(framing: Framing, kit: Kit): Promise<THREE.Sphere> {
    const posed = await this.figureFor(framing.figure, kit);
    if (kit.logo) await preloadLogo(kit.logo);
    if (kit.helmetModel && kit.helmetModel !== 'aero') await loadHelmet(kit.helmetModel);
    // Les dessins de la tenue se posent d'après le maillage entier, pas sur la découpe de la photo d'avant.
    uncut(posed);
    posed.material.paint(kit, framing.regions);
    showBikeOptions(posed.group, kit);
    this.solo(posed.group);
    // Les zones de la matière, pas celles de la tenue : la coque d'origine est cachée sous celle d'un autre modèle.
    return isolate(posed, posed.material.shown, framing);
  }

  /** La forme générique (la chaussette), à la finition de sa zone dans la tenue. */
  private standIn(framing: Framing, kit: Kit): THREE.Sphere {
    if (!this.sock) {
      const geometry = sockGeometry();
      geometry.computeBoundingSphere();
      // Une matière par groupe : la couleur de la tenue, le ton qui tranche, le ton en retrait.
      const map = knitTexture(SOCK_END);
      this.sock = new THREE.Mesh(geometry, [0, 1, 2].map(() => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, map })));
      this.scene.add(this.sock);
    }
    const finish = finishesOf(kit)[REGION[framing.regions[0]!]]!;
    const colour = new THREE.Color(finish.color).getHex();
    const { accent, shade } = sockColours(colour);
    [colour, accent, shade].forEach((hex, i) => {
      const material = this.sock!.material[i]!;
      material.color.setHex(hex);
      // Un tissu : jamais plus lisse que cela, même peint brillant.
      material.roughness = Math.max(0.85, finish.roughness);
      material.metalness = finish.metalness;
    });
    this.solo(this.sock);
    return this.sock.geometry.boundingSphere!.clone();
  }

  private alive(): void {
    if (this.disposed) throw new Error('vestiaire : studio libéré');
  }

  dispose(): void {
    this.disposed = true;
    this.queue = Promise.resolve();
    this.release();
  }
}

/** Les géométries d'origine des maillages du studio : chaque découpe en tire une qui ne garde que les faces de la pièce. */
const whole = new WeakMap<THREE.Mesh, THREE.BufferGeometry>();

interface Cut {
  parts: [THREE.Mesh, THREE.BufferGeometry][];
  sphere: THREE.Sphere;
}
/**
 * Les découpes déjà faites, par personnage et par cadrage : une par emplacement (et modèle de lunettes), réutilisée
 * pour chaque couleur ; la mémoire reste bornée, et la photo suivante du même emplacement ne refiltre rien.
 */
const cuts = new WeakMap<PosedFigure, Map<string, Cut>>();

/**
 * Ne garde, dans les maillages du personnage, que les faces de la pièce : zones dessinées (`shown`), os, nœud et boîte
 * du cadrage ; renvoie la sphère qui les contient, à leur place sur le squelette. Les sommets restent ceux du modèle (même
 * mémoire) : seul l'index change. Aucune face gardée : une erreur (la case garde son dessin).
 */
export function isolate(posed: PosedFigure, shown: readonly number[], framing: Framing): THREE.Sphere {
  let byKey = cuts.get(posed);
  if (!byKey) cuts.set(posed, (byKey = new Map()));
  // Les nœuds cachés (une option du vélo qu'on ne porte pas) comptent : la découpe les écarte.
  const hidden: string[] = [];
  posed.group.traverse((o) => void (o.visible || hidden.push(o.name)));
  const key = JSON.stringify([framing.regions, framing.bones ?? null, framing.under ?? null, framing.within ?? null, shown, hidden]);
  let cut = byKey.get(key);
  if (!cut) byKey.set(key, (cut = cutOut(posed, shown, framing)));
  for (const [mesh, geometry] of cut.parts) {
    mesh.geometry = geometry;
    mesh.frustumCulled = false;
  }
  return cut.sphere.clone();
}

function cutOut(posed: PosedFigure, shown: readonly number[], framing: Framing): Cut {
  const points: number[] = [];
  const parts: Cut['parts'] = [];
  const v = new THREE.Vector3();
  const under = framing.under ? posed.group.getObjectByName(framing.under) : undefined;
  const within = framing.within && new THREE.Box3(new THREE.Vector3(...framing.within.min), new THREE.Vector3(...framing.within.max));
  posed.group.updateMatrixWorld(true);
  posed.group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || mesh.material !== posed.material) return;
    let source = whole.get(mesh);
    if (!source) whole.set(mesh, (source = mesh.geometry));
    const region = source.getAttribute('_region');
    const position = source.getAttribute('position');
    if (!region || !position) return;
    // Un nœud demandé que le modèle n'a pas (un bidon, sur le vélo de route) : rien à garder, pas le modèle entier.
    const inside = (!framing.under || (!!under && isUnder(mesh, under))) && isVisible(mesh);
    const skinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh ? (mesh as THREE.SkinnedMesh) : undefined;
    const bones = framing.bones && new Set(framing.bones);
    const skinIndex = source.getAttribute('skinIndex');
    const skinWeight = source.getAttribute('skinWeight');
    const kept = new Uint8Array(position.count);
    if (inside)
      for (let i = 0; i < position.count; i++) {
        if (!shown[Math.round(region.getX(i))]) continue;
        // Une pièce portée par des os n'est jamais sur un maillage sans squelette (le vélo).
        if (bones && (!skinned || !bones.has(skinned.skeleton.bones[strongest(skinIndex, skinWeight, i)]?.name ?? ''))) continue;
        v.fromBufferAttribute(position, i);
        if (skinned) skinned.applyBoneTransform(i, v);
        v.applyMatrix4(mesh.matrixWorld);
        if (within && !within.containsPoint(v)) continue;
        kept[i] = 1;
        points.push(v.x, v.y, v.z);
      }
    const index = source.getIndex();
    const faces: number[] = [];
    const count = index ? index.count : position.count;
    for (let t = 0; t + 2 < count; t += 3) {
      const a = index ? index.getX(t) : t;
      const b = index ? index.getX(t + 1) : t + 1;
      const c = index ? index.getX(t + 2) : t + 2;
      if (kept[a] && kept[b] && kept[c]) faces.push(a, b, c);
    }
    const piece = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(source.attributes)) piece.setAttribute(name, attribute);
    piece.setIndex(faces);
    parts.push([mesh, piece]);
  });
  const { center, radius } = sphereOf(points);
  return { parts, sphere: new THREE.Sphere(new THREE.Vector3(...center), radius) };
}

/** Rend aux maillages du personnage leurs géométries entières, après les découpes d'une photo. */
export function uncut(posed: PosedFigure): void {
  posed.group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    const source = mesh.isMesh ? whole.get(mesh) : undefined;
    if (source) mesh.geometry = source;
  });
}

/** Ni le nœud ni un de ses parents n'est caché. */
function isVisible(o: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

function isUnder(o: THREE.Object3D, ancestor: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === ancestor) return true;
  return false;
}

/** L'os qui porte le plus le sommet `i`. */
function strongest(index: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, weight: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number): number {
  let best = 0;
  let bone = index.getX(i);
  for (let k = 0; k < 4; k++) {
    const w = weight.getComponent(i, k);
    if (w > best) {
      best = w;
      bone = index.getComponent(i, k);
    }
  }
  return bone;
}
