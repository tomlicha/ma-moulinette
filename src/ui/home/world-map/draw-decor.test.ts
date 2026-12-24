import { describe, expect, it } from 'vitest';
import { mapFrame } from '../../../domain/course/world-map';
import { drawDecor } from './draw-decor';
import { frame, routes } from './routes.fixture';

describe('drawDecor', () => {
  const summer = drawDecor(frame, routes, { winter: false });

  it('le décor est toujours le même, et l’hiver le change', () => {
    expect(drawDecor(frame, routes, { winter: false })).toBe(summer);
    expect(drawDecor(frame, routes, { winter: true })).not.toBe(summer);
  });

  it('avec des marges (encoche), le monde continue jusqu’aux bords', () => {
    const notched = mapFrame(1280, 800, { left: 100, right: 100 });
    const svg = drawDecor(notched, routes, { winter: false });
    const x = notched.bleed.x;
    expect(svg).toContain(`viewBox="${-x} ${-notched.bleed.y} ${notched.width + 2 * x} ${notched.height + 2 * notched.bleed.y}"`);
    expect(svg).toContain(`<rect x="${-x}"`);
    const planted = [...svg.matchAll(/<g transform="translate\(([-\d.]+) /g)].map((m) => Number(m[1]));
    expect(planted.filter((p) => p < -30).length).toBeGreaterThan(3);
    expect(planted.filter((p) => p > notched.width + 30).length).toBeGreaterThan(3);
    expect(svg).not.toMatch(/NaN|undefined/);
  });

  it('se dessine sans valeur cassée, avec ses identifiants à part', () => {
    expect(summer).not.toMatch(/NaN|undefined/);
    for (const [, id] of summer.matchAll(/\bid="([^"]+)"/g)) expect(id).toMatch(/^wm-/);
  });
});
