import { describe, expect, it, vi } from 'vitest';
import { ARC_EN_CIEL_EDGES, gradedProfile } from './arc-en-ciel';

describe('profils de la Route arc-en-ciel', () => {
  it('gardent leurs altitudes au centimètre', () => {
    expect(ARC_EN_CIEL_EDGES.map((e) => [e.id, e.profile])).toMatchSnapshot();
  });

  it('se calculent sans tâtonner : le lancement les paie à chaque ouverture', () => {
    const min = vi.spyOn(Math, 'min');
    const profile = gradedProfile(5000, 600, 400, [[2000, -0.08], [5000, 0]]);
    // Trois parcours de la route suffisent (deux essais et le bon), quelques appels par mètre.
    expect(min.mock.calls.length).toBeLessThan(5 * 3 * 5000);
    min.mockRestore();
    expect(profile.at(-1)![1]).toBeGreaterThan(399);
  });

  it('s’arrêtent à la pente de 20 % quand l’arrivée est hors de portée', () => {
    const alts = gradedProfile(1000, 0, 900, [[1000, 0]]).map((p) => p[1]);
    expect(Math.max(...alts)).toBeLessThanOrEqual(200);
  });
});
