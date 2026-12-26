import * as THREE from 'three/webgpu';
import type { RemoteRiderView } from '../../infra/net/world-client';
import { LeaderCrown } from './leader-crown';
import { LeaderSight, type LeaderBeacon } from './leader-sight';
import type { OthersLayer } from './others';

/** Ce que l'image d'un instant dit du meneur au reste de la vue et au HUD. */
export interface LeaderFrame {
  /** Il est dessiné : où poser son nom (hauteur dans le monde). */
  tag?: { slot: number; topY: number };
  /** Il est hors de vue : où le chercher. */
  beacon?: LeaderBeacon;
}

/** Le meneur d'une séance de groupe dans la scène : sa couronne, et s'il faut le signaler hors champ. */
export class LeaderMarker {
  private readonly head = new THREE.Vector3();

  constructor(
    private readonly crown = new LeaderCrown(),
    private readonly sight = new LeaderSight(),
  ) {}

  get object(): THREE.Object3D {
    return this.crown.object;
  }

  /** À appeler à chaque image, caméra à jour. `slot` : le meneur à repérer ; `undefined` : personne. */
  update(
    dtS: number,
    slot: number | undefined,
    riders: readonly RemoteRiderView[],
    others: Pick<OthersLayer, 'headOf'>,
    self: THREE.Vector3,
    camera: THREE.Camera,
  ): LeaderFrame {
    const leader = slot === undefined ? undefined : riders.find((r) => r.slot === slot);
    const head = leader && others.headOf(leader.slot, this.head);
    const topY = this.crown.update(dtS, head, camera.position);
    const at = leader && { name: leader.name, x: head?.x ?? leader.point.x, y: head?.y ?? self.y, z: head?.z ?? leader.point.z };
    // Dans le peloton, même derrière moi, il est avec moi : rien à chercher.
    const beacon = this.sight.look(leader?.inPack ? undefined : at, head !== undefined, self, camera);
    return {
      ...(leader && topY !== undefined ? { tag: { slot: leader.slot, topY } } : {}),
      ...(beacon ? { beacon } : {}),
    };
  }

  dispose(): void {
    this.crown.dispose();
  }
}
