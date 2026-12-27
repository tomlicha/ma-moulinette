/**
 * Ce que le bandeau d'un segment dit (sans DOM) : l'annonce avant le départ, « C'est parti ! », le chrono, puis le temps.
 * Spec : docs/superpowers/specs/2026-12-26-segments-classements-design.md, « Pendant la sortie ».
 */
import type { SegmentProgress } from '../../app/segment-session';
import type { Segment } from '../../domain/segments/catalog';
import { formatLength, segmentFigures } from '../../domain/segments/format';
import type { SegmentEvent } from '../../domain/segments/timer';

/** « C'est parti ! » après la ligne, puis le résultat après l'arrivée, en ms. */
export const GO_MS = 2000;
export const RESULT_MS = 6000;

export interface SegmentBanner {
  title: string;
  lines: string[];
  tone: 'approach' | 'go' | 'running' | 'result';
}

export interface SegmentResult {
  segment: Segment;
  durationMs: number;
}

/** 38,4 s ; 4:12,3 ; 1:02:03,4. */
export function formatEffort(ms: number): string {
  const tenths = Math.round(ms / 100);
  const s = Math.floor(tenths / 10) % 60;
  const m = Math.floor(tenths / 600) % 60;
  const h = Math.floor(tenths / 36_000);
  const two = (n: number) => String(n).padStart(2, '0');
  const t = tenths % 10;
  if (h) return `${h}:${two(m)}:${two(s)},${t}`;
  return m ? `${m}:${two(s)},${t}` : `${s},${t} s`;
}

const rounded = (m: number) => Math.round(m / 10) * 10;

export function bannerFor(progress: SegmentProgress | undefined, result?: SegmentResult): SegmentBanner | undefined {
  if (progress?.phase === 'running') {
    const { segment } = progress.placed;
    // Un tour enchaîne sur le suivant : le temps du tour fini passe sur une ligne sous le nouveau chrono.
    const last = result ? [`${result.segment.name} : ${formatEffort(result.durationMs)}`] : [];
    if (progress.elapsedMs < GO_MS) return { title: 'C’est parti !', lines: result ? last : [segment.name], tone: 'go' };
    return { title: segment.name, lines: [formatEffort(progress.elapsedMs), `Arrivée dans ${formatLength(rounded(progress.toEndM))}`, ...last], tone: 'running' };
  }
  if (result) return { title: result.segment.name, lines: [formatEffort(result.durationMs)], tone: 'result' };
  if (!progress) return undefined;
  const { segment } = progress.placed;
  return { title: `${segment.name} · ${segmentFigures(segment)}`, lines: [`Départ dans ${rounded(progress.toStartM)} m`], tone: 'approach' };
}

/** La mémoire du bandeau : où l'on en est, et le dernier temps tant qu'il s'affiche. */
export class SegmentScreen {
  progress: SegmentProgress | undefined;
  private result: (SegmentResult & { untilMs: number }) | undefined;

  events(events: readonly SegmentEvent[], nowMs: number): void {
    for (const e of events) {
      if (e.type === 'finish') this.result = { segment: e.placed.segment, durationMs: e.effort.durationMs, untilMs: nowMs + RESULT_MS };
    }
  }

  banner(nowMs: number): SegmentBanner | undefined {
    if (this.result && nowMs >= this.result.untilMs) this.result = undefined;
    return bannerFor(this.progress, this.result);
  }

  clear(): void {
    this.progress = this.result = undefined;
  }
}
