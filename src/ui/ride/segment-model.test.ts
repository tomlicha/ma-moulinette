import { describe, expect, it } from 'vitest';
import { segmentById } from '../../domain/segments/catalog';
import type { PlacedSegment } from '../../domain/segments/placement';
import type { SegmentProgress } from '../../app/segment-session';
import { bannerFor, formatEffort, RESULT_MS, SegmentScreen } from './segment-model';

const mur = segmentById('mur')!;
const tour = segmentById('tour-velodrome')!;
const placed = (segment = mur): PlacedSegment => ({ segment, startM: 1000, endM: 2300 });
const progress = (over: Partial<SegmentProgress> = {}): SegmentProgress => ({ placed: placed(), phase: 'approach', toStartM: 148, atM: 0, toEndM: 1448, elapsedMs: 0, ...over });
const running = (over: Partial<SegmentProgress> = {}) => progress({ phase: 'running', toStartM: 0, atM: 900, toEndM: 403, elapsedMs: 252_300, ...over });

describe('formatEffort', () => {
  it('donne les dixièmes, en minutes et en heures au besoin', () => {
    expect(formatEffort(38_400)).toBe('38,4 s');
    expect(formatEffort(252_300)).toBe('4:12,3');
    expect(formatEffort(59_960)).toBe('1:00,0');
    expect(formatEffort(3_723_400)).toBe('1:02:03,4');
  });
});

describe('bannerFor', () => {
  it('annonce le segment, sa longueur, sa pente et la distance au départ à 10 m près', () => {
    expect(bannerFor(progress())).toEqual({ title: 'Le Mur · 1,3 km · 7,3 %', lines: ['Départ dans 150 m'], tone: 'approach' });
  });

  it('dit « C’est parti ! » les deux premières secondes', () => {
    expect(bannerFor(running({ elapsedMs: 1999 }))).toEqual({ title: 'C’est parti !', lines: ['Le Mur'], tone: 'go' });
    expect(bannerFor(running({ elapsedMs: 2000 }))!.tone).toBe('running');
  });

  it('puis le temps et la distance à l’arrivée', () => {
    expect(bannerFor(running())).toEqual({ title: 'Le Mur', lines: ['4:12,3', 'Arrivée dans 400 m'], tone: 'running' });
  });

  it('à l’arrivée, le temps', () => {
    expect(bannerFor(undefined, { segment: mur, durationMs: 252_300 })).toEqual({ title: 'Le Mur', lines: ['4:12,3'], tone: 'result' });
  });

  it('quand le segment suivant est déjà parti (tour de vélodrome), le résultat tient en une ligne sous son chrono', () => {
    const lap = running({ placed: placed(tour), elapsedMs: 3000, toEndM: 470 });
    expect(bannerFor(lap, { segment: tour, durationMs: 38_400 })!.lines).toEqual(['3,0 s', 'Arrivée dans 470 m', 'Tour du vélodrome : 38,4 s']);
    expect(bannerFor({ ...lap, elapsedMs: 0 }, { segment: tour, durationMs: 38_400 })).toEqual({ title: 'C’est parti !', lines: ['Tour du vélodrome : 38,4 s'], tone: 'go' });
  });

  it('rien à montrer sans segment ni résultat', () => {
    expect(bannerFor(undefined)).toBeUndefined();
  });
});

describe('SegmentScreen', () => {
  const finish = { type: 'finish' as const, placed: placed(), effort: { segmentId: 'mur', durationMs: 252_300, splitsMs: [252_300], avgPowerW: 200 } };

  it('garde le résultat 6 s après l’arrivée, puis l’efface', () => {
    const screen = new SegmentScreen();
    screen.events([finish], 10_000);
    expect(screen.banner(10_000 + RESULT_MS - 1)!.tone).toBe('result');
    expect(screen.banner(10_000 + RESULT_MS)).toBeUndefined();
  });

  it('suit l’approche, et oublie tout quand la sortie s’interrompt', () => {
    const screen = new SegmentScreen();
    screen.events([finish], 0);
    screen.progress = progress();
    expect(screen.banner(RESULT_MS)!.tone).toBe('approach');
    screen.clear();
    expect(screen.banner(0)).toBeUndefined();
  });
});
