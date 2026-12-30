import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { FAR_MARGIN_M, WorldLayout } from './world-layout';

/**
 * Empreinte exacte du relief : les accélérations de `WorldLayout` (index spatiaux, sorties anticipées) ne doivent rien
 * changer au monde, au bit près. Si le relief change volontairement (nouvelles règles, nouveau parcours), relancer ce
 * test et recopier la nouvelle empreinte affichée.
 */
// Mont-Tremblant ajouté le 27 novembre 2026 (avant lui : 2dffd3df:829080). Sans lui, le passage à plusieurs régions
// redonnait l'empreinte d'avant au bit près ; seul le plafond de la distance à la route au cœur des régions réelles
// (`NEAREST_CAP_M`) la change, loin des routes de l'Alpe.
// Montréal ajouté le 29 novembre 2026 (avant lui : cfba4688:2959992) ; sans lui, le passage aux fondus en z redonne
// cette empreinte-là au bit près.
// Les lacs de Mont-Tremblant ajoutés le 2 décembre 2026 (avant eux : c8bd8ba7:2959992) : le relief change seulement dans
// la région de Mont-Tremblant, autour de ses lacs.
// Puis les rivières sous les ponts de Mont-Tremblant (avant elles : 159157ae:2959992).
// Puis les virages lissés du 26 décembre 2026 (avant eux : fb4a45e4:2959992) : les routes ont bougé d’au plus 1 m.
// Puis la montée de l’Alpe remise sur la D 211 (avant elle : 127a5ee7:2959992) : le monde s’élargit de 55 m à l’ouest, la
// grille aussi, et le sol bouge ailleurs de quelques centimètres (3 m au plus, loin des routes).
const EXPECTED = '3094cba3:2952936';

/** FNV-1a sur les bits exacts des nombres. */
function fingerprint(values: number[]): string {
  const view = new DataView(new ArrayBuffer(8));
  let h = 0x811c9dc5;
  for (const v of values) {
    view.setFloat64(0, v);
    for (let i = 0; i < 8; i++) h = Math.imul(h ^ view.getUint8(i), 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0') + ':' + values.length;
}

describe('WorldLayout, relief au bit près', () => {
  it('donne les mêmes hauteurs, distances et routes les plus proches', () => {
    const layout = new WorldLayout(COL_DES_ERABLES);
    const b = layout.bounds;
    const values: number[] = [];
    // Grille irrégulière (pas premiers) sur tout le terrain dessiné, marge du relief lointain comprise.
    for (let x = b.minX - FAR_MARGIN_M; x <= b.maxX + FAR_MARGIN_M; x += 37.3) {
      for (let z = b.minZ - FAR_MARGIN_M; z <= b.maxZ + FAR_MARGIN_M; z += 41.7) {
        const hit = layout.nearestRoad(x, z);
        values.push(layout.groundAlt(x, z), layout.roadDistanceAt(x, z), layout.farAlt(x, z), hit.dist, hit.alt, hit.edge, hit.s);
      }
    }
    expect(fingerprint(values)).toBe(EXPECTED);
  });
});
