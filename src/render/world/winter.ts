import { float, max, mul, positionWorld, smoothstep, sub } from 'three/tsl';
import type Node from 'three/src/nodes/core/Node.js';
import type { Fade, RealRegion } from '../../domain/course/network';
import { WorldLayout } from './world-layout';

/**
 * Où l'hiver est à l'image : la part de neige en (x, z), de 0 (pays inventé, ou hors saison) à 1 (au cœur de Montréal
 * ou de Mont-Tremblant). Elle suit le fondu du relief des régions marquées `winter` (`docs/design/vraies-routes.md`),
 * ou leur `winterFadeX` : le blanc s'installe avec le relief réel, sans frontière nette. Le même calcul existe pour le processeur (`at`) et pour
 * la carte graphique (`node`, sur la position du pixel).
 */
export class WinterMask {
  private cached: Node<'float'> | undefined;

  private constructor(private readonly regions: readonly RealRegion[]) {}

  /** Le masque d'un monde : inactif hors saison, ou si aucune de ses régions ne passe l'hiver sous la neige. */
  static of(layout: WorldLayout, inSeason: boolean): WinterMask {
    return new WinterMask(inSeason ? layout.regions.map((r) => r.def).filter((d) => d.winter === true) : []);
  }

  /** Y a-t-il de la neige quelque part ? Sinon, rien n'est touché : le monde est celui d'avant, au bit près. */
  get active(): boolean {
    return this.regions.length > 0;
  }

  /** Part de neige en (x, z). */
  at(x: number, z: number): number {
    let k = 0;
    for (const r of this.regions) k = Math.max(k, WorldLayout.fade(r.winterFadeX ?? r.terrainFadeX, x) * (r.terrainFadeZ ? WorldLayout.fade(r.terrainFadeZ, z) : 1));
    return k;
  }

  /** La même part, pour la carte graphique, sur la position du pixel dans le monde. */
  node(): Node<'float'> {
    if (!this.cached) {
      const x = positionWorld.x;
      const z = positionWorld.z;
      let k: Node<'float'> = float(0);
      for (const r of this.regions) {
        const fx = fadeNode(r.winterFadeX ?? r.terrainFadeX, x);
        const w = r.terrainFadeZ ? mul(fx, fadeNode(r.terrainFadeZ, z)) : fx;
        k = max(k, w) as unknown as Node<'float'>;
      }
      this.cached = k;
    }
    return this.cached;
  }
}

/** `WorldLayout.fade` en TSL. */
function fadeNode(f: Fade, v: Node<'float'>): Node<'float'> {
  if (f.length === 4) return mul(smoothstep(f[0], f[1], v), sub(1, smoothstep(f[2], f[3], v))) as unknown as Node<'float'>;
  const [a, b] = f;
  return (a < b ? smoothstep(a, b, v) : sub(1, smoothstep(b, a, v))) as unknown as Node<'float'>;
}
