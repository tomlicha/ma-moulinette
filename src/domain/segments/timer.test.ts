import { describe, expect, it } from 'vitest';
import { segmentById } from './catalog';
import type { PlacedSegment } from './placement';
import { ANNOUNCE_M, SegmentTimer, splitCount, splitStepM, type SegmentEvent, type TimerTick } from './timer';

const sprint: PlacedSegment = { segment: segmentById('sprint-vallee')!, startM: 100, endM: 400 };

/** Un pas par seconde à 10 m/s, le cycliste à 95 m au pas 0. */
function ride(timer: SegmentTimer, from: number, to: number, patch: Partial<TimerTick> = {}): SegmentEvent[] {
  const events: SegmentEvent[] = [];
  for (let t = from; t <= to; t++) events.push(...timer.update({ distanceM: 95 + 10 * t, tMs: 1000 * t, powerW: 200, ahead: [sprint], eligible: true, ...patch }));
  return events;
}

const types = (events: SegmentEvent[]) => events.map((e) => (e.type === 'cancelled' ? `cancelled:${e.reason}` : e.type));

describe('les passages enregistrés', () => {
  it('un tous les 10 m, moins serrés sur les longs segments', () => {
    expect([splitStepM(300), splitCount(300), splitStepM(13270), splitCount(13270), splitCount(503)]).toEqual([10, 30, 66.35, 200, 51]);
  });
});

describe('le chrono', () => {
  it('chronomètre entre les lignes en interpolant', () => {
    const events = ride(new SegmentTimer(), 0, 31);
    expect(types(events)).toEqual(['announce', 'start', 'finish']);
    const finish = events.at(-1)!;
    if (finish.type !== 'finish') throw new Error('pas d’arrivée');
    expect(finish.effort.segmentId).toBe('sprint-vallee');
    expect(finish.effort.durationMs).toBe(30_000);
    expect(finish.effort.splitsMs).toHaveLength(30);
    expect(finish.effort.splitsMs[0]).toBe(1000);
    expect(finish.effort.splitsMs.at(-1)).toBe(30_000);
    expect(finish.effort.avgPowerW).toBe(200);
  });

  it('moyenne la puissance sur le temps passé entre les lignes seulement', () => {
    const timer = new SegmentTimer();
    let effort;
    for (let t = 0; t <= 31; t++) {
      const events = timer.update({ distanceM: 95 + 10 * t, tMs: 1000 * t, powerW: t <= 15 ? 300 : 100, ahead: [sprint], eligible: true });
      for (const e of events) if (e.type === 'finish') effort = e.effort;
    }
    // 14,5 s à 300 W puis 15,5 s à 100 W.
    expect(effort?.avgPowerW).toBe(197);
  });

  it('dit où l’on en est pendant le segment', () => {
    const timer = new SegmentTimer();
    expect(timer.running).toBeUndefined();
    ride(timer, 0, 10);
    expect(timer.running).toEqual({ placed: sprint, elapsedMs: 9500 });
  });

  it('annonce à 250 m, une seule fois', () => {
    const timer = new SegmentTimer();
    const far: PlacedSegment = { ...sprint, startM: 500, endM: 800 };
    const at = (distanceM: number) => timer.update({ distanceM, tMs: distanceM * 100, powerW: 200, ahead: [far], eligible: true });
    expect(at(500 - ANNOUNCE_M - 1)).toEqual([]);
    expect(at(500 - ANNOUNCE_M)).toEqual([{ type: 'announce', placed: far }]);
    expect(timer.announced).toEqual(far);
    expect(at(500 - ANNOUNCE_M + 1)).toEqual([]);
  });

  it('un départ manqué ne se rattrape pas', () => {
    const timer = new SegmentTimer();
    expect(timer.update({ distanceM: 150, tMs: 0, powerW: 200, ahead: [sprint], eligible: true })).toEqual([]);
    expect(timer.update({ distanceM: 160, tMs: 1000, powerW: 200, ahead: [sprint], eligible: true })).toEqual([]);
    expect(timer.running).toBeUndefined();
  });

  it('changer de route au carrefour avant le départ retire l’annonce', () => {
    const timer = new SegmentTimer();
    const at = (distanceM: number, ahead: PlacedSegment[]) => timer.update({ distanceM, tMs: distanceM * 100, powerW: 200, ahead, eligible: true });
    expect(types(at(20, [sprint]))).toEqual(['announce']);
    expect(types(at(30, []))).toEqual(['cancelled:off-route']);
    expect(timer.announced).toBeUndefined();
    expect(at(110, [])).toEqual([]);
  });

  it('quitter la route en cours annule', () => {
    const timer = new SegmentTimer();
    ride(timer, 0, 10);
    expect(types(ride(timer, 11, 11, { ahead: [] }))).toEqual(['cancelled:off-route']);
    expect(timer.running).toBeUndefined();
  });

  it('inéligible : ni annonce ni chrono', () => {
    expect(ride(new SegmentTimer(), 0, 31, { eligible: false })).toEqual([]);
  });

  it('en cours puis inéligible : annulé, et pas repris en route', () => {
    const timer = new SegmentTimer();
    ride(timer, 0, 10);
    expect(types(ride(timer, 11, 11, { eligible: false }))).toEqual(['cancelled:ineligible']);
    expect(ride(timer, 12, 31)).toEqual([]);
  });

  it('pause ou arrêt annulent', () => {
    const timer = new SegmentTimer();
    ride(timer, 0, 10);
    expect(types(timer.cancel('paused'))).toEqual(['cancelled:paused']);
    expect(timer.cancel('stopped')).toEqual([]);
    expect(ride(timer, 11, 31)).toEqual([]);
  });

  it('arriver au milieu du segment après un recalage : aucun départ', () => {
    const timer = new SegmentTimer();
    ride(timer, 0, 0);
    timer.cancel('relocated');
    expect(ride(timer, 10, 31)).toEqual([]);
  });

  it('tours enchaînés : arrivée puis départ au même pas, sans nouvelle annonce', () => {
    const lap = segmentById('tour-velodrome')!;
    const laps: PlacedSegment[] = [
      { segment: lap, startM: 0, endM: 503 },
      { segment: lap, startM: 503, endM: 1006 },
      { segment: lap, startM: 1006, endM: 1509 },
    ];
    const timer = new SegmentTimer();
    const events: [number, string][] = [];
    for (let t = 0; t <= 110; t++) {
      const distanceM = 10 * t;
      for (const e of timer.update({ distanceM, tMs: 1000 * t, powerW: 200, ahead: laps, eligible: true })) events.push([distanceM, e.type]);
    }
    // Le premier tour part arrêté sur la ligne : il ne compte pas.
    expect(events).toEqual([
      [260, 'announce'],
      [510, 'start'],
      [1010, 'finish'],
      [1010, 'start'],
    ]);
  });
});
