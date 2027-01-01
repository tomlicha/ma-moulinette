/** Ce que montre le Hall of fame (docs/design/segments.md) : porteurs des maillots, segments par parcours, top d'un segment. */
import { locale, tr } from '../../shared/i18n/tr';
import { segmentById, SEGMENTS, type SegmentArea, type SegmentKind } from '../../domain/segments/catalog';
import { formatEffort, segmentFigures } from '../../domain/segments/format';
import { jerseyHolders, type JerseyKind } from '../../domain/segments/jerseys';
import type { SegmentsResponse } from '../../infra/net/segments';

export const HALL_ROWS = 10;

export interface HallSegment {
  id: string;
  name: string;
  kind: SegmentKind;
  summary: string;
  /** Le record du jour avec son nom, ou pourquoi il n'y en a pas. */
  dayRecord: string;
}

export interface HallRow {
  rank: number;
  name: string;
  time: string;
  date: string;
  me: boolean;
}

export interface HallModel {
  wearers: { kind: JerseyKind; names: string[] }[];
  areas: { name: string; segments: HallSegment[] }[];
  /** Le segment ouvert : celui demandé, sinon le premier couru. */
  detail: { id: string; title: string; kind: SegmentKind; summary: string; rows: HallRow[] } | undefined;
}

const AREAS: readonly [SegmentArea, string][] = [
  ['erables', tr('Les Érables')],
  ['montreal', 'Montréal'],
  ['alpe', 'Alpe d’Huez'],
  ['virages-alpe', tr('Virages de l’Alpe')],
  ['tremblant', 'Mont-Tremblant'],
  ['arc-en-ciel', tr('Arc-en-ciel')],
];

/** « 29 déc. », avec l'année quand ce n'est pas celle en cours. */
function formatDay(atMs: number, nowMs: number): string {
  const date = new Date(atMs);
  const year = date.getFullYear() === new Date(nowMs).getFullYear() ? {} : ({ year: 'numeric' } as const);
  return new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', ...year }).format(date);
}

export function hallModel({ me, boards }: SegmentsResponse, selectedId?: string, nowMs = Date.now()): HallModel {
  const byId = new Map(boards.map((b) => [b.segmentId, b]));
  const who = (r: { userId: string; name: string }) => (r.userId === me ? tr('Toi') : r.name);

  const bests = boards.flatMap((b) => b.day.slice(0, 1).map((r) => ({ ...r, segmentId: b.segmentId })));
  const names = new Map(bests.map((r) => [r.userId, who(r)]));
  const holders = [...jerseyHolders(bests)];
  const wearers = (['polka', 'green'] as const).map((kind) => ({
    kind,
    names: holders.filter(([, worn]) => worn === kind).map(([userId]) => names.get(userId)!).sort((a, b) => a.localeCompare(b, 'fr')),
  }));

  const line = (id: string): string => {
    const board = byId.get(id);
    const first = board?.day[0];
    if (first) return tr('Du jour : {name} · {time}', { name: who(first), time: formatEffort(first.durationMs) });
    return board?.all.length ? tr('Pas de temps depuis 24 h') : tr('Premier temps à poser');
  };
  const areas = AREAS.map(([area, name]) => ({
    name,
    segments: SEGMENTS.filter((s) => s.area === area).map((s) => ({ id: s.id, name: s.name, kind: s.kind, summary: segmentFigures(s), dayRecord: line(s.id) })),
  }));

  const listed = areas.flatMap((a) => a.segments);
  const open = segmentById(selectedId ?? (listed.find((s) => byId.get(s.id)?.all.length) ?? listed[0]!).id);
  const detail = open && {
    id: open.id,
    title: open.name,
    kind: open.kind,
    summary: segmentFigures(open),
    rows: (byId.get(open.id)?.all ?? []).slice(0, HALL_ROWS).map((r, i) => ({ rank: i + 1, name: r.name, time: formatEffort(r.durationMs), date: formatDay(r.atMs, nowMs), me: r.userId === me })),
  };
  return { wearers, areas, detail };
}
