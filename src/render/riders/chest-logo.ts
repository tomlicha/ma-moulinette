import * as THREE from 'three/webgpu';
import type { Logo } from '../../domain/progress/wardrobe/pieces';
import crestUrl from '../../assets/logos/crest.png?url';
import type { Kit, RegionMaterial } from '../core/region-material';

/**
 * Où se pose l'écusson sur l'os `chest` (y le long du buste, z vers l'avant), en m. Penché sur son vélo, le cycliste
 * montre surtout son dos : un très grand écusson au milieu du dos, que la caméra de la sortie voit, et un moyen sur la
 * poitrine, que le garage et le miroir du vestiaire voient. `tilt` (rad) suit la pente du buste ; `radius` courbe le plan.
 */
const SPOTS = [
  { x: 0.03, y: 0.085, z: 0.15, width: 0.19, yaw: 0, tilt: -0.45, radius: 0.16 },
  { x: 0, y: -0.085, z: -0.165, width: 0.27, yaw: Math.PI, tilt: -0.25, radius: 0.19 },
];
const ASPECT = 525 / 384;

/** Un plan courbé autour de l'axe du buste (rayon `radius`) : l'écusson épouse le dos au lieu de couper dans les omoplates. */
function curved(width: number, height: number, radius: number): THREE.PlaneGeometry {
  const g = new THREE.PlaneGeometry(width, height, 24, 1);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = Math.min(Math.abs(pos.getX(i)), radius * 0.95);
    pos.setZ(i, Math.sqrt(radius * radius - x * x) - radius);
  }
  g.computeVertexNormals();
  return g;
}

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
 * en porte un. Deux plans par personnage, non éclairés (leurs vraies couleurs, de face comme de dos), une seule texture partagée ; la matière à zones, sans coordonnées de texture,
 * ne peut pas le peindre.
 */
export class ChestLogo {
  private readonly meshes: THREE.Mesh[];
  private readonly material = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2 });
  private wanted?: Logo;

  constructor(chest: THREE.Object3D, material: RegionMaterial, kit?: Kit) {
    this.meshes = SPOTS.map((spot) => {
      const mesh = new THREE.Mesh(curved(spot.width, spot.width * ASPECT, spot.radius), this.material);
      mesh.position.set(spot.x, spot.y, spot.z);
      mesh.rotation.set(spot.tilt, spot.yaw, 0);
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
