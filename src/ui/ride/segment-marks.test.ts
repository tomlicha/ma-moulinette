import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { segmentById } from '../../domain/segments/catalog';
import { placeSegments } from '../../domain/segments/placement';
import { Journey } from '../../domain/sim/journey';
import { mapNetwork, mapSvg } from './ride-map';
import { buildScene } from './ride-map-scene';
import { profileMarks, segmentMapOverlay } from './segment-marks';

describe('les repères des segments', () => {
  it('la carte reçoit un repère au départ et un à l’arrivée', () => {
    const journey = new Journey(COL_DES_ERABLES);
    const placed = placeSegments(journey.legsAhead(0, 4000))[0]!;
    const net = mapNetwork(journey.network);
    const scene = buildScene(journey, placed.startM - 100, undefined);
    const svg = mapSvg(scene, net, 158, 158, 'c', undefined, segmentMapOverlay(journey, placed));
    expect(svg.match(/data-mark="depart"/g)).toHaveLength(1);
    expect(svg.match(/data-mark="arrivee"/g)).toHaveLength(1);
  });

  it('le profil les place dans la route affichée, et pas au-delà', () => {
    const road = { startM: 1000, lengthM: 2000 };
    const placed = (startM: number, endM: number) => ({ segment: segmentById('mur')!, startM, endM });
    expect(profileMarks(road, placed(1500, 2500))).toEqual([{ name: 'depart', at: 0.25 }, { name: 'arrivee', at: 0.75 }]);
    expect(profileMarks(road, placed(999, 3001))).toEqual([]);
    expect(profileMarks(road, undefined)).toEqual([]);
  });
});
