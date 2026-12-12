import { describe, expect, it } from 'vitest';
import { beltLabel } from './ride-controls-view';

describe('vitesse de la bande du tapis simulé', () => {
  it('dit la vitesse et l’allure qu’elle fait', () => {
    expect(beltLabel(10)).toBe('10 km/h · 6:00 /km');
    expect(beltLabel(16)).toBe('16 km/h · 3:45 /km');
    expect(beltLabel(12.5)).toContain('4:48 /km');
  });

  it('à zéro, le tapis est à l’arrêt', () => {
    expect(beltLabel(0)).toBe('0 km/h · à l’arrêt');
  });
});
