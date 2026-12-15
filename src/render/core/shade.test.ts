import { describe, expect, it } from 'vitest';
import { TERRAIN_RADIUS_M } from '../world/terrain';
import { FACET_ACCENT, FACET_FADE_M } from './shade';

describe('facettes du relief au loin', () => {
  it('laissent le bas-côté lisse et sont complètes bien avant le relief lointain', () => {
    // Près de la route (maille de 4 m), des facettes feraient grésiller le sol : le fondu commence plus loin.
    expect(FACET_FADE_M.from).toBeGreaterThanOrEqual(200);
    expect(FACET_FADE_M.to).toBeGreaterThan(FACET_FADE_M.from);
    // Là où le relief lointain (96 m) remplace les morceaux, tout est déjà à facettes : pas de changement de style.
    expect(FACET_FADE_M.to).toBeLessThan(TERRAIN_RADIUS_M);
  });

  it('accentuent les faces voisines sans les retourner', () => {
    expect(FACET_ACCENT).toBeGreaterThanOrEqual(1);
    expect(FACET_ACCENT).toBeLessThanOrEqual(4);
  });
});
