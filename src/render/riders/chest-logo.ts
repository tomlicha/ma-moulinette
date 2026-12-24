import * as THREE from 'three/webgpu';
import type { Logo } from '../../domain/progress/wardrobe/pieces';
import crestUrl from '../../assets/logos/crest.png?url';
import { REGION } from '../core/asset-contract';
import type { Kit, RegionMaterial } from '../core/region-material';
import type { RegionName } from '../core/asset-contract';
import { isSuit, preloadSuit, SuitPrint, suitReady, type Slice } from './suit-print';
import { overFrames } from '../core/over-frames';
import type { Steps } from '../../shared/util/background';

/**
 * Où s'imprime l'écusson, vu dans le repère de l'os `chest` à la pose de liaison (x vers la gauche, y le long du buste), en m.
 * Penché sur son vélo, le cycliste montre surtout son dos : un très grand écusson au milieu du dos, que la caméra de la
 * sortie voit, et un moyen sur la poitrine, que le garage et le miroir du vestiaire voient. `facing` : devant (1) ou derrière (-1).
 */
const SPOTS = [
  { facing: 1, x: 0.03, y: 0.085, width: 0.19 },
  { facing: -1, x: 0, y: -0.005, width: 0.18 },
];
/** Hauteur sur largeur de `crest.png`, marge transparente comprise. */
const ASPECT = 533 / 392;
/** Décollement du maillot (m), pour ne pas scintiller avec lui. */
const LIFT = 0.0015;
const TRUNK = new Set(['pelvis', 'spine', 'chest', 'neck']);
const JERSEY = new Set<number>([REGION.jersey, REGION.jerseyAlt, REGION.jerseyAccent]);

/**
 * La peau du maillot sous les écussons : les triangles du buste qu'ils couvrent, avec leurs os et leurs poids, et des
 * coordonnées de texture projetées de face et de dos. Ils suivent donc le corps dans toutes les poses, sur tous les modèles.
 */
function decal(source: THREE.SkinnedMesh): THREE.BufferGeometry {
  const g = source.geometry;
  const [position, normal, joints, weights, region] = ['position', 'normal', 'skinIndex', 'skinWeight', '_region'].map((n) => g.getAttribute(n));
  const { bones, boneInverses } = source.skeleton;
  const chest = boneInverses[bones.findIndex((b) => b.name === 'chest')]!;
  const toChest = chest.clone().multiply(source.bindMatrix);
  const normalToBind = new THREE.Matrix3().getNormalMatrix(source.bindMatrix);
  const normalToChest = new THREE.Matrix3().getNormalMatrix(toChest);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();

  /** Sur le maillot et porté par le tronc (les manches et les bras devant la poitrine n'en sont pas). */
  const usable = (i: number) => {
    if (!JERSEY.has(Math.round(region!.getX(i)))) return false;
    let trunk = 0;
    let total = 0;
    for (let k = 0; k < 4; k++) {
      const w = weights!.getComponent(i, k);
      total += w;
      if (TRUNK.has(bones[joints!.getComponent(i, k)]!.name)) trunk += w;
    }
    return trunk > total / 2;
  };

  const out = { position: [] as number[], uv: [] as number[], skinIndex: [] as number[], skinWeight: [] as number[] };
  const index = g.index!;
  for (const spot of SPOTS) {
    const height = spot.width * ASPECT;
    for (let t = 0; t < index.count; t += 3) {
      const tri = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
      if (!tri.every(usable)) continue;
      const facing = tri.reduce((s, i) => s + n.fromBufferAttribute(normal as THREE.BufferAttribute, i).applyMatrix3(normalToChest).normalize().z, 0) / 3;
      if (facing * spot.facing < 0.2) continue;
      const uv = tri.map((i) => {
        p.fromBufferAttribute(position as THREE.BufferAttribute, i).applyMatrix4(toChest);
        return [(spot.facing * (p.x - spot.x)) / spot.width + 0.5, (p.y - spot.y) / height + 0.5] as const;
      });
      // Hors du dessin : tout le triangle du même côté d'un de ses bords.
      if ([0, 1].some((a) => uv.every((c) => c[a]! < 0) || uv.every((c) => c[a]! > 1))) continue;
      tri.forEach((i, c) => {
        n.fromBufferAttribute(normal as THREE.BufferAttribute, i).applyMatrix3(normalToBind).normalize();
        p.fromBufferAttribute(position as THREE.BufferAttribute, i).applyMatrix4(source.bindMatrix).addScaledVector(n, LIFT);
        out.position.push(p.x, p.y, p.z);
        out.uv.push(...uv[c]!);
        for (let k = 0; k < 4; k++) {
          out.skinIndex.push(joints!.getComponent(i, k));
          out.skinWeight.push(weights!.getComponent(i, k));
        }
      });
    }
  }
  const made = new THREE.BufferGeometry();
  made.setAttribute('position', new THREE.Float32BufferAttribute(out.position, 3));
  made.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
  made.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(out.skinIndex, 4));
  made.setAttribute('skinWeight', new THREE.Float32BufferAttribute(out.skinWeight, 4));
  return made;
}

/** Une géométrie par modèle, partagée par tous les coureurs qui le portent. */
const decals = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

/** Les maillages à squelette d'un personnage qui reçoivent un dessin. */
function printable(figure: THREE.Object3D): THREE.SkinnedMesh[] {
  const sources: THREE.SkinnedMesh[] = [];
  figure.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (mesh.isSkinnedMesh && mesh.geometry.getAttribute('_region')) sources.push(mesh);
  });
  return sources;
}

/** La géométrie de l'écusson sur ce maillage, calculée à la première demande. */
function decalOf(source: THREE.SkinnedMesh): THREE.BufferGeometry {
  let geometry = decals.get(source.geometry);
  if (!geometry) decals.set(source.geometry, (geometry = decal(source)));
  return geometry;
}

/** Les géométries de l'écusson d'un modèle, calculées d'avance, un maillage par étape : le premier coureur les trouve prêtes. */
export function* decalSteps(figure: THREE.Object3D): Steps {
  for (const source of printable(figure)) {
    decalOf(source);
    yield;
  }
}

/** Prépare le programme graphique d'un objet encore caché (`compileUnseen`). */
export type Prepare = (object: THREE.Object3D) => Promise<unknown>;

/** Les combinaisons d'amis en attente : une seule se construit à la fois, pour n'en ajouter qu'une étape par image. */
let queue: Promise<unknown> = Promise.resolve();
const inSlices: Slice = (steps) => {
  const built = queue.then(() => overFrames(steps));
  queue = built.catch(() => {});
  return built;
};

const URLS: Partial<Record<Logo, string>> = { crest: crestUrl };
const loading = new Map<Logo, Promise<THREE.Texture | undefined>>();
const ready = new Map<Logo, THREE.Texture>();

/** Charge le dessin de l'écusson ou de la combinaison : à attendre avant un dessin unique (miroir du vestiaire, portrait), qui ne se redessine pas tout seul. */
export function preloadLogo(logo: Logo): Promise<THREE.Texture | undefined> {
  let p = loading.get(logo);
  if (!p) {
    const url = URLS[logo];
    p =
      isSuit(logo) || !url
        ? preloadSuit().then(() => undefined)
        : new THREE.TextureLoader().loadAsync(url).then(
            (t) => {
              t.colorSpace = THREE.SRGBColorSpace;
              t.anisotropy = 4;
              ready.set(logo, t);
              return t;
            },
            () => undefined,
          );
    loading.set(logo, p);
  }
  return p;
}

/**
 * L'écusson du maillot, imprimé sur le personnage et porté par son squelette, visible seulement quand la tenue en porte
 * un. Non éclairé (ses vraies couleurs, de face comme de dos), une seule texture partagée ; la matière à zones, sans
 * coordonnées de texture, ne peut pas le peindre. Une combinaison de triathlon (`SuitPrint`) prend sa place quand la tenue en porte une.
 *
 * Avec `prepare` (un ami, en pleine sortie), rien ne fige l'image : la combinaison se construit par tranches (`slice`), et
 * un dessin neuf reste caché le temps que son programme soit prêt. Sans lui, tout est fait au retour.
 */
export class ChestLogo {
  private readonly meshes: THREE.Mesh[] = [];
  private readonly material = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2 });
  private readonly suit: SuitPrint;
  /** Écusson et combinaison sont posés sous ces groupes (un par parent du corps) : on les cache d'un coup, sans toucher à ce que chaque dessin montre. */
  private readonly holders = new Map<THREE.Object3D, THREE.Group>();
  /** Les matières déjà préparées : les mêmes dessins ne se recompilent pas. */
  private readonly prepared = new WeakSet<THREE.Material>();
  private preparing = false;
  /** La dernière tenue demandée : un chargement qui aboutit après une autre repeinte ne la remplace pas. */
  private kit: Kit = {};
  private only?: readonly RegionName[];
  private shown = true;
  private disposed = false;

  /** `figure` : le personnage (son maillage à squelette reçoit l'écusson). */
  constructor(
    figure: THREE.Object3D,
    material: RegionMaterial,
    kit?: Kit,
    private readonly prepare?: Prepare,
    private readonly slice: Slice = inSlices,
  ) {
    const sources = printable(figure);
    const holderOf = (source: THREE.SkinnedMesh) => {
      let holder = this.holders.get(source.parent!);
      if (!holder) {
        this.holders.set(source.parent!, (holder = new THREE.Group()));
        source.parent!.add(holder);
      }
      return holder;
    };
    this.suit = new SuitPrint(sources, holderOf);
    for (const source of sources) {
      const mesh = new THREE.SkinnedMesh(decalOf(source), this.material);
      holderOf(source).add(mesh);
      mesh.bind(source.skeleton, new THREE.Matrix4());
      mesh.frustumCulled = false;
      mesh.userData.noShadow = true; // le corps porte déjà l'ombre, et son programme d'ombre n'est pas préparé
      this.meshes.push(mesh);
    }
    this.apply(kit ?? {});
    material.onPaint = (next, only) => this.apply(next, only);
  }

  /** Un écusson ou une combinaison est réellement à l'écran : dessiné, compilé, et pas caché. */
  get visible(): boolean {
    return [...this.holders.values()].some((holder) => holder.visible && holder.children.some((o) => o.visible));
  }

  /** Cache ou remontre l'écusson et la combinaison sans rien refaire (un coureur qui s'éloigne puis revient). */
  show(shown: boolean): void {
    if (shown === this.shown) return;
    this.shown = shown;
    this.reveal();
  }

  /** Montre l'écusson ou la combinaison de la tenue, dès que leurs dessins sont chargés ; cachés sans logo ou en attendant. */
  private apply(kit: Kit, only?: readonly RegionName[]): void {
    if (this.disposed) return;
    this.kit = kit;
    this.only = only;
    // Rien n'est retiré tant qu'une préparation lit les dessins : la dernière tenue est posée quand elle finit.
    if (this.preparing) return;
    this.draw(kit, only);
    this.reveal();
  }

  private draw(kit: Kit, only?: readonly RegionName[]): void {
    const logo = kit.logo;
    if (isSuit(logo)) {
      for (const m of this.meshes) m.visible = false;
      if (suitReady()) {
        this.suit.apply(logo, !only || only.includes('shorts'), kit.wearer, this.prepare && this.slice);
        // Construite par tranches : une fois posée, elle reste à préparer et à montrer.
        void this.suit.building?.then(() => {
          if (this.kit === kit) this.apply(kit, only);
        });
      } else {
        this.suit.apply(undefined);
        void preloadLogo(logo).then(() => {
          if (this.kit === kit) this.apply(kit, only);
        });
      }
      return;
    }
    this.suit.apply(undefined);
    const texture = logo ? ready.get(logo) : undefined;
    for (const m of this.meshes) m.visible = !!texture;
    if (!logo || texture) {
      if (texture) {
        const m = this.material;
        if (m.map !== texture) {
          m.map = texture;
          m.needsUpdate = true;
        }
      }
      return;
    }
    void preloadLogo(logo).then((loaded) => {
      // Sans dessin (fichier introuvable), on n'insiste pas : redemander tournerait sans fin.
      if (loaded && this.kit === kit) this.apply(kit, only);
    });
  }

  /** Montre les dessins, ou les garde cachés et les prépare d'abord s'il y en a de neufs. */
  private reveal(): void {
    if (this.preparing || this.disposed) return;
    const fresh: THREE.Material[] = [];
    if (this.prepare) {
      for (const holder of this.holders.values()) {
        for (const o of holder.children) {
          const material = (o as THREE.Mesh).material as THREE.Material;
          if (o.visible && !this.prepared.has(material)) fresh.push(material);
        }
      }
    }
    for (const holder of this.holders.values()) holder.visible = this.shown && !fresh.length;
    if (fresh.length) void this.prepareThenReveal(fresh);
  }

  private async prepareThenReveal(fresh: readonly THREE.Material[]): Promise<void> {
    this.preparing = true;
    try {
      await Promise.all([...this.holders.values()].map((holder) => this.prepare!(holder)));
    } catch (e) {
      console.warn('rendu 3D : préparation du dessin impossible', e); // il compilera à sa première image
    }
    for (const material of fresh) this.prepared.add(material);
    this.preparing = false;
    if (this.disposed) this.free();
    else this.apply(this.kit, this.only);
  }

  /**
   * Retire l'écusson et la combinaison du personnage et libère ce qui est à lui : sa matière, les textures de la
   * combinaison, l'abonnement au nom. La géométrie et le dessin de l'écusson, partagés entre coureurs, restent. Pendant
   * une préparation, ils sont retirés tout de suite mais libérés à sa fin : elle renverrait sinon les textures à la puce.
   */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const holder of this.holders.values()) holder.removeFromParent();
    if (!this.preparing) this.free();
  }

  private free(): void {
    this.suit.apply(undefined);
    for (const m of this.meshes) m.removeFromParent();
    this.material.dispose();
  }
}
