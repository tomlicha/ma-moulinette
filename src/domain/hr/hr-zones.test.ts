import { describe, expect, it } from 'vitest';
import { hrScale, hrZoneOf, hrZoneRanges, hrZonesBySport, typedHrScale } from './hr-zones';

describe('zones cardiaques', () => {
  const scale = [135, 150, 165, 178];

  it('range un battement : le plafond est dans sa zone', () => {
    expect([100, 135, 136, 165, 178, 179].map((b) => hrZoneOf(b, scale))).toEqual([1, 1, 2, 3, 4, 5]);
  });

  it('s’écrit zone par zone', () => {
    expect(hrZoneRanges(scale)).toEqual(['≤ 135', '136–150', '151–165', '166–178', '> 178']);
  });

  it('écarte une échelle vide, désordonnée ou invraisemblable', () => {
    for (const bad of [[], [150, 140], [20], [150.5], 'x', undefined]) expect(hrScale(bad)).toBeUndefined();
    expect(hrZonesBySport({ bike: [150, 140], run: scale })).toEqual({ run: scale });
    expect(hrZonesBySport({})).toBeUndefined();
  });
});

describe('typedHrScale : les plafonds saisis', () => {
  it('tout vide : aucune zone', () => expect(typedHrScale(['', ' ', '', ''])).toBeUndefined());
  it('désordonnés ou incomplets : refusés', () => {
    expect(typedHrScale(['150', '140', '170', '182'])).toBeNull();
    expect(typedHrScale(['142', '', '170', '182'])).toBeNull();
  });
  it('complets et croissants : l’échelle', () => expect(typedHrScale([' 142 ', '156', '170', '182'])).toEqual([142, 156, 170, 182]));
});
