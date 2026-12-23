import { describe, expect, it } from 'vitest';
import { drawDecor } from './draw-decor';
import { frame, routes } from './routes.fixture';

describe('drawDecor', () => {
  const summer = drawDecor(frame, routes, { winter: false });

  it('le décor est toujours le même, et l’hiver le change', () => {
    expect(drawDecor(frame, routes, { winter: false })).toBe(summer);
    expect(drawDecor(frame, routes, { winter: true })).not.toBe(summer);
  });

  it('se dessine sans valeur cassée, avec ses identifiants à part', () => {
    expect(summer).not.toMatch(/NaN|undefined/);
    for (const [, id] of summer.matchAll(/\bid="([^"]+)"/g)) expect(id).toMatch(/^wm-/);
  });
});
