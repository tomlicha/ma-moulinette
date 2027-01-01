/**
 * Ce que le bandeau d'un segment dit (sans DOM) : l'annonce avant le départ, « C'est parti ! », le chrono, puis le temps.
 * Spec : docs/superpowers/specs/2026-12-26-segments-classements-design.md, « Pendant la sortie ».
 */
import { ordinal, tr } from '../../shared/i18n/tr';
import type { SegmentProgress } from '../../app/segment-session';
import type { SegmentBoard } from '../../domain/segments/boards';
import { isSection, type Segment } from '../../domain/segments/catalog';
import { formatEffort, formatLength, segmentFigures } from '../../domain/segments/format';
import { jerseyFor } from '../../domain/segments/jerseys';
import type { SegmentEvent } from '../../domain/segments/timer';
import { gapEntries, liveRows, recordEntries, type BoardRow, type GapEntry } from './segment-board';

export { formatEffort };

/** « C'est parti ! » après la ligne, puis le résultat après l'arrivée, en ms. */
export const GO_MS = 2000;
export const RESULT_MS = 6000;

export interface SegmentBanner {
  title: string;
  lines: string[];
  tone: 'approach' | 'go' | 'running' | 'result';
  /** Les détenteurs des records, avec leur temps (annonce) ou l'écart avec eux (en course). */
  records?: GapEntry[];
  /** « 3e sur 8 · 24 h ». */
  rank?: string;
  rows?: BoardRow[];
}

/** Le classement du segment montré, et combien de lignes l'écran peut en tenir. */
export interface SegmentRanking {
  me: string;
  board: SegmentBoard;
  size: 3 | 5;
}

export interface SegmentResult {
  segment: Segment;
  durationMs: number;
  /** Les rangs rendus par le serveur ; `day` 0 : pas de rang sur 24 h. */
  ranks?: { day: number; all: number };
}

const rankLine = ({ day, all }: { day: number; all: number }) =>
  `${day ? tr('{rank} sur 24 h · ', { rank: ordinal(day) }) : ''}${tr('{rank} au général', { rank: ordinal(all) })}`;
const FIRST = tr('Premier temps à poser');
const WON = { polka: tr('Le maillot à pois est à toi'), green: tr('Le maillot vert est à toi') } as const;

const rounded = (m: number) => Math.round(m / 10) * 10;

export function bannerFor(progress: SegmentProgress | undefined, result?: SegmentResult, ranking?: SegmentRanking): SegmentBanner | undefined {
  if (progress?.phase === 'running') {
    const { segment } = progress.placed;
    // Un tour enchaîne sur le suivant : le temps du tour fini passe sur une ligne sous le nouveau chrono.
    const name = result && result.segment.id === segment.id ? tr('Précédent') : result?.segment.name;
    const last = result ? [tr('{label} : {value}', { label: name!, value: formatEffort(result.durationMs) }) + (result.ranks?.day ? ` · ${ordinal(result.ranks.day)}` : '')] : [];
    if (progress.elapsedMs < GO_MS) return { title: tr('C’est parti !'), lines: result ? last : [segment.name], tone: 'go' };
    const banner: SegmentBanner = { title: segment.name, lines: [formatEffort(progress.elapsedMs), tr('Arrivée dans {toEndM}', { toEndM: formatLength(rounded(progress.toEndM)) }), ...last], tone: 'running' };
    if (!ranking) return banner;
    const { me, board, size } = ranking;
    const records = gapEntries(segment, board, me, progress.atM, progress.elapsedMs);
    if (records === 'first') return { ...banner, lines: [...banner.lines, FIRST] };
    const live = liveRows(segment, board, me, progress.atM, progress.elapsedMs, size);
    return { ...banner, records, ...(live && { rank: tr('{rank} sur {of} · {board}', { rank: ordinal(live.rank), of: live.of, board: live.day ? '24 h' : tr('général') }), rows: live.rows }) };
  }
  if (result) {
    const { segment, durationMs, ranks } = result;
    const lines = [formatEffort(durationMs), ...(ranks ? [rankLine(ranks)] : []), ...(ranks?.day === 1 && isSection(segment.kind) ? [WON[jerseyFor(segment.kind)]] : [])];
    return { title: segment.name, lines, tone: 'result' };
  }
  if (!progress) return undefined;
  const { segment } = progress.placed;
  const banner: SegmentBanner = { title: `${segment.name} · ${segmentFigures(segment)}`, lines: [tr('Départ dans {toStartM} m', { toStartM: rounded(progress.toStartM) })], tone: 'approach' };
  if (!ranking) return banner;
  const records = recordEntries(segment, ranking.board, ranking.me);
  return records === 'first' ? { ...banner, lines: [...banner.lines, FIRST] } : { ...banner, records };
}

/** La mémoire du bandeau : où l'on en est, les classements reçus, et le dernier temps tant qu'il s'affiche. */
export class SegmentScreen {
  progress: SegmentProgress | undefined;
  /** Lignes du classement : 3 sur téléphone. */
  size: 3 | 5 = 5;
  private result: (SegmentResult & { untilMs: number }) | undefined;
  private me = '';
  private readonly boards = new Map<string, SegmentBoard>();
  /** Les références prises au départ, gardées jusqu'à l'arrivée ; `stale` : le prochain classement reçu les remplace. */
  private running: { segmentId: string; board: SegmentBoard | undefined; stale: boolean } | undefined;

  /** Un classement reçu ; `me` : son identifiant dans ce classement. */
  board(me: string, board: SegmentBoard): void {
    this.me = me;
    this.boards.set(board.segmentId, board);
    const running = this.running;
    if (running?.segmentId !== board.segmentId || (running.board && !running.stale)) return;
    running.board = board;
    running.stale = false;
  }

  events(events: readonly SegmentEvent[], nowMs: number): void {
    let finished: string | undefined;
    for (const e of events) {
      if (e.type === 'finish') {
        finished = e.placed.segment.id;
        this.result = { segment: e.placed.segment, durationMs: e.effort.durationMs, untilMs: nowMs + RESULT_MS };
      }
      // Un tour enchaîne : le classement gardé date d'avant l'arrivée, celui qu'on recharge le remplacera.
      if (e.type === 'start') this.running = { segmentId: e.placed.segment.id, board: this.boards.get(e.placed.segment.id), stale: finished === e.placed.segment.id };
    }
  }

  /** Les rangs du temps qu'on vient de boucler. */
  ranked(segmentId: string, day: number, all: number): void {
    if (this.result?.segment.id === segmentId) this.result.ranks = { day, all };
  }

  banner(nowMs: number): SegmentBanner | undefined {
    if (this.result && nowMs >= this.result.untilMs) this.result = undefined;
    const id = this.progress?.placed.segment.id;
    const board = this.progress?.phase === 'running' && this.running?.segmentId === id ? this.running?.board : id ? this.boards.get(id) : undefined;
    return bannerFor(this.progress, this.result, board && { me: this.me, board, size: this.size });
  }

  clear(): void {
    this.progress = this.result = this.running = undefined;
  }
}
