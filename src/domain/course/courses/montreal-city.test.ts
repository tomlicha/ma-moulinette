import { describe, expect, it } from 'vitest';
import { BUILDING_FIELDS, MONTREAL_BUILDINGS } from './montreal-buildings-data';
import { regionToWorld } from '../network';
import { undelta } from './alpe-dhuez-data';
import { MONTREAL_EDGES, MONTREAL_REGION } from './montreal';
import { MONTREAL_ROADS } from './montreal-data';
import { crossStreets, liaisonBuildings, measuredBuildings, montrealBuildings, shops, type CityBuilding } from './montreal-city';
import { MONTREAL_SHOPS } from './montreal-shops-data';

/** Une ligne droite de 1 100 m le long de x, un point tous les 20 m. */
const straight = Array.from({ length: 56 }, (_, i) => ({ x: 1000 + i * 20, z: 2000 }));
const HALF = 3.5;

/** Les quatre coins d'un immeuble. */
function corners(b: CityBuilding): [number, number][] {
  const c = Math.cos(b.angle);
  const s = Math.sin(b.angle);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [b.x + (u! * b.w * c) / 2 - (v! * b.d * s) / 2, b.z + (u! * b.w * s) / 2 + (v! * b.d * c) / 2]);
}

describe('immeubles relevés, posés dans le monde', () => {
  const all = measuredBuildings();

  it('en donne un par immeuble des données, à son mur, sa hauteur et son toit', () => {
    expect(all).toHaveLength(MONTREAL_BUILDINGS.length / BUILDING_FIELDS);
    expect(all[0]!.wallM).toBe(MONTREAL_BUILDINGS[5]);
    expect(all[0]!.w).toBe(MONTREAL_BUILDINGS[2]);
    expect(all[0]!.flat).toBe(MONTREAL_BUILDINGS[7] === 1);
  });

  it('les pose au bord des routes du circuit tournées, pas dans le plan local', () => {
    const roadPoints = MONTREAL_EDGES.filter((e) => e.id !== 'montreal-liaison').flatMap((e) => e.plan!.map(([x, z]) => ({ x, z })));
    for (const b of all) expect(Math.min(...roadPoints.map((p) => Math.hypot(p.x - b.x, p.z - b.z))), `${b.x}, ${b.z}`).toBeLessThan(400);
  });
});

describe('les rangées de la liaison inventée', () => {
  const rows = liaisonBuildings(straight);

  it('bordent la route des deux côtés', () => {
    expect(rows.filter((b) => b.z > 2000).length).toBeGreaterThanOrEqual(10);
    expect(rows.filter((b) => b.z < 2000).length).toBeGreaterThanOrEqual(10);
  });

  it('gardent chaque coin à plus de 6 m du bord de la chaussée, et sont plats, de 9 à 18 m de haut', () => {
    for (const b of rows) {
      for (const [, z] of corners(b)) expect(Math.abs(z - 2000)).toBeGreaterThan(HALF + 6);
      expect(b.wallM).toBeGreaterThanOrEqual(9);
      expect(b.wallM).toBeLessThanOrEqual(18);
      expect(b.flat).toBe(true);
    }
  });

  it('laissent au moins 2 m entre voisins d’un même côté', () => {
    for (const side of [1, -1]) {
      const list = rows.filter((b) => Math.sign(b.z - 2000) === side).sort((a, b) => a.x - b.x);
      for (let i = 1; i < list.length; i++) {
        const a = list[i - 1]!;
        const b = list[i]!;
        expect(b.x - b.w / 2 - (a.x + a.w / 2)).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('laissent libres les 40 premiers et derniers mètres (carrefours)', () => {
    for (const b of rows) {
      expect(b.x - b.w / 2).toBeGreaterThanOrEqual(1000 + 40);
      expect(b.x + b.w / 2).toBeLessThanOrEqual(2100 - 40);
    }
  });

  it('sont toujours les mêmes', () => {
    expect(liaisonBuildings(straight)).toEqual(rows);
  });

  it('suivent la route quand elle tourne : jamais sur la chaussée d’une ligne en équerre', () => {
    const bent = [...Array.from({ length: 30 }, (_, i) => ({ x: i * 20, z: 0 })), ...Array.from({ length: 30 }, (_, i) => ({ x: 580, z: 20 + i * 20 }))];
    const around = liaisonBuildings(bent);
    expect(around.length).toBeGreaterThan(10);
    for (const b of around) {
      for (const [x, z] of corners(b)) {
        const d = Math.min(...bent.map((p) => Math.hypot(p.x - x, p.z - z)));
        expect(d, `${x}, ${z}`).toBeGreaterThan(HALF + 4);
      }
    }
  });
});

describe('toute la ville', () => {
  it('réunit les immeubles relevés et ceux de la liaison', () => {
    const n = montrealBuildings(straight).length;
    expect(n).toBe(measuredBuildings().length + liaisonBuildings(straight).length);
  });
});

describe('les rues transversales relevées', () => {
  const streets = crossStreets();
  // Les lignes relevées des routes de ville, tournées dans le monde.
  const roads = (['parc', 'polytechnique', 'pagnuelo', 'parcBas'] as const).map((id) => {
    const r = MONTREAL_ROADS[id];
    const zs = undelta(r.z);
    return { plan: undelta(r.x).map((x, i) => regionToWorld(MONTREAL_REGION, x, zs[i]!)) };
  });
  /** Distance d'un point au tracé (les segments) d'une route. */
  const off = (plan: readonly (readonly [number, number])[], p: { x: number; z: number }) => {
    let best = Infinity;
    for (let i = 1; i < plan.length; i++) {
      const [ax, az] = plan[i - 1]!;
      const [ex, ez] = [plan[i]![0] - ax, plan[i]![1] - az];
      const t = Math.min(1, Math.max(0, ((p.x - ax) * ex + (p.z - az) * ez) / (ex * ex + ez * ez || 1)));
      best = Math.min(best, Math.hypot(p.x - ax - ex * t, p.z - az - ez * t));
    }
    return best;
  };

  it('partent du circuit et s’en éloignent', () => {
    expect(streets.length).toBeGreaterThan(40);
    for (const s of streets) {
      expect([6, 7, 8, 10]).toContain(s.width);
      expect(s.pts.length).toBeGreaterThanOrEqual(2);
      const from = roads.filter((e) => off(e.plan, s.pts[0]!) < 1);
      expect(from.length, `${s.pts[0]!.x}, ${s.pts[0]!.z}`).toBeGreaterThan(0);
      expect(Math.max(...from.map((e) => off(e.plan, s.pts[s.pts.length - 1]!)))).toBeGreaterThanOrEqual(19);
    }
  });

  it('gardent les feux et les panneaux d’arrêt du relevé', () => {
    expect(streets.filter((s) => s.signals).length).toBeGreaterThan(10);
    expect(streets.filter((s) => s.stop).length).toBeGreaterThan(5);
  });
});

describe('les commerces relevés', () => {
  const all = shops();

  it('en donne un par commerce des données, avec sa sorte', () => {
    expect(all).toHaveLength(MONTREAL_SHOPS.length);
    expect(new Set(all.map((s) => s.kind))).toEqual(new Set(['depanneur', 'cafe', 'resto']));
  });

  it('les pose au bord du circuit, tournés comme lui', () => {
    for (const s of all) {
      const near = Math.min(...MONTREAL_EDGES.flatMap((e) => e.plan!.map(([x, z]) => Math.hypot(x - s.x, z - s.z))));
      expect(near, `${s.x} ${s.z}`).toBeLessThan(90);
    }
  });
});
