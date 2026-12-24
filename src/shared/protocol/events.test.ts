import { describe, expect, it } from 'vitest';
import { OPEN_BEFORE_MS, roomWindow } from './events';

const ev = { startAt: 1_000_000_000, durationS: 3600 };

describe('salle d’un rendez-vous', () => {
  it('ouvre 10 min avant le départ', () => {
    expect(roomWindow(ev, ev.startAt - OPEN_BEFORE_MS - 1)).toBe('early');
    expect(roomWindow(ev, ev.startAt - OPEN_BEFORE_MS)).toBe('open');
  });

  it('reste ouverte tant que la séance dure', () => {
    expect(roomWindow(ev, ev.startAt + 3_600_000)).toBe('open');
    expect(roomWindow(ev, ev.startAt + 3_600_001)).toBe('over');
  });
});
