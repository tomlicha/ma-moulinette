import { describe, expect, it } from 'vitest';
import { centerOf, OBJECTS } from '../../domain/garage/layout';
import { drawBoard, POSTER_PILLS, posterNameLines, type BoardContent } from './garage-textures';

/** Un canevas factice : une police plus large que la moyenne, et la place que prend chaque texte écrit. */
function board(content: BoardContent | null) {
  const W = 1024;
  const texts: { text: string; left: number; right: number }[] = [];
  let origin = 0;
  let scale = 1;
  const stack: [number, number][] = [];
  const g: Record<string, unknown> = {
    font: '10px x',
    measureText(text: string) {
      return { width: text.length * parseInt(/(\d+)px/.exec(g.font as string)![1]!, 10) * 0.62 };
    },
    fillText(text: string, x: number) {
      const w = (g.measureText as (t: string) => { width: number })(text).width;
      texts.push({ text, left: origin + x * scale, right: origin + (x + w) * scale });
    },
    save: () => stack.push([origin, scale]),
    restore: () => ([origin, scale] = stack.pop()!),
    translate: (x: number) => (origin += x * scale),
    scale: (x: number) => (scale *= x),
  };
  const context = new Proxy(g, { get: (t, k: string) => (k in t ? t[k] : () => {}), set: (t, k: string, v) => ((t[k] = v), true) });
  drawBoard({ width: W, height: 640, getContext: () => context } as unknown as HTMLCanvasElement, content, 1);
  return { texts, W };
}

describe('le tableau du garage', () => {
  it.each([
    ['la sortie libre', null],
    ['une séance au nom très long', { title: 'Pyramide de seuil avec relances au sommet de chaque palier', sub: '1 h 30 · 3 × 12 min à 95 % de la FTP, récupération longue', shapes: [], frame: { w: 100, h: 40 } }],
  ])('%s tient dans ses marges', (_, content) => {
    const { texts, W } = board(content);
    expect(texts.length).toBeGreaterThanOrEqual(2);
    for (const t of texts) {
      expect(t.left, t.text).toBeGreaterThanOrEqual(0);
      expect(t.right, t.text).toBeLessThanOrEqual(W * 0.945);
    }
  });
});

describe('l’affiche du parcours', () => {
  const measure = (t: string, size: number) => t.length * size * 0.5;

  it.each(['Montréal', 'Ascension de l’Alpe d’Huez', 'La très longue boucle des cinq cols et du lac retrouvé'])('%s : entier, trois lignes au plus', (name) => {
    const { lines, size } = posterNameLines(measure, name, 620);
    expect(lines.join(' ')).toBe(name);
    expect(lines.length).toBeLessThanOrEqual(3);
    for (const l of lines) expect(measure(l, size)).toBeLessThanOrEqual(620);
  });

  it('les pastilles dessinées tombent sur leurs boutons', () => {
    const P = OBJECTS.poster;
    for (const [key, box] of [['prev', OBJECTS.posterPrev], ['next', OBJECTS.posterNext]] as const) {
      const [x, y] = centerOf(box);
      expect(Math.abs(((x - P.min[0]) / (P.max[0] - P.min[0])) * 700 - POSTER_PILLS[key].x)).toBeLessThan(5);
      expect(Math.abs(((P.max[1] - y) / (P.max[1] - P.min[1])) * 980 - POSTER_PILLS[key].y)).toBeLessThan(5);
    }
  });
});
