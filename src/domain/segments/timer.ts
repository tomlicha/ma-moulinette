import { segmentLengthM } from './catalog';
import type { PlacedSegment } from './placement';

/** Distance à laquelle un segment s'annonce avant son départ, en m. */
export const ANNOUNCE_M = 250;

/** Un passage enregistré tous les `splitStepM` mètres, de quoi comparer deux efforts au même endroit. */
export const splitStepM = (lengthM: number) => Math.max(10, lengthM / 200);
export const splitCount = (lengthM: number) => Math.ceil(lengthM / splitStepM(lengthM) - 1e-9); // 200,000…03 fait 200

/** Un segment bouclé : son temps, le temps à chaque passage (le dernier est le temps final) et la puissance moyenne. */
export interface SegmentEffort {
  segmentId: string;
  durationMs: number;
  splitsMs: number[];
  avgPowerW: number;
}

export type CancelReason = 'off-route' | 'paused' | 'relocated' | 'stopped' | 'ineligible';

export type SegmentEvent =
  | { type: 'announce'; placed: PlacedSegment }
  | { type: 'start'; placed: PlacedSegment }
  | { type: 'finish'; placed: PlacedSegment; effort: SegmentEffort }
  | { type: 'cancelled'; segmentId: string; reason: CancelReason };

export interface TimerTick {
  distanceM: number;
  /** Le temps de la simulation, en ms. */
  tMs: number;
  powerW: number;
  /** Les segments du trajet autour du cycliste (dont celui en cours), triés par leur départ. */
  ahead: readonly PlacedSegment[];
  /** Faux quand un temps ne compterait pas (groupe, suivi, palier en roue libre). */
  eligible: boolean;
}

interface Running {
  placed: PlacedSegment;
  startMs: number;
  splitsMs: number[];
  /** Puissance × temps depuis le départ, en W·ms. */
  energy: number;
}

/** Le même passage : deux tours d'un vélodrome sont deux segments placés différents. */
const same = (a: PlacedSegment, b: PlacedSegment) => a.segment.id === b.segment.id && Math.abs(a.startM - b.startM) < 1;

/**
 * Le chronomètre d'un segment, pas après pas. On ne part qu'en franchissant la ligne (départ lancé), les instants des lignes
 * et des passages sont interpolés entre deux pas, et tout ce qui sort du segment annule.
 */
export class SegmentTimer {
  private prev: { distanceM: number; tMs: number } | undefined;
  private current: Running | undefined;
  private next: PlacedSegment | undefined;

  get running(): { placed: PlacedSegment; elapsedMs: number } | undefined {
    return this.current && { placed: this.current.placed, elapsedMs: Math.round((this.prev?.tMs ?? this.current.startMs) - this.current.startMs) };
  }

  /** Le segment annoncé, pas encore commencé. */
  get announced(): PlacedSegment | undefined {
    return this.next;
  }

  /** Abandonne le segment en cours ou annoncé et oublie le pas précédent : rien ne se reprend en route. */
  cancel(reason: CancelReason): SegmentEvent[] {
    const dropped = this.current?.placed ?? this.next;
    this.prev = this.current = this.next = undefined;
    return dropped ? [{ type: 'cancelled', segmentId: dropped.segment.id, reason }] : [];
  }

  update(tick: TimerTick): SegmentEvent[] {
    if (!tick.eligible) return this.cancel('ineligible');
    const prev = this.prev;
    this.prev = { distanceM: tick.distanceM, tMs: tick.tMs };
    const events: SegmentEvent[] = [];
    this.follow(tick, events);
    if (prev) {
      if (this.current) this.advance(this.current, prev.tMs, prev, tick, events);
      if (!this.current) this.start(prev, tick, events);
    }
    this.announce(tick, events);
    return events;
  }

  /** Le segment en cours ou annoncé est-il encore sur le trajet ? */
  private follow(tick: TimerTick, events: SegmentEvent[]): void {
    const watched = this.current?.placed ?? this.next;
    if (!watched || tick.ahead.some((p) => same(p, watched))) return;
    events.push({ type: 'cancelled', segmentId: watched.segment.id, reason: 'off-route' });
    this.current = this.next = undefined;
  }

  private start(prev: { distanceM: number; tMs: number }, tick: TimerTick, events: SegmentEvent[]): void {
    const placed = tick.ahead.find((p) => prev.distanceM < p.startM && tick.distanceM >= p.startM && tick.distanceM < p.endM);
    if (!placed) return;
    const startMs = timeAt(placed.startM, prev, tick);
    this.current = { placed, startMs, splitsMs: [], energy: 0 };
    this.next = undefined;
    events.push({ type: 'start', placed });
    this.advance(this.current, startMs, prev, tick, events);
  }

  /** Enregistre les passages franchis depuis l'instant `fromMs` ; à la ligne d'arrivée, rend le temps. */
  private advance(run: Running, fromMs: number, prev: { distanceM: number; tMs: number }, tick: TimerTick, events: SegmentEvent[]): void {
    const { placed, splitsMs } = run;
    const lengthM = segmentLengthM(placed.segment);
    const count = splitCount(lengthM);
    while (splitsMs.length < count) {
      const last = splitsMs.length === count - 1;
      const atM = last ? placed.endM : placed.startM + (splitsMs.length + 1) * splitStepM(lengthM);
      if (tick.distanceM < atM) break;
      splitsMs.push(Math.round(timeAt(atM, prev, tick) - run.startMs));
    }
    const done = splitsMs.length === count;
    const until = done ? run.startMs + splitsMs[count - 1]! : tick.tMs;
    run.energy += tick.powerW * Math.max(0, until - fromMs);
    if (!done) return;
    const durationMs = splitsMs[count - 1]!;
    const effort = { segmentId: placed.segment.id, durationMs, splitsMs, avgPowerW: Math.round(run.energy / durationMs) };
    this.current = undefined;
    events.push({ type: 'finish', placed, effort });
  }

  private announce(tick: TimerTick, events: SegmentEvent[]): void {
    const endM = this.current?.placed.endM;
    const ahead = tick.ahead.find((p) => p.startM > tick.distanceM && p.startM - tick.distanceM <= ANNOUNCE_M && !(endM !== undefined && Math.abs(p.startM - endM) < 1));
    if (this.next && tick.distanceM >= this.next.startM) this.next = undefined;
    if (!ahead || this.current || (this.next && same(this.next, ahead))) return;
    this.next = ahead;
    events.push({ type: 'announce', placed: ahead });
  }
}

/** L'instant où le cycliste passe à `atM`, entre le pas précédent et celui-ci. */
function timeAt(atM: number, prev: { distanceM: number; tMs: number }, tick: { distanceM: number; tMs: number }): number {
  const spanM = tick.distanceM - prev.distanceM;
  return spanM > 0 ? prev.tMs + ((atM - prev.distanceM) / spanM) * (tick.tMs - prev.tMs) : tick.tMs;
}
