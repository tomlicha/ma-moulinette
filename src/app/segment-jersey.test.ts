import { describe, expect, it, vi } from 'vitest';
import { segmentById } from '../domain/segments/catalog';
import { SegmentJersey } from './segment-jersey';
import type { SegmentProgress } from './segment-session';

const at = (id: string, phase: SegmentProgress['phase'] = 'running'): SegmentProgress => ({ placed: { segment: segmentById(id)!, startM: 0, endM: 500 }, phase, toStartM: 0, atM: 0, toEndM: 500, elapsedMs: 0 });
const board = (segmentId: string, userId: string) => ({ segmentId, day: [{ userId, name: userId, durationMs: 1, atMs: 1, splitsMs: [] }], all: [] });

describe('SegmentJersey : le maillot le temps du segment', () => {
  it('s’enfile au départ d’une montée qu’on détient, et se quitte à la sortie', () => {
    const changed = vi.fn();
    const jersey = new SegmentJersey(changed);
    jersey.board('moi', board('mur', 'moi'));
    jersey.progress(at('mur', 'approach'));
    expect(jersey.current).toBeUndefined();
    jersey.progress(at('mur'));
    jersey.progress(at('mur'));
    expect(jersey.current).toBe('polka');
    jersey.progress(undefined);
    expect(jersey.current).toBeUndefined();
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it('pas sur le segment d’un autre, ni sur un tour complet, ni sans compte', () => {
    const jersey = new SegmentJersey(() => {});
    jersey.board('moi', board('mur', 'autre'));
    jersey.board('moi', board('tour-tremblant', 'moi'));
    jersey.board(undefined, board('tour-velodrome', 'moi'));
    for (const id of ['mur', 'tour-tremblant', 'tour-velodrome']) {
      jersey.progress(at(id));
      expect(jersey.current, id).toBeUndefined();
    }
  });
});
