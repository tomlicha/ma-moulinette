import { describe, expect, it, vi } from 'vitest';
import { drawBack, drawFront, drawHexBand, drawSleeve, isSuit, NAVY, SIZES } from './suit-art';

/** Un contexte 2D qui note ce qu'on y trace, sans canevas. */
function fakeContext(width: number, height: number, measure = (text: string, size: number) => text.length * size * 0.5) {
  const calls = { fillText: [] as { text: string; x: number; y: number; font: string }[], fill: 0, drawImage: 0, clear: 0 };
  const ctx = {
    canvas: { width, height },
    font: '',
    fillStyle: '',
    textAlign: '',
    textBaseline: '',
    clearRect: () => calls.clear++,
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    fill: () => calls.fill++,
    fillRect: () => calls.fill++,
    drawImage: () => calls.drawImage++,
    measureText(text: string) {
      return { width: measure(text, Number(/(\d+)px/.exec(this.font)![1])) };
    },
    fillText(text: string, x: number, y: number) {
      calls.fillText.push({ text, x, y, font: this.font });
    },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls, raw: ctx };
}

describe('dessins de la combinaison', () => {
  it('ne reconnaît que les combinaisons', () => {
    expect(isSuit('tri-france')).toBe(true);
    expect(isSuit('tri-canada')).toBe(true);
    expect(isSuit('crest')).toBe(false);
    expect(isSuit(undefined)).toBe(false);
  });

  it('imprime le nom du cycliste en majuscules, centré, en marine', () => {
    const { ctx, calls, raw } = fakeContext(SIZES.back.width, SIZES.back.height);
    drawBack(ctx, undefined, '  Tom ');
    expect(calls.fillText).toHaveLength(1);
    expect(calls.fillText[0]!.text).toBe('TOM');
    expect(calls.fillText[0]!.x).toBe(SIZES.back.width / 2);
    expect(raw.fillStyle).toBe(NAVY);
  });

  it('rapetisse un nom long pour qu\'il tienne dans le dos', () => {
    const { ctx, calls } = fakeContext(SIZES.back.width, SIZES.back.height);
    drawBack(ctx, undefined, 'Anne-Sophie Tremblay-Gagnon');
    const size = Number(/(\d+)px/.exec(calls.fillText[0]!.font)![1]);
    expect(size).toBeLessThan(64);
    expect(calls.fillText[0]!.text.length * size * 0.5).toBeLessThanOrEqual(SIZES.back.width * 0.5 + size);
  });

  it('sans nom, rien n\'est écrit (visiteur sans compte)', () => {
    const { ctx, calls } = fakeContext(SIZES.back.width, SIZES.back.height);
    drawBack(ctx, undefined, '   ');
    expect(calls.fillText).toHaveLength(0);
  });

  it('pose le logo au dos et sur la poitrine quand il est chargé, et seulement alors', () => {
    const logo = { width: 320, height: 319 } as CanvasImageSource & { width: number; height: number };
    const back = fakeContext(SIZES.back.width, SIZES.back.height);
    drawBack(back.ctx, logo, '');
    expect(back.calls.drawImage).toBe(1);
    const front = fakeContext(SIZES.front.width, SIZES.front.height);
    drawFront(front.ctx, logo);
    expect(front.calls.drawImage).toBe(1);
    const none = fakeContext(SIZES.front.width, SIZES.front.height);
    drawFront(none.ctx, undefined);
    expect(none.calls.drawImage).toBe(0);
  });

  it('trace les hexagones et les manches des deux pays', () => {
    const hex = fakeContext(SIZES.around.width, SIZES.around.height);
    drawHexBand(hex.ctx);
    expect(hex.calls.fill).toBeGreaterThan(100);
    for (const suit of ['tri-france', 'tri-canada'] as const) {
      const sleeve = fakeContext(SIZES.sleeve.width, SIZES.sleeve.height);
      drawSleeve(sleeve.ctx, suit);
      expect(sleeve.calls.fill).toBeGreaterThan(20);
    }
  });
});
