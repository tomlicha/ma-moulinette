import type * as THREE from 'three/webgpu';
import { VISORED, type OtherHelmet } from '../../domain/progress/wardrobe/helmet-model';
import { GLASSES_REGIONS } from '../core/asset-contract';
import { loadHelmet, readyHelmet } from '../core/helmet-assets';
import type { Kit, RegionMaterial } from '../core/region-material';

/** Les zones de la coque d'origine : cachées quand une autre est posée. */
export const OWN_SHELL = ['helmet', 'helmetAlt', 'helmetLiner'] as const;
/** Toutes les lunettes : cachées sous la visière d'un casque qui en a une. */
const EYEWEAR = Object.values(GLASSES_REGIONS).flatMap(({ lens, frame }) => [lens, frame]);

/**
 * La coque d'un autre modèle de casque sur un personnage : elle suit la tenue (`material.onShape`), se charge quand on la
 * porte, se pose sur l'os de la tête et cache celle d'origine. Jusque-là, et si elle ne vient pas, on garde l'aéro.
 */
export class HelmetSwap {
  private readonly head: THREE.Object3D;
  private readonly light: boolean;
  private mesh?: THREE.Mesh;
  private shown?: OtherHelmet;
  private disposed = false;

  /** `casting` : le personnage porte-t-il une ombre au moment de la pose ? */
  constructor(
    figure: THREE.Object3D,
    private readonly material: RegionMaterial,
    private readonly casting: () => boolean = () => true,
    private readonly load = loadHelmet,
    private readonly ready = readyHelmet,
  ) {
    const head = figure.getObjectByName('head');
    if (!head) throw new Error('modèle incomplet : head absent');
    this.head = head;
    this.light = !!figure.userData.light;
    material.onShape = (kit) => this.apply(kit);
    this.apply(material.worn);
  }

  private apply(kit: Kit): void {
    if (this.disposed) return;
    const model = kit.helmetModel === 'aero' ? undefined : kit.helmetModel;
    if (model !== this.shown) this.remove();
    if (!model) return;
    if (!this.mesh) {
      const source = this.ready(model, this.light);
      if (!source) {
        // Sans le fichier (hors ligne), la coque d'origine reste ; on réessaiera à la prochaine tenue.
        void this.load(model, this.light).then(
          () => this.material.worn.helmetModel === model && this.ready(model, this.light) && this.apply(this.material.worn),
          (e: unknown) => console.warn('rendu 3D : casque non chargé', e),
        );
        return;
      }
      const mesh = source.clone() as THREE.Mesh;
      mesh.material = this.material;
      mesh.castShadow = this.casting();
      mesh.receiveShadow = true;
      this.head.add(mesh);
      this.mesh = mesh;
      this.shown = model;
    }
    this.material.hide(VISORED.includes(model) ? [...OWN_SHELL, ...EYEWEAR] : OWN_SHELL);
  }

  private remove(): void {
    this.mesh?.removeFromParent();
    this.mesh = this.shown = undefined;
  }

  dispose(): void {
    this.remove();
    this.disposed = true;
  }
}
