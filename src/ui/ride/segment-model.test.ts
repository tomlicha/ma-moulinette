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
    expect(bannerFor(lap, { segment: tour, durationMs: 38_400 })!.lines).toEqual(['3,0 s', 'Arrivée dans 470 m', 'Précédent : 38,4 s']);
    expect(bannerFor({ ...lap, elapsedMs: 0 }, { segment: tour, durationMs: 38_400 })).toEqual({ title: 'C’est parti !', lines: ['Précédent : 38,4 s'], tone: 'go' });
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

describe('avec les records', () => {
  const record = (userId: string, name: string, durationMs: number) => ({ userId, name, durationMs, atMs: 1, splitsMs: Array.from({ length: 130 }, (_, i) => ((i + 1) * durationMs) / 130) });
  const board = { segmentId: 'mur', day: [record('m', 'Marie C', 240_000)], all: [record('p', 'Paul D', 200_000)] };
  const start = { type: 'start' as const, placed: placed() };
  const finish = { type: 'finish' as const, placed: placed(), effort: { segmentId: 'mur', durationMs: 252_300, splitsMs: [252_300], avgPowerW: 200 } };

  it('l’annonce donne les détenteurs et leurs temps', () => {
    const screen = new SegmentScreen();
    screen.board('me', board);
    screen.progress = progress();
    expect(screen.banner(0)!.records!.map((r) => [r.name, r.delta])).toEqual([['Marie C', '4:00,0'], ['Paul D', '3:20,0']]);
  });

  it('en course, les écarts, le rang et les lignes ; les références restent celles du départ', () => {
    const screen = new SegmentScreen();
    screen.board('me', board);
    screen.events([start], 0);
    screen.board('me', { ...board, day: [record('z', 'Zoé', 100_000)] });
    screen.progress = running({ atM: 650, elapsedMs: 130_000 });
    const banner = screen.banner(0)!;
    expect(banner.records!.map((r) => r.name)).toEqual(['Marie C', 'Paul D']);
    expect(banner.rank).toBe('2e sur 2 · 24 h');
    expect(banner.rows!.map((r) => r.name)).toEqual(['Marie C', 'Toi']);
  });

  it('un tour qui enchaîne prend le classement rechargé après l’arrivée, une fois', () => {
    const screen = new SegmentScreen();
    screen.board('me', board);
    screen.events([start], 0);
    screen.events([finish, start], 0);
    screen.board('me', { ...board, day: [record('me', 'Tom', 230_000)] });
    screen.board('me', { ...board, day: [record('z', 'Zoé', 100_000)] });
    screen.progress = running();
    expect(screen.banner(0)!.records!.map((r) => r.name)).toEqual(['Toi', 'Paul D']);
  });

  it('des records arrivés après le départ sont pris quand même', () => {
    const screen = new SegmentScreen();
    screen.events([start], 0);
    screen.board('me', board);
    screen.progress = running();
    expect(screen.banner(0)!.records).toHaveLength(2);
  });

  it('personne encore : « Premier temps à poser »', () => {
    const screen = new SegmentScreen();
    screen.board('me', { segmentId: 'mur', day: [], all: [] });
    screen.progress = progress();
    expect(screen.banner(0)!.lines).toEqual(['Départ dans 150 m', 'Premier temps à poser']);
  });

  it('à l’arrivée, ses rangs dès que le serveur les rend', () => {
    const screen = new SegmentScreen();
    screen.events([start, finish], 0);
    screen.ranked('mur', 2, 5);
    expect(screen.banner(0)!.lines).toEqual(['4:12,3', '2e sur 24 h · 5e au général']);
    screen.ranked('mur', 0, 1);
    expect(screen.banner(0)!.lines).toEqual(['4:12,3', '1er au général']);
    screen.ranked('col', 1, 1);
    expect(screen.banner(0)!.lines).toEqual(['4:12,3', '1er au général']);
  });

  it('record du jour battu : le maillot gagné est annoncé', () => {
    const screen = new SegmentScreen();
    screen.events([start, finish], 0);
    screen.ranked('mur', 1, 3);
    expect(screen.banner(0)!.lines).toEqual(['4:12,3', '1er sur 24 h · 3e au général', 'Le maillot à pois est à toi']);
    expect(bannerFor(undefined, { segment: tour, durationMs: 40_000, ranks: { day: 1, all: 1 } })!.lines.at(-1)).toBe('Le maillot vert est à toi');
  });

  it('un tour complet : son temps et ses rangs, sans maillot', () => {
    const lap = segmentById('tour-gp-montreal')!;
    expect(bannerFor(undefined, { segment: lap, durationMs: 1_300_000, ranks: { day: 1, all: 1 } })).toEqual({ title: 'Tour du GP de Montréal', lines: ['21:40,0', '1er sur 24 h · 1er au général'], tone: 'result' });
  });

  it('un virage de l’Alpe : son temps sans maillot, et sur une ligne sous le chrono de la montée', () => {
    const bend = segmentById('alpe-virage-21')!;
    const result = { segment: bend, durationMs: 62_400, ranks: { day: 1, all: 2 } };
    expect(bannerFor(undefined, result)).toEqual({ title: 'Virage 21 → 20', lines: ['1:02,4', '1er sur 24 h · 2e au général'], tone: 'result' });
    const placed = { segment: segmentById('alpe-dhuez-21')!, startM: 1330, endM: 15_140 };
    const banner = bannerFor({ placed, phase: 'running', toStartM: 0, atM: 1500, toEndM: 12_310, elapsedMs: 300_000 }, result)!;
    expect(banner.lines.at(-1)).toBe('Virage 21 → 20 : 1:02,4 · 1er');
  });
});
