import { describe, expect, it } from 'vitest';
import { segmentById } from './catalog';
import { segmentFigures } from './format';

describe('un segment en quelques chiffres', () => {
  it.each([
    ['mur', '1,3 km · 7,3 %'],
    ['alpe-dhuez-21', '13,8 km · 8,0 %'],
    ['alpe-virage-20', '185 m · 9,0 %'],
    ['duplessis-montee', '3,5 km · 2,5 %'],
    ['descente-117', '2,0 km · −4,7 %'],
    ['secteur-117-labelle', '21,6 km'],
    ['sprint-vallee', '300 m'],
    ['tour-velodrome', '503 m'],
  ])('%s : %s', (id, figures) => {
    expect(segmentFigures(segmentById(id)!)).toBe(figures);
  });
});
