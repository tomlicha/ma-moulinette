import { describe, expect, it } from 'vitest';
import { LabelPlacer, type LabelBox } from './map-labels';
import { renderNetworkMap } from './network-map';
import { COL_DES_ERABLES } from './courses/col-des-erables';

const FRAME: LabelBox = { x0: 0, y0: 0, x1: 1000, y1: 1000 };
const box = (x0: number, y0: number, w = 100, h = 30): LabelBox => ({ x0, y0, x1: x0 + w, y1: y0 + h });
/** Une route verticale en x = 500, un point tous les 4 px. */
const road = Array.from({ length: 250 }, (_, i) => ({ x: 500, y: i * 4 }));

describe('LabelPlacer', () => {
  it('garde la place préférée quand rien ne la gêne', () => {
    const placer = new LabelPlacer(road, FRAME, 8);
    expect(placer.place([{ box: box(100, 100), at: 'gauche' }, { box: box(600, 100), at: 'droite' }]).at).toBe('gauche');
  });

  it('écarte une place posée sur le tracé', () => {
    const placer = new LabelPlacer(road, FRAME, 8);
    expect(placer.place([{ box: box(450, 100), at: 'sur la route' }, { box: box(520, 100), at: 'à côté' }]).at).toBe('à côté');
  });

  it('écarte une place déjà prise par une autre étiquette ou une zone réservée', () => {
    const placer = new LabelPlacer([], FRAME, 8);
    placer.block(box(100, 100));
    expect(placer.place([{ box: box(120, 110), at: 'dessus' }, { box: box(120, 200), at: 'dessous' }]).at).toBe('dessous');
    expect(placer.place([{ box: box(130, 205), at: 'encore dessous' }, { box: box(300, 300), at: 'ailleurs' }]).at).toBe('ailleurs');
  });

  it('ne sort pas du cadre', () => {
    const placer = new LabelPlacer([], FRAME, 8);
    expect(placer.place([{ box: box(950, 100), at: 'dehors' }, { box: box(800, 100), at: 'dedans' }]).at).toBe('dedans');
  });
});

describe('la carte de Montréal', () => {
  it('écrit les noms de ses carrefours hors du tracé', () => {
    const { svg } = renderNetworkMap(COL_DES_ERABLES, { selected: 'montreal' });
    // Le tracé du parcours choisi : ses chemins aux couleurs du parcours.
    const pts = [...svg.matchAll(/<path d="([^"]+)" stroke="#6D4AFF" stroke-width="8"/g)].flatMap((m) =>
      [...m[1]!.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((p) => ({ x: Number(p[1]), y: Number(p[2]) })),
    );
    expect(pts.length).toBeGreaterThan(100);
    for (const name of ['Côte Camillien-Houde', 'Université de Montréal', 'Côte-des-Neiges', 'Ligne d’arrivée']) {
      const m = new RegExp(`<text x="([\\d.]+)" y="([\\d.]+)" font-size="16" font-weight="800" fill="#14171A" text-anchor="(\\w+)"[^>]*>${name}</text>`).exec(svg);
      expect(m, name).not.toBeNull();
      const x = Number(m![1]);
      const y = Number(m![2]);
      const w = name.length * 16 * 0.6;
      const x0 = m![3] === 'start' ? x : m![3] === 'end' ? x - w : x - w / 2;
      // Aucun point du tracé sous le nom (à la demi-largeur du trait près).
      const under = pts.filter((p) => p.x > x0 - 4 && p.x < x0 + w + 4 && p.y > y - 14 && p.y < y + 4);
      expect(under, name).toEqual([]);
    }
  });
});
