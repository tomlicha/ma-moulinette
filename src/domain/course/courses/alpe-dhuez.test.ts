import { describe, expect, it } from 'vitest';
import { Journey } from '../../sim/journey';
import { Ride } from '../../sim/ride';
import { findHairpins } from '../hairpins';
import { regionToLocal, regionToWorld } from '../network';
import { validateNetwork } from '../network-check';
import { ALPE_DATUM_M, ALPE_REGION } from './alpe-dhuez';
import { ALPE_ORIGIN } from './alpe-dhuez-data';
import { COL_DES_ERABLES } from './col-des-erables';

const road = COL_DES_ERABLES.edges.get('alpe-d211')!;
const cable = COL_DES_ERABLES.edges.get('alpe-telepherique')!;
const link = COL_DES_ERABLES.edges.get('vallee-romanche')!;
/** Altitude réelle (celle des panneaux) à l'abscisse `s`. */
const real = (s: number) => road.altitudeAt(s) + ALPE_DATUM_M;

describe("Alpe d'Huez", () => {
  it('passe le contrôle de cohérence avec le reste du monde, avec ses propres règles de pente et de lacets', () => {
    expect(validateNetwork(COL_DES_ERABLES)).toEqual([]);
  });

  it('a la longueur et les altitudes de la vraie montée, du Bourg-d’Oisans à la station', () => {
    expect(road.lengthM).toBeGreaterThan(15_000);
    expect(road.lengthM).toBeLessThan(15_400);
    expect(ALPE_DATUM_M).toBeCloseTo(717, -1);
    expect(road.altitudeAt(0)).toBe(0);
    expect(real(road.lengthM)).toBeGreaterThan(1830);
    expect(real(road.lengthM)).toBeLessThan(1850);
  });

  it('part du Village par la vallée de la Romanche, à plat, à l’ouest de tout le reste', () => {
    expect([link.from.id, link.to.id]).toEqual(['village', 'alpe-bourg']);
    expect(link.lengthM).toBeLessThan(2500);
    for (let s = 0; s <= link.lengthM; s += 10) expect(link.altitudeAt(s)).toBe(0);
    for (const p of road.sample(50)) expect(p.x).toBeLessThan(ALPE_REGION.reliefFadeX[0]);
  });

  it('est tournée sans miroir, et le relief mesuré se tourne avec elle', () => {
    const [x, z] = regionToWorld(ALPE_REGION, 1200, -800);
    expect(regionToLocal(ALPE_REGION, x, z)).toEqual([1200, -800]);
    // L'est des données devient le nord du monde, le nord devient l'ouest.
    const [ox, oz] = regionToWorld(ALPE_REGION, 0, 0);
    expect(regionToWorld(ALPE_REGION, 1, 0)).toEqual([ox, oz - 1]);
    expect(regionToWorld(ALPE_REGION, 0, -1)).toEqual([ox - 1, oz]);
  });

  it('a ses 21 virages, numérotés sur place, de plus en plus haut', () => {
    expect(road.def.numberedHairpins).toBe(21);
    // Au-dessus, les lacets des rues de la station ne sont pas numérotés.
    const pins = findHairpins(road).slice(0, 21);
    const alts = pins.map((h) => real(h.s));
    for (let i = 1; i < alts.length; i++) expect(alts[i]).toBeGreaterThan(alts[i - 1]!);
    // Le virage 21 vers 800 m, le virage 1 sous la station.
    expect(alts[0]).toBeGreaterThan(760);
    expect(alts[0]).toBeLessThan(850);
    expect(alts[20]).toBeGreaterThan(1650);
    expect(alts[20]).toBeLessThan(1780);
  });

  it('suit la D 211 jusqu’en haut : les virages 5 à 1 sont à leur vraie place', () => {
    // Relevés sur la carte : sans les points de passage, le routeur coupe par la D 211F et passe ailleurs.
    const REAL: [number, number][] = [[45.0837, 6.0576], [45.0836, 6.0626], [45.0881, 6.0559], [45.0887, 6.0605], [45.0915, 6.0554]];
    const kx = 111_320 * Math.cos((ALPE_ORIGIN.lat * Math.PI) / 180);
    const pins = findHairpins(road).slice(16, 21);
    REAL.forEach(([lat, lon], i) => {
      const [x, z] = regionToWorld(ALPE_REGION, (lon - ALPE_ORIGIN.lon) * kx, -(lat - ALPE_ORIGIN.lat) * 110_540);
      const p = road.pointAt(pins[i]!.s);
      expect([5 - i, Math.hypot(p.x - x, p.z - z) < 40]).toEqual([5 - i, true]);
    });
  });

  it('monte à plus de 10 % par endroits, jamais au-delà de 14 %, et ne redescend pas en route', () => {
    let steepest = 0;
    let lowest = Infinity;
    for (let s = 0; s <= road.lengthM; s += 5) {
      const g = road.gradePctAt(s);
      steepest = Math.max(steepest, g);
      lowest = Math.min(lowest, g);
    }
    expect(steepest).toBeGreaterThan(11);
    expect(steepest).toBeLessThanOrEqual(14);
    expect(lowest).toBeGreaterThan(-3);
  });

  it('le deuxième kilomètre de la montée est le plus raide, à environ 10 %', () => {
    const km = (k: number) => (road.altitudeAt((k + 1) * 1000) - road.altitudeAt(k * 1000)) / 10;
    expect(km(2)).toBeGreaterThan(9.5);
    expect(km(2)).toBeLessThan(11);
  });

  it('se fait en aller-retour : montée puis descente, sur la même route', () => {
    const course = COL_DES_ERABLES.course('alpe-dhuez')!;
    expect(COL_DES_ERABLES.courseLegs(course).map((l) => l.forward)).toEqual([true, false]);
    const stats = COL_DES_ERABLES.courseStats(course);
    expect(stats.lengthM).toBeCloseTo(2 * road.lengthM, 3);
    expect(stats.climbM).toBeGreaterThan(1100);
    expect(stats.climbM).toBeLessThan(1180);
  });
});

describe('au sommet et au pied', () => {
  /** Le carrefour au bout de la route en cours, vu à 100 m. */
  const arrive = (journey: Journey) => {
    journey.update(journey.committedEndM - 100);
    return journey.pendingJunction(journey.committedEndM - 100)!;
  };

  it('à la station, la descente par la route est proposée d’office, le téléphérique au choix', () => {
    const journey = new Journey(COL_DES_ERABLES, 'alpe-dhuez');
    const junction = arrive(journey);
    expect(junction.options.map((o) => o.edgeId).sort()).toEqual(['alpe-d211', 'alpe-telepherique']);
    expect(junction.options[junction.selected]).toMatchObject({ edgeId: 'alpe-d211', forward: false });
    expect(junction.options.find((o) => o.edgeId === 'alpe-telepherique')!.cableS).toBe(90);
  });

  it('même sans suivre le parcours, on ne prend jamais le téléphérique sans le demander', () => {
    const journey = new Journey(COL_DES_ERABLES, 'col');
    journey.placeAt({ edgeId: 'alpe-d211', forward: true, s: road.lengthM - 500 }, 0);
    const junction = arrive(journey);
    expect(junction.options[junction.selected]!.edgeId).toBe('alpe-d211');
  });

  it('le téléphérique ramène au Village en 90 s, sans que la descente compte comme montée', () => {
    const journey = new Journey(COL_DES_ERABLES, 'alpe-dhuez');
    const junction = arrive(journey);
    journey.choose(junction.options.findIndex((o) => o.edgeId === 'alpe-telepherique'));
    const top = journey.committedEndM;
    journey.update(top);
    const lift = journey.liftAt(top + 1)!;
    expect(lift).toMatchObject({ cable: true, durationS: 90, toName: 'Village' });
    expect(lift.fromAltitudeM + lift.datumM!).toBeGreaterThan(1830);
    expect(lift.toAltitudeM + lift.datumM!).toBeCloseTo(717, -1);
    // À l'image la cabine descend au Village ; l'altitude pédalée, elle, ne bouge pas.
    expect(journey.pointAt(top + cable.lengthM - 0.5).y).toBeLessThan(5);
    expect(journey.altitudeAt(top + cable.lengthM - 0.5)).toBeCloseTo(journey.altitudeAt(top + 0.5), 3);
    // La cabine va à son pas : 100 m de trajet en 90 s.
    expect(lift.lengthM / lift.durationS).toBeCloseTo(cable.lengthM / 90, 6);
  });

  it('la simulation avance dans la cabine au rythme de celle-ci, qu’on pédale ou non', () => {
    const journey = new Journey(COL_DES_ERABLES, 'col');
    journey.placeAt({ edgeId: 'alpe-telepherique', forward: true, s: 0 }, 0);
    const ride = new Ride(journey);
    let t = 0;
    while (journey.liftAt(ride.snapshot().distanceM) && t < 200) {
      ride.advance(1, 0);
      t++;
    }
    expect(t).toBeGreaterThanOrEqual(89);
    expect(t).toBeLessThanOrEqual(91);
  });

  it('au Bourg, en redescendant : on remonte (parcours de l’Alpe) ou l’on rentre au Village', () => {
    const journey = new Journey(COL_DES_ERABLES, 'alpe-dhuez');
    journey.placeAt({ edgeId: 'alpe-d211', forward: false, s: 500 }, 0);
    const junction = arrive(journey);
    expect(junction.nodeId).toBe('alpe-bourg');
    expect(junction.options.map((o) => o.edgeId).sort()).toEqual(['alpe-d211', 'vallee-romanche']);
    expect(junction.options[junction.selected]).toMatchObject({ edgeId: 'alpe-d211', forward: true });
  });

  it('en venant du Village, on monte sans rien avoir à choisir, et le téléphérique ne se prend pas d’en bas', () => {
    const journey = new Journey(COL_DES_ERABLES, 'col');
    journey.placeAt({ edgeId: 'vallee-romanche', forward: true, s: 0 }, 0);
    expect(journey.pendingJunction(journey.committedEndM - 100)).toBeUndefined();
    expect(journey.edgeNameAt(journey.committedEndM + 10)).toBe(road.name);
  });
});
