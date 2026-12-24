import { describe, expect, it, vi } from 'vitest';
import { LaunchReporter } from './launch-reporter';

function memory() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
}

describe('LaunchReporter', () => {
  it('n’envoie qu’une issue par page', () => {
    const flush = vi.fn();
    const r = new LaunchReporter(memory(), flush);
    r.report('launch-settled');
    r.report('launch-timeout');
    expect(flush.mock.calls).toEqual([['launch-settled']]);
  });

  it('reconnexion non proposée par le navigateur : une seule fois par appareil', () => {
    const store = memory();
    const flush = vi.fn();
    new LaunchReporter(store, flush).report('launch-unavailable');
    new LaunchReporter(store, flush).report('launch-unavailable'); // page rechargée
    expect(flush.mock.calls).toEqual([['launch-unavailable']]);
  });

  it('les autres issues partent à chaque lancement', () => {
    const store = memory();
    const flush = vi.fn();
    new LaunchReporter(store, flush).report('launch-failed');
    new LaunchReporter(store, flush).report('launch-failed');
    expect(flush).toHaveBeenCalledTimes(2);
  });
});
