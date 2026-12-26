import * as THREE from 'three/webgpu';
import { fillLot, readLots, type LotRecord } from './baked-instances';

/**
 * Les maillages instanciés du mobilier de bord de route (piquets, bornes, parapet, glissières, poteaux, lampadaires).
 * Construits, ils se remplissent instance par instance ; relus d'un fichier précalculé (`baked-roadside.ts`), ils
 * reçoivent d'un coup les matrices et les couleurs écrites à la compilation : le calcul de leur place n'a plus lieu.
 */
export class RoadsideLots {
  /** Chaque maillage fabriqué, dans l'ordre : c'est ce que le précalcul écrit. */
  readonly made: THREE.InstancedMesh[] = [];
  private readonly saved = new Map<string, LotRecord>();

  /** `baked` : le fichier précalculé, ou rien pour calculer. */
  constructor(baked?: ArrayBuffer) {
    this.replaying = baked !== undefined;
    if (baked) for (const lot of readLots(baked).lots) this.saved.set(lot.part, lot);
  }

  /** Vrai quand les instances viennent du fichier : les boucles qui les placent n'ont pas à tourner. */
  readonly replaying: boolean;

  /** Le fichier contenait-il des instances de cette sorte ? */
  has(part: string): boolean {
    return (this.saved.get(part)?.count ?? 0) > 0;
  }

  /** Un lot de `capacity` instances de `geo` (sorte `part`) : vide à remplir, ou rempli depuis le fichier. */
  lot(part: string, geo: THREE.BufferGeometry, capacity: number, shadows: boolean): THREE.InstancedMesh {
    const record = this.saved.get(part);
    const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.8 }), Math.max(1, this.replaying ? (record?.count ?? 0) : capacity));
    m.castShadow = shadows;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.count = 0;
    m.name = `roadside-${part}`;
    m.userData.part = part;
    if (record) fillLot(m, record);
    this.made.push(m);
    return m;
  }
}
