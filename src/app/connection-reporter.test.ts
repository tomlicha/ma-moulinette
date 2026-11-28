import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConnectionReporter } from './connection-reporter';

describe('ConnectionReporter', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const setup = () => {
    const flush = vi.fn();
    return { flush, reporter: new ConnectionReporter(flush, 100) };
  };

  it.each([
    ['connected', undefined, 'connect-trainer-ok'],
    ['error', 'pas de réponse', 'connect-trainer-error'],
    ['disconnected', 'aucun appareil choisi', 'connect-trainer-cancelled'],
  ] as const)('envoie l’issue %s après le délai', (state, detail, reason) => {
    const { flush, reporter } = setup();
    reporter.observe('trainer', 'connecting');
    reporter.observe('trainer', state, detail);
    vi.advanceTimersByTime(99);
    expect(flush).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(flush.mock.calls).toEqual([[reason]]);
  });

  it('n’envoie rien pour une déconnexion voulue ni sans tentative', () => {
    const { flush, reporter } = setup();
    reporter.observe('hr', 'error');
    reporter.observe('hr', 'connecting');
    reporter.observe('hr', 'disconnected');
    vi.advanceTimersByTime(100);
    expect(flush).not.toHaveBeenCalled();
  });

  it('regroupe deux issues rapprochées en un envoi', () => {
    const { flush, reporter } = setup();
    reporter.observe('trainer', 'connecting');
    reporter.observe('hr', 'connecting');
    reporter.observe('trainer', 'connected');
    reporter.observe('hr', 'error');
    vi.advanceTimersByTime(100);
    expect(flush.mock.calls).toEqual([['connect-hr-error']]);
  });
});
