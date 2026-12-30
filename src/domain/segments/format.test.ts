import { describe, expect, it } from 'vitest';
import { segmentById } from './catalog';
import { segmentFigures } from './format';

describe('un segment en quelques chiffres', () => {
  it.each([
    ['mur', '1,3 km · 7,3 %'],
    ['alpe-dhuez-21', '13,8 km · 8,0 %'],
    ['alpe-virage-20', '185 m · 9,0 %'],
    ['duplessis', '380 m · 8,3 %'],
    ['sprint-vallee', '300 m'],
    ['tour-velodrome', '503 m'],
  ])('%s : %s', (id, figures) => {
    expect(segmentFigures(segmentById(id)!)).toBe(figures);
  });
});
