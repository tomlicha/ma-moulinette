import { describe, expect, it } from 'vitest';
import { WORLDS } from '../domain/course/courses/worlds';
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
