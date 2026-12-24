import { describe, expect, it } from 'vitest';
import { Journey } from '../../sim/journey';
import { regionToLocal, regionToWorld } from '../network';
import { validateNetwork } from '../network-check';
import { COL_DES_ERABLES } from './col-des-erables';
import { TREMBLANT_COURSE, TREMBLANT_DATUM_M, TREMBLANT_REGION } from './tremblant';

const edge = (id: string) => COL_DES_ERABLES.edges.get(id)!;
const node = (id: string) => COL_DES_ERABLES.nodes.get(id)!;
/** Altitude réelle (celle de la carte et du profil) d'un nœud. */
const real = (id: string) => node(id).altitude + TREMBLANT_DATUM_M;

/** Les routes prises, dans l'ordre, en roulant `toM` mètres avec les choix par défaut (ceux du parcours). */
function drive(journey: Journey, toM: number): string[] {
  const seen: string[] = [];
  for (let d = 0; d <= toM; d += 20) {
    journey.update(d);
    const at = journey.locate(d);
    const step = `${at.forward ? '' : '-'}${at.edgeId}`;
    if (seen[seen.length - 1] !== step) seen.push(step);
  }
  return seen;
}

describe('IRONMAN 70.3 Mont-Tremblant', () => {
  const course = COL_DES_ERABLES.course('tremblant')!;

  it('passe le contrôle de cohérence avec le reste du monde, sans règle de pente à part', () => {
    expect(validateNetwork(COL_DES_ERABLES)).toEqual([]);
    for (const e of TREMBLANT_REGION.edges) expect(edge(e).def.maxGradePct).toBeUndefined();
  });

  it('a la longueur du vrai parcours : 90 km, la 117 sur 23 km', () => {
    const { lengthM, climbM } = COL_DES_ERABLES.courseStats(course);
    // 90,1 km en vrai : le retour de Saint-Jovite, par l'autre branche de l'ancienne 117, est un peu plus court.
    expect(lengthM).toBeGreaterThan(90_000);
    expect(lengthM).toBeLessThan(91_500);
    expect(edge('tremblant-117').lengthM).toBeGreaterThan(22_800);
    expect(edge('tremblant-117').lengthM).toBeLessThan(23_500);
    expect(climbM).toBeGreaterThan(800);
    expect(climbM).toBeLessThan(1_100);
  });

  it('a les vraies altitudes : Saint-Jovite vers 200 m, Lac-Supérieur vers 335 m, la station vers 240 m', () => {
    expect(real('tremblant-saint-jovite')).toBeGreaterThan(195);
    expect(real('tremblant-saint-jovite')).toBeLessThan(210);
    expect(real('tremblant-lac-superieur')).toBeGreaterThan(325);
    expect(real('tremblant-lac-superieur')).toBeLessThan(345);
    expect(real('tremblant-station')).toBeGreaterThan(230);
    expect(real('tremblant-station')).toBeLessThan(250);
    // Saint-Jovite, le plus bas, est posé à l'altitude de La Rive, d'où part la liaison.
    expect(node('tremblant-saint-jovite').altitude).toBeCloseTo(node('rive').altitude, 6);
  });

  it('a ses bosses sur le chemin Duplessis, sans dépasser 10 %', () => {
    let steepest = 0;
    const d = edge('tremblant-duplessis');
    for (let s = 0; s <= d.lengthM; s += 5) steepest = Math.max(steepest, Math.abs(d.gradePctAt(s)));
    expect(steepest).toBeGreaterThan(7);
    expect(steepest).toBeLessThanOrEqual(10);
  });

  it('enchaîne les routes du vrai parcours, avec ses trois demi-tours, et repart pour un second tour', () => {
    const journey = new Journey(COL_DES_ERABLES, 'tremblant');
    const { lengthM } = COL_DES_ERABLES.courseStats(course);
    const seen = drive(journey, lengthM + 2_000);
    expect(seen.slice(0, course.guide.length)).toEqual(TREMBLANT_COURSE.guide);
    expect(seen[course.guide.length]).toBe(TREMBLANT_COURSE.guide[0]);
    // De retour à la station, au même endroit qu'au départ.
    const start = journey.pointAt(0);
    const back = journey.pointAt(lengthM);
    expect(Math.hypot(back.x - start.x, back.z - start.z)).toBeLessThan(15);
  });

  it('à l’échangeur, en descendant la montée Ryan, le parcours prend la 117 ; au retour de Labelle, Saint-Jovite', () => {
    const journey = new Journey(COL_DES_ERABLES, 'tremblant');
    journey.placeAt({ edgeId: 'tremblant-ryan', forward: true, s: edge('tremblant-ryan').lengthM - 600 }, 0);
    journey.update(journey.committedEndM - 100);
    const down = journey.pendingJunction(journey.committedEndM - 100)!;
    expect(down.nodeId).toBe('tremblant-echangeur');
    expect(down.options[down.selected]).toMatchObject({ edgeId: 'tremblant-117', forward: true });

    journey.placeAt({ edgeId: 'tremblant-117', forward: false, s: 600 }, 0);
    journey.update(journey.committedEndM - 100);
    const back = journey.pendingJunction(journey.committedEndM - 100)!;
    expect(back.options[back.selected]).toMatchObject({ edgeId: 'tremblant-jovite', forward: true });
  });

  it('à Saint-Jovite, le parcours fait demi-tour ; tout droit, la route des Laurentides ramène à La Rive', () => {
    const journey = new Journey(COL_DES_ERABLES, 'tremblant');
    journey.placeAt({ edgeId: 'tremblant-jovite', forward: true, s: edge('tremblant-jovite').lengthM - 600 }, 0);
    journey.update(journey.committedEndM - 100);
    const j = journey.pendingJunction(journey.committedEndM - 100)!;
    expect(j.nodeId).toBe('tremblant-saint-jovite');
    expect(j.options.map((o) => o.edgeId).sort()).toEqual(['tremblant-jovite', 'tremblant-liaison']);
    expect(j.options[j.selected]).toMatchObject({ edgeId: 'tremblant-jovite', forward: false });
    expect(j.options.find((o) => o.edgeId === 'tremblant-liaison')!.turn).toBe('straight');
  });

  it('depuis La Rive, la liaison est plate et arrive à Saint-Jovite, à l’est de tout le pays inventé', () => {
    const link = edge('tremblant-liaison');
    expect([link.from.id, link.to.id]).toEqual(['rive', 'tremblant-saint-jovite']);
    for (let s = 0; s <= link.lengthM; s += 10) expect(link.altitudeAt(s)).toBeCloseTo(node('rive').altitude, 6);
    for (const id of TREMBLANT_REGION.edges) for (const p of edge(id).sample(100)) expect(p.x).toBeGreaterThan(TREMBLANT_REGION.reliefFadeX[0]);
  });

  it('est tourné de trois quarts de tour, sans miroir, et le relief mesuré se tourne avec lui', () => {
    const [x, z] = regionToWorld(TREMBLANT_REGION, 1200, -800);
    expect(regionToLocal(TREMBLANT_REGION, x, z)).toEqual([1200, -800]);
    // L'est des données devient le sud du monde, leur nord l'est.
    const [ox, oz] = regionToWorld(TREMBLANT_REGION, 0, 0);
    expect(regionToWorld(TREMBLANT_REGION, 1, 0)).toEqual([ox, oz + 1]);
    expect(regionToWorld(TREMBLANT_REGION, 0, -1)).toEqual([ox + 1, oz]);
  });
});
