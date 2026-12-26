import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { shoreDistance } from '../../domain/course/shore';
import { DEFAULT_RELIEF, forwardOf, REAL_RELIEF, ROAD_HALF, ROAD_TRENCH_M, sideOf, WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);
/**
 * Écart entre les routes de Mont-Tremblant (profil LiDAR lissé) et le relief mesuré à 100 m : la 117 passe en déblai et
 * en remblai, et une maille de 100 m arrondit les vallons qu'elle franchit.
 */
const TREMBLANT_MEDIAN_GAP_M = 3;
const TREMBLANT_P98_GAP_M = 12;
/** Le même écart à Montréal, relief lu tous les 50 m. */
const MONTREAL_MEDIAN_GAP_M = 3;
const MONTREAL_P98_GAP_M = 10;

describe('WorldLayout', () => {
  it('les routes du ciel gardent partout leur relief : aucune falaise là où le sol passe au relief réel', () => {
    expect(layout.skyEdges.length).toBeGreaterThan(0);
    for (const e of layout.skyEdges) {
      const pts = e.sample(10).map((p) => ({ s: p.s, y: layout.roadY(e.id, p.altitude, p.x, p.z), flat: p.altitude * DEFAULT_RELIEF }));
      for (const [i, p] of pts.entries()) {
        expect(p.y).toBeCloseTo(p.flat, 9);
        // La pente à l'image reste celle de la route (10 % au plus), exagérée.
        if (i) expect(Math.abs(p.y - pts[i - 1]!.y) / (p.s - pts[i - 1]!.s)).toBeLessThan(0.1 * DEFAULT_RELIEF);
      }
    }
  });

  it('le sol sous la chaussée est à l\'altitude de la route, creusé de quelques centimètres', () => {
    // Les lacets de la vraie montagne, resserrés, ont leur propre marge (test suivant).
    for (const e of layout.edges.filter((e) => !e.def.datumM)) {
      for (const p of e.sample(25)) {
        const h = e.headingAt(p.s);
        const side = sideOf(h);
        for (const lat of [0, -ROAD_HALF, ROAD_HALF]) {
          const x = p.x + side.x * lat;
          const z = p.z + side.z * lat;
          const ground = layout.groundY(x, z);
          const road = layout.y(p.altitude, p.x, p.z);
          // Le sol reste sous la route (on la pose 4 cm au-dessus), jamais de plus que le creux.
          expect(ground).toBeLessThanOrEqual(road + 0.02);
          expect(ground).toBeGreaterThanOrEqual(road - ROAD_TRENCH_M - 0.3);
        }
      }
    }
  });

  it('à l\'Alpe, la chaussée et son accotement restent dégagés jusque dans les lacets serrés', () => {
    // Entre deux branches de lacet, le sol suit la route qu'on foule : il ne mord pas sur la chaussée de la plus basse.
    const e = layout.edges.find((e) => e.id === 'alpe-d211')!;
    for (const p of e.sample(25)) {
      const side = sideOf(e.headingAt(p.s));
      for (const lat of [0, -ROAD_HALF, ROAD_HALF, -ROAD_HALF - 1, ROAD_HALF + 1]) {
        const over = layout.groundY(p.x + side.x * lat, p.z + side.z * lat) - layout.y(p.altitude, p.x, p.z);
        expect(over).toBeLessThanOrEqual(0.03); // la route est posée 4 cm au-dessus du sol
      }
    }
  });

  it('pose la route sur la montagne mesurée, tournée comme elle', () => {
    const e = layout.edges.find((e) => e.id === 'alpe-d211')!;
    const gaps = e.sample(100).map((p) => Math.abs(layout.realAlt(p.x, p.z) - p.altitude)).sort((a, b) => a - b);
    expect(gaps[Math.floor(gaps.length / 2)]).toBeLessThan(3);
    expect(gaps[gaps.length - 1]).toBeLessThan(15);
  });

  it('tient le câble du téléphérique au-dessus de la montagne et du pays', () => {
    const cable = COL_DES_ERABLES.edges.get('alpe-telepherique')!;
    for (let s = 0; s <= cable.lengthM; s += 0.25) {
      const p = cable.pointAt(s);
      const fromStation = Math.hypot(p.x - cable.from.x, p.z - cable.from.z);
      const toVillage = Math.hypot(p.x - cable.to.x, p.z - cable.to.z);
      if (fromStation < 150 || toVillage < 300) continue;
      // Le plancher de la cabine, à l'image, au moins 15 m au-dessus du sol.
      expect(layout.y(cable.altitudeAt(s), p.x, p.z) - layout.groundY(p.x, p.z)).toBeGreaterThan(15);
    }
  });

  it('laisse les Érables à leur relief : l\'Alpe ne les soulève pas', () => {
    expect(layout.realWeight(-500, 0)).toBe(0);
    expect(layout.reliefAt(-500, 0)).toBe(DEFAULT_RELIEF);
    expect(layout.reliefAt(-1600, 0)).toBe(1);
    expect(layout.home.minX).toBeGreaterThan(-2000);
  });

  it('pose les routes de Mont-Tremblant sur leur relief mesuré, à l\'est, sans toucher aux Érables', () => {
    // Le vélodrome et le Col, les plus à l'est des Érables, gardent le relief inventé et son exagération.
    expect(layout.realWeight(3200, 0)).toBe(0);
    expect(layout.reliefAt(3200, 0)).toBe(DEFAULT_RELIEF);
    expect(layout.realWeight(6000, 0)).toBe(1);
    expect(layout.reliefAt(6000, 0)).toBe(REAL_RELIEF.tremblant);
    expect(layout.home.maxX).toBeLessThan(5000);
    expect(layout.regionAt(-3000, 0)?.def.id).toBe('alpe-dhuez');
    expect(layout.regionAt(9000, 0)?.def.id).toBe('tremblant');
    expect(layout.regionAt(1000, 0)).toBeUndefined();
    const gaps = layout.edges
      .filter((e) => e.id.startsWith('tremblant-') && e.id !== 'tremblant-liaison')
      .flatMap((e) => e.sample(100).filter((p) => layout.realWeight(p.x, p.z) >= 1))
      .map((p) => Math.abs(layout.realAlt(p.x, p.z) - p.altitude))
      .sort((a, b) => a - b);
    expect(gaps.length).toBeGreaterThan(400);
    expect(gaps[Math.floor(gaps.length / 2)]).toBeLessThan(TREMBLANT_MEDIAN_GAP_M);
    expect(gaps[Math.floor(gaps.length * 0.98)]).toBeLessThan(TREMBLANT_P98_GAP_M);
  });

  it('à Mont-Tremblant, la chaussée et son accotement restent dégagés', () => {
    let worst = { over: -Infinity, at: '' };
    for (const e of layout.edges.filter((e) => e.id.startsWith('tremblant-'))) {
      for (const p of e.sample(60)) {
        const side = sideOf(e.headingAt(p.s));
        for (const lat of [0, -ROAD_HALF, ROAD_HALF]) {
          const over = layout.groundY(p.x + side.x * lat, p.z + side.z * lat) - layout.y(p.altitude, p.x, p.z);
          if (over > worst.over) worst = { over, at: `${e.id} à ${p.s.toFixed(0)} m, ${lat} m de l'axe` };
        }
      }
    }
    expect(worst.over, worst.at).toBeLessThanOrEqual(0.03);
  });

  it('pose le circuit de Montréal sur son relief mesuré, au sud de La Rive, sans toucher aux Érables', () => {
    const rive = COL_DES_ERABLES.nodes.get('rive')!;
    expect(layout.realWeight(rive.x, rive.z)).toBe(0);
    expect(layout.reliefAt(rive.x, rive.z)).toBe(DEFAULT_RELIEF);
    expect(layout.regionAt(1500, 6000)?.def.id).toBe('montreal');
    expect(layout.reliefAt(1500, 6000)).toBe(REAL_RELIEF.montreal);
    // Mont-Tremblant à l'est et l'Alpe à l'ouest gardent leur relief, même au sud.
    expect(layout.regionAt(6000, 6000)?.def.id).toBe('tremblant');
    expect(layout.regionAt(-3000, 6000)?.def.id).toBe('alpe-dhuez');
    const gaps = layout.edges
      .filter((e) => e.id.startsWith('montreal-') && e.id !== 'montreal-liaison')
      .flatMap((e) => e.sample(50).filter((p) => layout.realWeight(p.x, p.z) >= 1))
      .map((p) => Math.abs(layout.realAlt(p.x, p.z) - p.altitude))
      .sort((a, b) => a - b);
    expect(gaps.length).toBeGreaterThan(200);
    // Le relief est lu tous les 50 m : la chaussée, taillée dans le flanc du mont Royal, s'en écarte de quelques mètres.
    expect(gaps[Math.floor(gaps.length / 2)]).toBeLessThan(MONTREAL_MEDIAN_GAP_M);
    expect(gaps[Math.floor(gaps.length * 0.98)]).toBeLessThan(MONTREAL_P98_GAP_M);
  });

  it('à Montréal, la chaussée et son accotement restent dégagés', () => {
    let worst = { over: -Infinity, at: '' };
    for (const e of layout.edges.filter((e) => e.id.startsWith('montreal-'))) {
      for (const p of e.sample(20)) {
        const side = sideOf(e.headingAt(p.s));
        for (const lat of [0, -ROAD_HALF, ROAD_HALF]) {
          const over = layout.groundY(p.x + side.x * lat, p.z + side.z * lat) - layout.y(p.altitude, p.x, p.z);
          if (over > worst.over) worst = { over, at: `${e.id} à ${p.s.toFixed(0)} m, ${lat} m de l'axe` };
        }
      }
    }
    expect(worst.over, worst.at).toBeLessThanOrEqual(0.03);
  });

  it('ne fait pas de falaise près des routes, ni de paroi verticale ailleurs', () => {
    const b = layout.bounds;
    const worst = { near: 0, far: 0, fade: 0 };
    const at = { near: '', far: '', fade: '' };
    const STEP = 20;
    for (let x = b.minX - 200; x <= b.maxX + 200; x += STEP) {
      let prev = layout.groundAlt(x, b.minZ - 200);
      for (let z = b.minZ - 200 + STEP; z <= b.maxZ + 200; z += STEP) {
        const h = layout.groundAlt(x, z);
        const slope = Math.abs(h - prev) / STEP;
        // Les montagnes mesurées (l'Alpe, Mont-Tremblant, le mont Royal) ont leurs vraies parois ; le fondu avec le pays
        // inventé, lui, est contrôlé.
        const real = Math.max(layout.realWeight(x, z), layout.realWeight(x, z - STEP));
        if (real >= 1) {
          prev = h;
          continue;
        }
        const zone = real > 0 ? 'fade' : layout.roadDistanceAt(x, z) < 250 ? 'near' : 'far';
        if (slope > worst[zone]) {
          worst[zone] = slope;
          at[zone] = `${x.toFixed(0)}, ${z.toFixed(0)}`;
        }
        prev = h;
      }
    }
    // Pentes en altitude réelle, avant exagération. À moins de 250 m d'une route, 50 % au plus : au-delà ce serait un mur
    // au bord de la chaussée. Plus loin, le relief propre peut dresser des sommets, sans jamais approcher la verticale.
    expect(worst.near, `pente maximale près des routes ${(worst.near * 100).toFixed(0)} % en ${at.near}`).toBeLessThan(0.5);
    expect(worst.far, `pente maximale au loin ${(worst.far * 100).toFixed(0)} % en ${at.far}`).toBeLessThan(1);
    // Là où la montagne mesurée se fond dans le pays inventé : raide comme elle, jamais une paroi.
    expect(worst.fade, `pente maximale dans le fondu ${(worst.fade * 100).toFixed(0)} % en ${at.fade}`).toBeLessThan(1.5);
  }, 30_000);

  it('retombe à plat au loin du pays inventé, hors des régions réelles', () => {
    const b = layout.bounds;
    // Au nord : au sud, c'est Montréal.
    expect(layout.realWeight(layout.center.x, b.minZ - 3000)).toBe(0);
    expect(Math.abs(layout.groundAlt(layout.center.x, b.minZ - 3000))).toBeLessThan(0.5);
  });

  it('les collines montent avec les routes : le sommet est plus haut que la vallée', () => {
    const summit = COL_DES_ERABLES.nodes.get('sommet')!;
    const village = COL_DES_ERABLES.nodes.get('village')!;
    const up = layout.farAlt(summit.x + 200, summit.z);
    const down = layout.farAlt(village.x - 200, village.z);
    expect(up).toBeGreaterThan(down + 100);
  });

  it('met les feuillus des Laurentides en couleurs d’automne, pas ceux du pays inventé', () => {
    const station = COL_DES_ERABLES.nodes.get('tremblant-station')!;
    expect(layout.fallAt(station.x, station.z)).toBeCloseTo(0.8);
    const rive = COL_DES_ERABLES.nodes.get('rive')!;
    expect(layout.fallAt(rive.x, rive.z)).toBe(0);
  });

  it('creuse les lacs sous leur surface et tient la berge au-dessus', () => {
    for (const lake of COL_DES_ERABLES.water.filter((w) => !w.kind)) {
      // Le point le plus au large : un lac réel en croissant n'a pas son centre dans l'eau.
      const xs = lake.shore.map((p) => p[0]);
      const zs = lake.shore.map((p) => p[1]);
      let [cx, cz, best] = [0, 0, Infinity];
      for (let x = Math.min(...xs); x <= Math.max(...xs); x += (Math.max(...xs) - Math.min(...xs)) / 24) {
        for (let z = Math.min(...zs); z <= Math.max(...zs); z += (Math.max(...zs) - Math.min(...zs)) / 24) {
          const sd = shoreDistance(lake.shore, x, z);
          if (sd < best) [cx, cz, best] = [x, z, sd];
        }
      }
      expect(layout.waterAt(cx, cz).sd, lake.id).toBeLessThan(-40);
      expect(layout.groundAlt(cx, cz), lake.id).toBeLessThan(lake.level - 1);
      // Tout autour, à 30 m de la rive côté terre, le sol domine l'eau : le lac ne déborde nulle part.
      for (let a = 0; a < 2 * Math.PI; a += 0.05) {
        for (let r = 20; r < 1500; r += 5) {
          const x = cx + r * Math.cos(a);
          const z = cz + r * Math.sin(a);
          const sd = layout.waterAt(x, z).sd;
          if (sd < 30) continue;
          expect(layout.groundAlt(x, z), `${lake.id} en ${x.toFixed(0)}, ${z.toFixed(0)}`).toBeGreaterThan(lake.level + 0.5);
          break;
        }
      }
    }
  });

  it('creuse les biefs du canal, plus bas d\u2019un bief au suivant', () => {
    const reaches = COL_DES_ERABLES.water.filter((w) => w.kind === 'canal');
    expect(reaches.length).toBe(3);
    reaches.forEach((reach, i) => {
      // Au milieu de la largeur : entre un point du bord intérieur et son vis-à-vis du bord extérieur.
      const mid = reach.shore[3]!;
      const far = reach.shore[reach.shore.length - 4]!;
      const mx = (mid[0] + far[0]) / 2;
      const mz = (mid[1] + far[1]) / 2;
      expect(layout.waterAt(mx, mz).sd, reach.id).toBeLessThan(-3);
      expect(layout.groundAlt(mx, mz), reach.id).toBeLessThan(reach.level);
      if (i > 0) expect(reach.level).toBeLessThan(reaches[i - 1]!.level);
    });
  });

  it("nearestRoad rend la route et l'abscisse du point le plus proche", () => {
    const rank = layout.edges.findIndex((e) => e.id === 'col');
    const p = layout.edges[rank]!.pointAt(1000);
    const hit = layout.nearestRoad(p.x + 3, p.z);
    expect(hit.edge).toBe(rank);
    expect(hit.s).toBeGreaterThan(990);
    expect(hit.s).toBeLessThan(1010);
    expect(layout.autumnAt(hit)).toBeGreaterThan(0.9); // au cœur du bosquet d'érables
    const q = layout.edges.find((e) => e.id === 'canal')!.pointAt(1000);
    expect(layout.autumnAt(layout.nearestRoad(q.x, q.z))).toBe(0);
  });

  it('nearestRoad rend la distance et un Infinity hors de portée', () => {
    const e = layout.edges[0]!;
    const p = e.pointAt(500);
    expect(layout.nearestRoad(p.x, p.z).dist).toBeLessThan(2.5);
    expect(layout.nearestRoad(p.x + 5000, p.z + 5000).dist).toBe(Infinity);
  });

  it('exagère le relief du facteur annoncé', () => {
    expect(layout.y(100, 0, 0)).toBeCloseTo(100 * DEFAULT_RELIEF, 9);
    expect(new WorldLayout(COL_DES_ERABLES, 1).y(100, 0, 0)).toBe(100);
  });

  it('forwardOf et sideOf sont orthogonaux ; le côté positif est la gauche', () => {
    const f = forwardOf(0); // cap vers +x
    const s = sideOf(0);
    expect(f.x * s.x + f.z * s.z).toBeCloseTo(0, 9);
    expect(s.z).toBeLessThan(0); // la gauche de qui va vers +x (z vers le sud) est le nord, donc z négatif
  });
});
