import { describe, expect, it } from 'vitest';
import { WORLDS } from '../domain/course/courses/worlds';
import { segmentById, segmentLengthM } from '../domain/segments/catalog';
import type { SegmentEvent } from '../domain/segments/timer';
import { Journey } from '../domain/sim/journey';
import type { RideSnapshot } from '../domain/sim/ride';
import { SegmentSession, type SegmentProgress } from './segment-session';

function setup(courseId = 'col', eligible = () => true) {
  const journey = new Journey(WORLDS, courseId);
  const session = new SegmentSession({ journey, eligible });
  const events: SegmentEvent[] = [];
  const progress: (SegmentProgress | undefined)[] = [];
  session.on('events', (list) => events.push(...list));
  session.on('progress', (p) => progress.push(p));
  /** 10 m/s : un pas de `stepM` mètres, la simulation validant les routes au passage. */
  const ride = (fromM: number, toM: number, stepM = 5) => {
    for (let d = fromM; d <= toM; d += stepM) {
      journey.update(d);
      session.tick({ snapshot: { distanceM: d, elapsedS: d / 10 } as RideSnapshot, powerW: 220 });
    }
  };
  const seen = () => events.map((e) => (e.type === 'cancelled' ? `cancelled:${e.reason}` : `${e.type}:${e.type === 'finish' ? e.effort.segmentId : e.placed.segment.id}`));
  return { session, journey, ride, events, progress, seen };
}

describe('SegmentSession', () => {
  it('annonce, chronomètre et rend le sprint de la Vallée', () => {
    const { ride, seen, events } = setup();
    ride(1300, 2000);
    expect(seen()).toEqual(['announce:sprint-vallee', 'start:sprint-vallee', 'finish:sprint-vallee']);
    const finish = events.at(-1)!;
    expect(finish.type === 'finish' && finish.effort.durationMs).toBe(30_000);
  });

  it('dit la distance jusqu’au départ, puis jusqu’à l’arrivée, puis plus rien', () => {
    const { session, ride, progress } = setup();
    ride(1300, 1470);
    expect(progress.at(-1)).toMatchObject({ phase: 'approach', toStartM: 150, atM: 0, elapsedMs: 0 });
    expect(session.timing).toBe(false);
    ride(1475, 1720);
    expect(progress.at(-1)).toMatchObject({ phase: 'running', toStartM: 0, atM: 100, toEndM: 200, elapsedMs: 10_000 });
    expect(session.timing).toBe(true);
    ride(1725, 2100);
    expect(progress.at(-1)).toBeUndefined();
    expect(progress.filter((p) => p === undefined)).toHaveLength(1);
  });

  it('boucle un tour de vélodrome, à cheval sur les deux routes de la piste', () => {
    const { ride, seen } = setup('velodrome');
    ride(0, 1100);
    expect(seen()).toEqual(['announce:tour-velodrome', 'start:tour-velodrome', 'finish:tour-velodrome', 'start:tour-velodrome']);
  });

  it('inéligible : rien', () => {
    const { ride, events, progress } = setup('col', () => false);
    ride(1300, 2000);
    expect(events).toEqual([]);
    expect(progress).toEqual([]);
  });

  it('une pause abandonne le segment et le dit une fois', () => {
    const { session, ride, seen, progress } = setup();
    ride(1300, 1700);
    session.cancel('paused');
    expect(seen().at(-1)).toBe('cancelled:paused');
    expect(progress.at(-1)).toBeUndefined();
    expect(session.timing).toBe(false);
    ride(1705, 2000);
    expect(seen().at(-1)).toBe('cancelled:paused');
  });
});

describe('le tour complet, chronométré en fond', () => {
  const lengthM = segmentLengthM(segmentById('tour-gp-montreal')!);
  const laps = (events: readonly SegmentEvent[]) => events.flatMap((e) => (e.type === 'finish' && e.effort.segmentId === 'tour-gp-montreal' ? [e] : []));

  it('rend le temps à la ligne, puis repart pour le suivant, sans annonce ni départ', () => {
    const { ride, events, seen } = setup('montreal');
    ride(0, lengthM * 2 + 100, 10);
    expect(laps(events).map((e) => Math.round(e.effort.durationMs / 1000))).toEqual([Math.round(lengthM / 10), Math.round(lengthM / 10)]);
    expect(seen().filter((s) => s.includes('tour-gp-montreal'))).toEqual(['finish:tour-gp-montreal', 'finish:tour-gp-montreal']);
    // Les montées du circuit se chronomètrent toujours.
    expect(seen().filter((s) => s === 'finish:camillien')).toHaveLength(2);
  });

  it('ne change rien à l’écran en course : ni bandeau, ni chrono, ni aspiration coupée', () => {
    const { session, ride, progress } = setup('montreal');
    ride(0, 100, 10);
    expect(progress).toEqual([]);
    expect(session.timing).toBe(false);
  });

  it('le tour de Tremblant aussi, demi-tours compris', () => {
    const { ride, events } = setup('tremblant');
    ride(0, segmentLengthM(segmentById('tour-tremblant')!) + 100, 40);
    expect(events.filter((e) => e.type === 'finish' && e.effort.segmentId === 'tour-tremblant')).toHaveLength(1);
  });

  it('une pause le perd ; il repart au passage suivant sur la ligne', () => {
    const { session, ride, events } = setup('montreal');
    ride(0, 3000, 10);
    session.cancel('paused');
    ride(3010, lengthM + 100, 10);
    expect(laps(events)).toHaveLength(0);
    ride(lengthM + 110, lengthM * 2 + 100, 10);
    expect(laps(events)).toHaveLength(1);
  });
});

describe('les virages de l’Alpe, chronométrés en fond', () => {
  const finished = (events: readonly SegmentEvent[]) => events.flatMap((e) => (e.type === 'finish' && e.effort.segmentId.startsWith('alpe-virage-') ? [e.effort.segmentId] : []));

  it('rend un temps à chaque virage, sans annonce ni bandeau : la montée garde l’écran', () => {
    const { ride, events, seen, progress } = setup('alpe-dhuez');
    ride(0, 3700, 5);
    expect(finished(events)).toEqual(['alpe-virage-21', 'alpe-virage-20', 'alpe-virage-19', 'alpe-virage-18']);
    expect(seen().filter((s) => s.includes('virage') && !s.startsWith('finish:'))).toEqual([]);
    expect([...new Set(progress.map((p) => p?.placed.segment.id))]).toEqual(['alpe-dhuez-21']);
  });

  it('une pause ne perd que le virage en cours ; la montée entière se chronomètre toujours à part', () => {
    const { session, ride, events } = setup('alpe-dhuez');
    ride(0, 2900, 5);
    session.cancel('paused');
    ride(2905, 3700, 5);
    expect(finished(events)).toEqual(['alpe-virage-21', 'alpe-virage-19', 'alpe-virage-18']);
  });

  it('à l’arrivée, la montée vient après le dernier virage : c’est son temps qui reste à l’écran', () => {
    const { ride, seen } = setup('alpe-dhuez');
    ride(0, 15_160, 10);
    expect(seen().filter((s) => s.startsWith('finish:')).slice(-2)).toEqual(['finish:alpe-virage-1', 'finish:alpe-dhuez-21']);
  });
});

describe('les secteurs et les descentes de Tremblant, chronométrés en fond', () => {
  const tour = () => segmentLengthM(segmentById('tour-tremblant')!) + 100;

  it('un tour les rend tous, chacun à son sens de passage, sans les annoncer', () => {
    const { ride, seen } = setup('tremblant');
    ride(0, tour(), 20);
    const finished = seen().filter((s) => /^finish:(secteur-|descente-|duplessis-demi-tour|duplessis-aller-retour)/.test(s)).map((s) => s.slice(7));
    expect(finished).toEqual([
      'descente-ryan', 'secteur-ryan-117', 'descente-117', 'secteur-117-labelle', 'secteur-117-tremblant', 'secteur-ryan-village', 'duplessis-demi-tour', 'descente-duplessis', 'duplessis-aller-retour',
    ]);
    expect(seen().filter((s) => (s.includes('secteur-') || s.includes('descente-')) && !s.startsWith('finish:'))).toEqual([]);
  });

  it('la descente de la 117 se chronomètre au milieu de son secteur, sans l’interrompre', () => {
    const { ride, seen } = setup('tremblant');
    ride(0, 35_000, 20);
    const order = seen().filter((s) => /finish:(descente-117|secteur-117-labelle)/.test(s));
    expect(order).toEqual(['finish:descente-117', 'finish:secteur-117-labelle']);
  });

  it('la montée jusqu’au demi-tour se chronomètre en plus de la côte, qui garde l’écran', () => {
    const { ride, seen, progress } = setup('tremblant');
    ride(72_300, 81_300, 20);
    expect(seen().filter((s) => s.startsWith('finish:duplessis'))).toEqual(['finish:duplessis-montee', 'finish:duplessis-demi-tour']);
    expect(progress.some((p) => p?.placed.segment.id === 'duplessis-demi-tour')).toBe(false);
  });

  it('l’aller-retour du Duplessis tombe au retour, sur la ligne d’où il est parti, sans s’afficher en route', () => {
    const { ride, seen, progress } = setup('tremblant');
    ride(72_300, 90_100, 20);
    expect(seen().filter((s) => s.startsWith('finish:duplessis'))).toEqual(
      ['finish:duplessis-montee', 'finish:duplessis-demi-tour', 'finish:duplessis-raidillon', 'finish:duplessis-aller-retour'],
    );
    expect(progress.some((p) => p?.placed.segment.id === 'duplessis-aller-retour')).toBe(false);
  });
});
