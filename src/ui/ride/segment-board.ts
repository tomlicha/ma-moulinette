/**
 * Ce que le classement d'un segment montre (sans DOM) : les détenteurs des records et l'écart avec eux, et sa place en
 * direct parmi les autres au même endroit. Spec : docs/superpowers/specs/2026-12-26-segments-classements-design.md.
 */
import { tr } from '../../shared/i18n/tr';
import type { SegmentBoard, SegmentRecord } from '../../domain/segments/boards';
import { segmentLengthM, type Segment } from '../../domain/segments/catalog';
import { formatEffort } from '../../domain/segments/format';
import { formatDelta, timeAtMs } from '../../domain/segments/gap';
import { splitStepM } from '../../domain/segments/timer';

/** Maillot : le record des 24 h (à pois pour une montée, vert pour un sprint) ; coupe : le record général. */
export type RecordIcon = 'jersey-polka' | 'jersey-green' | 'cup';
/** `ahead` : on est devant ; `behind` : derrière. */
export type Tone = 'ahead' | 'behind' | 'even';

export interface GapEntry {
  icons: RecordIcon[];
  name: string;
  /** L'écart, ou le temps du record à l'annonce. */
  delta: string;
  tone: Tone;
}

export interface BoardRow {
  rank: number;
  name: string;
  delta: string;
  tone: Tone;
  me: boolean;
}

export interface LiveBoard {
  rank: number;
  of: number;
  /** Le classement des 24 h ; sinon le général. */
  day: boolean;
  rows: BoardRow[];
}

const nameOf = (r: SegmentRecord, me: string) => (r.userId === me ? tr('Toi') : r.name);
/** La couleur suit le dixième affiché. */
const toneOf = (ms: number): Tone => (Math.round(ms / 100) < 0 ? 'ahead' : Math.round(ms / 100) > 0 ? 'behind' : 'even');

/** Les détenteurs des records : un même effort tient les deux en une seule entrée. */
function holders(segment: Segment, board: SegmentBoard): { record: SegmentRecord; icons: RecordIcon[] }[] {
  const [day] = board.day;
  const [all] = board.all;
  const jersey: RecordIcon = segment.kind === 'climb' ? 'jersey-polka' : 'jersey-green';
  if (day && all && day.userId === all.userId && day.durationMs === all.durationMs && day.atMs === all.atMs) return [{ record: day, icons: [jersey, 'cup'] }];
  return [...(day ? [{ record: day, icons: [jersey] }] : []), ...(all ? [{ record: all, icons: ['cup' as const] }] : [])];
}

/** À l'annonce : qui tient les records, et en combien. */
export function recordEntries(segment: Segment, board: SegmentBoard, me: string): GapEntry[] | 'first' {
  const list = holders(segment, board);
  return list.length ? list.map(({ record, icons }) => ({ icons, name: nameOf(record, me), delta: formatEffort(record.durationMs), tone: 'even' })) : 'first';
}

/** En course : l'avance (−) ou le retard (+) sur chaque détenteur au même endroit. */
export function gapEntries(segment: Segment, board: SegmentBoard, me: string, atM: number, elapsedMs: number): GapEntry[] | 'first' {
  const list = holders(segment, board);
  if (!list.length) return 'first';
  const lengthM = segmentLengthM(segment);
  return list.flatMap(({ record, icons }) => {
    if (!record.splitsMs) return [];
    const gap = elapsedMs - timeAtMs({ splitsMs: record.splitsMs }, lengthM, atM);
    return [{ icons, name: nameOf(record, me), delta: formatDelta(gap), tone: toneOf(gap) }];
  });
}

/**
 * Sa place en direct : les coureurs des 24 h (du général si personne) passés plus tôt à cet endroit sont devant. Sa ligne
 * et ses voisins, `size` lignes. Avant le premier passage enregistré, l'ordre des temps finaux et sa ligne en dernier.
 * Ses propres temps passés n'occupent pas de place. Rien sans autre coureur.
 */
export function liveRows(segment: Segment, board: SegmentBoard, me: string, atM: number, elapsedMs: number, size: 3 | 5): LiveBoard | undefined {
  const day = board.day.some((r) => r.userId !== me);
  const lengthM = segmentLengthM(segment);
  const known = atM >= splitStepM(lengthM);
  const others = (day ? board.day : board.all)
    .filter((r) => r.userId !== me && r.splitsMs)
    .map((r) => ({ name: r.name, ms: known ? timeAtMs({ splitsMs: r.splitsMs! }, lengthM, atM) : r.durationMs }))
    .sort((a, b) => a.ms - b.ms);
  if (!others.length) return undefined;
  const at = known ? others.filter((o) => o.ms < elapsedMs).length : others.length;
  const rows: BoardRow[] = others.map((o) => ({
    rank: 0,
    name: o.name,
    delta: known ? formatDelta(elapsedMs - o.ms) : '',
    tone: known ? toneOf(elapsedMs - o.ms) : 'even',
    me: false,
  }));
  rows.splice(at, 0, { rank: 0, name: tr('Toi'), delta: '', tone: 'even', me: true });
  rows.forEach((row, i) => (row.rank = i + 1));
  const from = Math.max(0, Math.min(at - Math.floor(size / 2), rows.length - size));
  return { rank: at + 1, of: rows.length, day, rows: rows.slice(from, from + size) };
}
