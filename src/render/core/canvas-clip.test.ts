import { describe, expect, it, vi } from 'vitest';
import { clipCanvas } from './canvas-clip';

function fake(left = 0, top = 0) {
  return {
    setScissor: vi.fn(),
    setScissorTest: vi.fn(),
    domElement: { dataset: {} as Record<string, string>, getBoundingClientRect: () => ({ left, top }) },
  };
}

describe('clipCanvas', () => {
  it('ne dessine que le rectangle, donné à l’écran, ramené au canevas', () => {
    const r = fake(10, 20);
    clipCanvas(r, { x: 110, y: 70, w: 300, h: 200 });
    expect(r.setScissorTest).toHaveBeenLastCalledWith(true);
    expect(r.setScissor).toHaveBeenLastCalledWith(100, 50, 300, 200);
    // Lisible par les scénarios de bout en bout.
    expect(r.domElement.dataset.clip).toBe('100,50,300,200');
  });

  it('sans rectangle, tout le canevas se dessine', () => {
    const r = fake();
    clipCanvas(r, { x: 0, y: 0, w: 1, h: 1 });
    clipCanvas(r, undefined);
    expect(r.setScissorTest).toHaveBeenLastCalledWith(false);
    expect(r.domElement.dataset.clip).toBeUndefined();
  });
});
