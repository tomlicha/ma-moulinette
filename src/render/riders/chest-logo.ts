import * as THREE from 'three/webgpu';
import type { Logo } from '../../domain/progress/wardrobe/pieces';
import crestUrl from '../../assets/logos/crest.png?url';
import type { Kit, RegionMaterial } from '../core/region-material';

/**
 * Où se pose l'écusson sur l'os `chest` (y le long du buste, z vers l'avant), en m. Penché sur son vélo, le cycliste
 * montre surtout son dos : un grand écusson entre les omoplates, que la caméra de la sortie voit, et un petit sur la
 * poitrine gauche, que le garage voit.
 */
const SPOTS = [
  { x: 0.055, y: 0.075, z: 0.128, width: 0.055, yaw: 0 },
  { x: 0, y: 0.055, z: -0.13, width: 0.09, yaw: Math.PI },
];
const ASPECT = 525 / 384;

const URLS: Record<Logo, string> = { crest: crestUrl };
const loading = new Map<Logo, Promise<THREE.Texture | undefined>>();
const ready = new Map<Logo, THREE.Texture>();

/** Charge le dessin de l'écusson : à attendre avant un dessin unique (miroir du vestiaire, portrait), qui ne se redessine pas tout seul. */
export function preloadLogo(logo: Logo): Promise<THREE.Texture | undefined> {
  let p = loading.get(logo);
  if (!p) {
    p = new THREE.TextureLoader().loadAsync(URLS[logo]).then(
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
 * L'écusson du maillot : un petit plan posé sur la poitrine, porté par l'os `chest`, visible seulement quand la tenue
 * en porte un. Un seul plan par personnage, une seule texture partagée ; la matière à zones, sans coordonnées de texture,
 * ne peut pas le peindre.
 */
export class ChestLogo {
  private readonly meshes: THREE.Mesh[];
  private readonly material = new THREE.MeshStandardMaterial({ roughness: 0.8, transparent: true, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2 });
  private wanted?: Logo;

  constructor(chest: THREE.Object3D, material: RegionMaterial, kit?: Kit) {
    this.meshes = SPOTS.map((spot) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(spot.width, spot.width * ASPECT), this.material);
      mesh.position.set(spot.x, spot.y, spot.z);
      mesh.rotation.y = spot.yaw;
      mesh.frustumCulled = false;
      chest.add(mesh);
      return mesh;
    });
    this.apply(kit ?? {});
    material.onPaint = (next) => this.apply(next);
  }

  /** Montre l'écusson de la tenue, dès que son dessin est chargé ; caché sans écusson ou en attendant. */
  private apply(kit: Kit): void {
    const logo = kit.logo;
    this.wanted = logo;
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
    void preloadLogo(logo).then(() => {
      if (this.wanted === logo) this.apply({ logo });
    });
  }
}
