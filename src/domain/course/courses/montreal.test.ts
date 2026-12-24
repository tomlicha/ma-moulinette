import { describe, expect, it } from 'vitest';
import { Journey } from '../../sim/journey';
import { regionToLocal, regionToWorld } from '../network';
import { validateNetwork } from '../network-check';
import { COL_DES_ERABLES } from './col-des-erables';
import { MONTREAL_COURSE, MONTREAL_DATUM_M, MONTREAL_REGION } from './montreal';

const edge = (id: string) => COL_DES_ERABLES.edges.get(id)!;
const node = (id: string) => COL_DES_ERABLES.nodes.get(id)!;
/** Altitude réelle (celle de la carte et du profil) d'un point de route. */
const realAt = (id: string, s: number) => edge(id).altitudeAt(s) + MONTREAL_DATUM_M;

/** Les routes prises, dans l'ordre, en roulant `toM` mètres avec les choix par défaut (ceux du parcours). */
function drive(journey: Journey, toM: number): string[] {
  const seen: string[] = [];
  for (let d = 0; d <= toM; d += 10) {
    journey.update(d);
    const at = journey.locate(d);
    const step = `${at.forward ? '' : '-'}${at.edgeId}`;
    if (seen[seen.length - 1] !== step) seen.push(step);
  }
  return seen;
}

describe('Grand Prix Cycliste de Montréal', () => {
  const course = COL_DES_ERABLES.course('montreal')!;

  it('passe le contrôle de cohérence avec le reste du monde', () => {
    expect(validateNetwork(COL_DES_ERABLES)).toEqual([]);
  });

  it('a la longueur et le dénivelé du vrai tour : 12,3 km annoncés, environ 270 m de montée', () => {
    const { lengthM, climbM } = COL_DES_ERABLES.courseStats(course);
    // Le tracé public de l'épreuve mesure 12,5 km.
    expect(lengthM).toBeGreaterThan(12_200);
    expect(lengthM).toBeLessThan(12_800);
    expect(climbM).toBeGreaterThan(240);
    expect(climbM).toBeLessThan(300);
  });

  it('monte la côte Camillien-Houde : 1,8 km vers 8 %, jusqu’à 210 m', () => {
    const e = edge('montreal-camillien');
    let top = { s: 0, alt: 0 };
    for (let s = 0; s <= e.lengthM; s += 10) if (realAt(e.id, s) > top.alt) top = { s, alt: realAt(e.id, s) };
    expect(top.alt).toBeGreaterThan(200);
    expect(top.alt).toBeLessThan(220);
    // Du pied de la côte au sommet (le belvédère passé).
    expect(top.s).toBeGreaterThan(1_500);
    expect(top.s).toBeLessThan(2_100);
    const grade = (top.alt - realAt(e.id, 0)) / top.s;
    expect(grade).toBeGreaterThan(0.065);
    expect(grade).toBeLessThan(0.09);
  });

  it('a la rampe de la Polytechnique, au-delà de 10 %, et l’arrivée en montée vers 4 %', () => {
    let steepest = 0;
    const p = edge('montreal-polytechnique');
    for (let s = 0; s <= p.lengthM; s += 5) steepest = Math.max(steepest, p.gradePctAt(s));
    expect(steepest).toBeGreaterThan(9);
    expect(steepest).toBeLessThanOrEqual(14);
    // Du demi-tour à la ligne : 480 m, une vingtaine de mètres de montée.
    const down = edge('montreal-parc-bas');
    const gain = down.altitudeAt(0) - down.altitudeAt(down.lengthM);
    expect(gain / down.lengthM).toBeGreaterThan(0.03);
    expect(gain / down.lengthM).toBeLessThan(0.05);
  });

  it('a les vraies altitudes : la ligne vers 78 m, le demi-tour posé à l’altitude de La Rive', () => {
    expect(node('montreal-arrivee').altitude + MONTREAL_DATUM_M).toBeGreaterThan(70);
    expect(node('montreal-arrivee').altitude + MONTREAL_DATUM_M).toBeLessThan(85);
    expect(node('montreal-demi-tour').altitude).toBeCloseTo(node('rive').altitude, 6);
  });

  it('enchaîne les rues du vrai circuit, demi-tour compris, et repart pour un second tour', () => {
    const journey = new Journey(COL_DES_ERABLES, 'montreal');
    const { lengthM } = COL_DES_ERABLES.courseStats(course);
    const seen = drive(journey, lengthM + 1_000);
    expect(seen.slice(0, course.guide.length)).toEqual(MONTREAL_COURSE.guide);
    expect(seen[course.guide.length]).toBe(MONTREAL_COURSE.guide[0]);
    // De retour sur la ligne, au même endroit qu'au départ.
    const start = journey.pointAt(0);
    const back = journey.pointAt(lengthM);
    expect(Math.hypot(back.x - start.x, back.z - start.z)).toBeLessThan(15);
  });

  it('au pied de la côte, au retour du boulevard du Mont-Royal, le parcours redescend l’avenue du Parc', () => {
    const journey = new Journey(COL_DES_ERABLES, 'montreal');
    journey.placeAt({ edgeId: 'montreal-pagnuelo', forward: true, s: edge('montreal-pagnuelo').lengthM - 600 }, 0);
    journey.update(journey.committedEndM - 100);
    const j = journey.pendingJunction(journey.committedEndM - 100)!;
    expect(j.nodeId).toBe('montreal-camillien');
    expect(j.options[j.selected]).toMatchObject({ edgeId: 'montreal-parc', forward: false });
  });

  it('au demi-tour, le parcours remonte vers la ligne ; tout droit, la route de Montréal ramène à La Rive', () => {
    const journey = new Journey(COL_DES_ERABLES, 'montreal');
    journey.placeAt({ edgeId: 'montreal-parc-bas', forward: true, s: 100 }, 0);
    journey.update(journey.committedEndM - 100);
    const j = journey.pendingJunction(journey.committedEndM - 100)!;
    expect(j.nodeId).toBe('montreal-demi-tour');
    expect(j.options.map((o) => o.edgeId).sort()).toEqual(['montreal-liaison', 'montreal-parc-bas']);
    expect(j.options[j.selected]).toMatchObject({ edgeId: 'montreal-parc-bas', forward: false });
    expect(j.options.find((o) => o.edgeId === 'montreal-liaison')!.turn).toBe('straight');
  });

  it('depuis La Rive, la liaison est plate et arrive au sud du pays inventé, entre l’Alpe et Mont-Tremblant', () => {
    const link = edge('montreal-liaison');
    expect([link.from.id, link.to.id]).toEqual(['rive', 'montreal-demi-tour']);
    for (let s = 0; s <= link.lengthM; s += 10) expect(link.altitudeAt(s)).toBeCloseTo(node('rive').altitude, 6);
    const [, z0] = MONTREAL_REGION.reliefFadeZ!;
    const [, x0, x1] = MONTREAL_REGION.reliefFadeX;
    for (const id of MONTREAL_REGION.edges) {
      for (const p of edge(id).sample(50)) {
        expect(p.z).toBeGreaterThanOrEqual(z0 - 1);
        expect(p.x).toBeGreaterThan(x0);
        expect(p.x).toBeLessThan(x1!);
      }
    }
  });

  it('est tourné d’un quart de tour, sans miroir, et le relief mesuré se tourne avec lui', () => {
    const [x, z] = regionToWorld(MONTREAL_REGION, 1200, -800);
    expect(regionToLocal(MONTREAL_REGION, x, z)).toEqual([1200, -800]);
    // L'ouest des données (le mont Royal) devient le sud du monde, leur nord l'ouest.
    const [ox, oz] = regionToWorld(MONTREAL_REGION, 0, 0);
    expect(regionToWorld(MONTREAL_REGION, -1, 0)).toEqual([ox, oz + 1]);
    expect(regionToWorld(MONTREAL_REGION, 0, -1)).toEqual([ox - 1, oz]);
  });
});
