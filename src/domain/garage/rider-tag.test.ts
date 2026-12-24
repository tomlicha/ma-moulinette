import { describe, expect, it } from 'vitest';
import { riderTag } from './rider-tag';

describe('l’étiquette du coureur', () => {
  const values = { ftpW: 200, massKg: 80, paceSPerKm: 300 };
  it('à vélo : la FTP et les W/kg', () => expect(riderTag('bike', values)).toBe('Moi · 200 W · 2,50 W/kg'));
  it('en course : l’allure au seuil', () => expect(riderTag('run', values)).toBe('Moi · 5:00 /km'));
});
