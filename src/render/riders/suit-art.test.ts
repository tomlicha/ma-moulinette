import { describe, expect, it, vi } from 'vitest';
import { drawBack, drawDynamosAround, drawDynamosBack, drawDynamosCuff, drawDynamosFront, drawDynamosSleeve, drawDynamosThigh, drawFront, drawHexBand, drawSleeve, isSuit, NAVY, DYNAMOS_SIZES, SIZES, SUIT_ART } from './suit-art';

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
    expect(isSuit('tri-dynamos')).toBe(true);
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

  it('trace les hexagones et les manches', () => {
    const hex = fakeContext(SIZES.around.width, SIZES.around.height);
    drawHexBand(hex.ctx);
    expect(hex.calls.fill).toBeGreaterThan(100);
    const sleeve = fakeContext(SIZES.sleeve.width, SIZES.sleeve.height);
    drawSleeve(sleeve.ctx);
    expect(sleeve.calls.fill).toBeGreaterThan(20);
  });
});

/** Un contexte 2D qui accepte tout tracé et note le texte écrit, les dégradés et les remplissages. */
function recorder(width: number, height: number) {
  const texts: { text: string; font: string; scaleX: number }[] = [];
  const stops: string[] = [];
  let fills = 0;
  let scaleX = 1;
  const state: Record<string, unknown> = { canvas: { width, height }, font: '', fillStyle: '' };
  const ctx = new Proxy(state, {
    get(t, key: string) {
      if (key in t) return t[key];
      switch (key) {
        case 'measureText':
          return (text: string) => ({ width: text.length * Number(/(\d+(?:\.\d+)?)px/.exec(String(t.font))?.[1] ?? 10) * 0.5 });
        case 'scale':
          return (x: number) => void (scaleX *= x);
        case 'save':
          return () => void (scaleX = 1);
        case 'fillText':
          return (text: string) => void texts.push({ text, font: String(t.font), scaleX });
        case 'fillRect':
          return () => void fills++;
        case 'createLinearGradient':
        case 'createRadialGradient':
          return () => ({ addColorStop: (_at: number, color: string) => void stops.push(color) });
        default:
          return () => undefined;
      }
    },
    set(t, key: string, value) {
      t[key] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, texts, stops, fills: () => fills };
}

describe('combinaison Dynamos', () => {
  it('est une combinaison, avec ses dessins et sa couleur de recouvrement du cuissard', () => {
    expect(SUIT_ART['tri-dynamos'].legCover).toMatch(/^#0[0-9a-f]{5}$/);
    expect(SUIT_ART['tri-dynamos'].thigh).toBeTypeOf('function');
    expect(SUIT_ART['tri-france'].thigh).toBeUndefined();
  });

  it('imprime le nom du club sur la poitrine, dans le dos (avec ses partenaires) et sur la cuisse', () => {
    const front = recorder(DYNAMOS_SIZES.front.width, DYNAMOS_SIZES.front.height);
    drawDynamosFront(front.ctx);
    expect(front.texts.map((t) => t.text)).toEqual(['DYNAMOS']);
    const back = recorder(DYNAMOS_SIZES.back.width, DYNAMOS_SIZES.back.height);
    drawDynamosBack(back.ctx, undefined, '');
    expect(back.texts.map((t) => t.text)).toEqual(['DYNAMOS', 'NATATION PLUS', 'CCR']);
    const thigh = recorder(DYNAMOS_SIZES.thigh.width, DYNAMOS_SIZES.thigh.height);
    drawDynamosThigh(thigh.ctx);
    expect(thigh.texts.map((t) => t.text)).toEqual(['DYNAMOS']);
  });

  it('étire le mot jusqu\'à la largeur voulue', () => {
    const back = recorder(DYNAMOS_SIZES.back.width, DYNAMOS_SIZES.back.height);
    drawDynamosBack(back.ctx, undefined, '');
    const { font, scaleX } = back.texts[0]!;
    const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)![1]);
    expect(size * 7 * 0.5 * scaleX).toBeCloseTo(DYNAMOS_SIZES.back.width * 0.62, 0);
  });

  it('écrit le nom du cycliste en majuscules sous celui du club, et rien sans nom', () => {
    const named = recorder(DYNAMOS_SIZES.back.width, DYNAMOS_SIZES.back.height);
    drawDynamosBack(named.ctx, undefined, '  Tom ');
    expect(named.texts.map((t) => t.text)).toEqual(['DYNAMOS', 'TOM', 'NATATION PLUS', 'CCR']);
    const anonymous = recorder(DYNAMOS_SIZES.back.width, DYNAMOS_SIZES.back.height);
    drawDynamosBack(anonymous.ctx, undefined, '   ');
    expect(anonymous.texts.map((t) => t.text)).toEqual(['DYNAMOS', 'NATATION PLUS', 'CCR']);
  });

  it('rapetisse un nom long pour qu\'il tienne dans le dos', () => {
    const back = recorder(DYNAMOS_SIZES.back.width, DYNAMOS_SIZES.back.height);
    drawDynamosBack(back.ctx, undefined, 'Anne-Sophie Tremblay-Gagnon');
    const name = back.texts[1]!;
    const size = Number(/(\d+)px/.exec(name.font)![1]);
    expect(size).toBeLessThan(DYNAMOS_SIZES.back.width * 0.078);
    expect(name.text.length * size * 0.5).toBeLessThanOrEqual(DYNAMOS_SIZES.back.width * 0.42 + size);
  });

  it('peint le pourtour et les manches en dégradé, avec les flammes orange et le grain', () => {
    for (const [draw, size] of [[drawDynamosAround, SIZES.around], [drawDynamosSleeve, SIZES.sleeve]] as const) {
      const r = recorder(size.width, size.height);
      draw(r.ctx);
      expect(r.stops.length).toBeGreaterThan(10);
      expect(r.fills()).toBeGreaterThan(1000);
      expect(r.stops.some((c) => c.includes('246,96,38'))).toBe(true);
    }
  });
});

describe('revers de jambe Dynamos', () => {
  it('est un dégradé qui fait le tour de la cuisse, avec le grain du tissu', () => {
    expect(SUIT_ART['tri-dynamos'].cuff).toBe(drawDynamosCuff);
    const r = recorder(DYNAMOS_SIZES.cuff.width, DYNAMOS_SIZES.cuff.height);
    drawDynamosCuff(r.ctx);
    expect(r.stops.length).toBeGreaterThan(6);
    expect(r.fills()).toBeGreaterThan(1000);
  });
});
