import { describe, expect, it } from 'vitest';
import { lastRideLabel } from './last-ride-label';

const meta = (start: Date, timerS: number) => ({ startMs: start.getTime(), endMs: start.getTime() + timerS * 1000, timerS, name: 'n', description: 'd' });

describe('la ligne qui dit quelle sortie est sauvegardée', () => {
  it('jour, heure locale et durée', () => {
    expect(lastRideLabel(meta(new Date(2026, 11, 22, 18, 5), 3720))).toBe('mar. 22 déc., 18:05 · 1 h 02');
  });

  it('en minutes sous une heure', () => {
    expect(lastRideLabel(meta(new Date(2027, 0, 3, 7, 0), 45 * 60))).toBe('dim. 3 janv., 07:00 · 45 min');
  });
});
