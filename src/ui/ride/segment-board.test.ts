import { describe, expect, it } from 'vitest';
import type { SegmentBoard, SegmentRecord } from '../../domain/segments/boards';
import { segmentById } from '../../domain/segments/catalog';
import { gapEntries, liveRows, recordEntries } from './segment-board';

const canal = segmentById('sprint-canal')!; // 300 m, un passage tous les 10 m
const mur = segmentById('mur')!;
/** Un coureur régulier : `ms` au total, les 30 passages à parts égales. */
const rec = (userId: string, name: string, ms: number, atMs = 1): SegmentRecord => ({ userId, name, durationMs: ms, atMs, splitsMs: Array.from({ length: 30 }, (_, i) => ((i + 1) * ms) / 30) });
const board = (day: SegmentRecord[], all: SegmentRecord[] = day.slice(0, 1)): SegmentBoard => ({ segmentId: canal.id, day, all });
const marie = rec('m', 'Marie C', 36_000);
const paul = rec('p', 'Paul D', 24_000);

describe('écarts avec les détenteurs des records', () => {
  it('nomme le record du jour (maillot) et le record général (coupe), avec l’avance ou le retard', () => {
    // À mi-parcours en 14 s : Marie C y passait en 18 s, Paul D en 12 s.
    expect(gapEntries(canal, board([marie], [paul]), 'me', 150, 14_000)).toEqual([
      { icons: ['jersey-green'], name: 'Marie C', delta: '−4,0 s', tone: 'ahead' },
      { icons: ['cup'], name: 'Paul D', delta: '+2,0 s', tone: 'behind' },
    ]);
  });

  it('une montée donne le maillot à pois', () => {
    expect((gapEntries(mur, board([marie]), 'me', 0, 0) as { icons: string[] }[])[0]!.icons).toEqual(['jersey-polka', 'cup']);
  });

  it('même effort : une entrée ; même coureur, deux efforts : deux ; soi-même : « Toi »', () => {
    expect(gapEntries(canal, board([marie]), 'me', 150, 18_000)).toEqual([{ icons: ['jersey-green', 'cup'], name: 'Marie C', delta: '0,0 s', tone: 'even' }]);
    expect(gapEntries(canal, board([marie], [rec('m', 'Marie C', 30_000, 0)]), 'me', 150, 18_000)).toHaveLength(2);
    expect((gapEntries(canal, board([marie]), 'm', 150, 18_000) as { name: string }[])[0]!.name).toBe('Toi');
  });

  it('personne sur 24 h : le record général seul ; personne : « first »', () => {
    expect(gapEntries(canal, board([], [paul]), 'me', 150, 12_000)).toEqual([{ icons: ['cup'], name: 'Paul D', delta: '0,0 s', tone: 'even' }]);
    expect(gapEntries(canal, board([], []), 'me', 0, 0)).toBe('first');
  });

  it('à l’annonce, les temps des détenteurs', () => {
    expect(recordEntries(canal, board([marie], [paul]), 'me')).toEqual([
      { icons: ['jersey-green'], name: 'Marie C', delta: '36,0 s', tone: 'even' },
      { icons: ['cup'], name: 'Paul D', delta: '24,0 s', tone: 'even' },
    ]);
  });
});

describe('la place en direct', () => {
  it('donne les écarts au dixième, avec leur couleur dès un dixième', () => {
    const list = liveRows(canal, board([rec('a', 'Ana', 24_000)]), 'me', 150, 12_300, 3)!.rows;
    expect([list[0]!.delta, list[0]!.tone]).toEqual(['+0,3 s', 'behind']);
  });

  const riders = [rec('a', 'Ana', 24_000), rec('b', 'Bob', 30_000), rec('c', 'Cléo', 36_000), rec('d', 'Dan', 42_000), rec('e', 'Eli', 48_000), rec('me', 'Moi', 20_000)];
  const names = (atM: number, ms: number, size: 3 | 5 = 3) => liveRows(canal, board(riders), 'me', atM, ms, size)!.rows.map((r) => `${r.rank} ${r.name} ${r.delta}`.trim());

  it('se classe parmi ceux qui sont passés au même endroit, avec ses voisins', () => {
    // À mi-parcours : Ana 12 s, Bob 15 s, Cléo 18 s, Dan 21 s, Eli 24 s ; son propre ancien temps ne compte pas.
    expect(names(150, 16_000)).toEqual(['2 Bob +1,0 s', '3 Toi', '4 Cléo −2,0 s']);
    expect(names(150, 16_000, 5)).toEqual(['1 Ana +4,0 s', '2 Bob +1,0 s', '3 Toi', '4 Cléo −2,0 s', '5 Dan −5,0 s']);
    expect(liveRows(canal, board(riders), 'me', 150, 16_000, 3)).toMatchObject({ rank: 3, of: 6, day: true });
  });

  it('le rang change quand on en dépasse un ; en tête et dernier, la fenêtre reste pleine', () => {
    expect(names(150, 11_000)).toEqual(['1 Toi', '2 Ana −1,0 s', '3 Bob −4,0 s']);
    expect(names(150, 30_000)).toEqual(['4 Dan +9,0 s', '5 Eli +6,0 s', '6 Toi']);
  });

  it('avant le premier passage, l’ordre des temps finaux et sa ligne en dernier, sans écart', () => {
    expect(names(5, 800)).toEqual(['4 Dan', '5 Eli', '6 Toi']);
  });

  it('dit le ton de chaque écart', () => {
    expect(liveRows(canal, board(riders), 'me', 150, 16_000, 3)!.rows.map((r) => [r.me, r.tone])).toEqual([[false, 'behind'], [true, 'even'], [false, 'ahead']]);
  });

  it('personne sur 24 h : le classement général ; personne d’autre : rien', () => {
    expect(liveRows(canal, board([], riders), 'me', 150, 16_000, 3)).toMatchObject({ rank: 3, day: false });
    expect(liveRows(canal, board([rec('me', 'Moi', 20_000)]), 'me', 150, 16_000, 3)).toBeUndefined();
  });
});
