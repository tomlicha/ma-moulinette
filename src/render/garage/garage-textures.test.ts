import { describe, expect, it } from 'vitest';
import { centerOf, OBJECTS } from '../../domain/garage/layout';
import { boardCanvasSize, drawBoard, drawRecordsPlaque, drawScreen, POSTER_PILLS, posterNameLines, type BoardPage, type MiniScreen } from './garage-textures';

/** Un canevas factice : une police plus large que la moyenne, et la place que prend chaque texte écrit. */
function board(page: BoardPage | null) {
  const { w: W, h: H } = boardCanvasSize();
  const texts: { text: string; left: number; right: number; y: number }[] = [];
  let origin = 0;
  let originY = 0;
  let scale = 1;
  const stack: [number, number, number][] = [];
  const g: Record<string, unknown> = {
    font: '10px x',
    measureText(text: string) {
      return { width: text.length * parseInt(/(\d+)px/.exec(g.font as string)![1]!, 10) * 0.62 };
    },
    fillText(text: string, x: number, y: number) {
      const w = (g.measureText as (t: string) => { width: number })(text).width;
      texts.push({ text, left: origin + x * scale, right: origin + (x + w) * scale, y: originY + y });
    },
    save: () => stack.push([origin, originY, scale]),
    restore: () => ([origin, originY, scale] = stack.pop()!),
    // Seule la largeur est mise à l'échelle par `fitText` ; la hauteur se suit en translation.
    translate: (x: number, y: number) => ((origin += x * scale), (originY += y)),
    scale: (x: number) => (scale *= x),
  };
  const context = new Proxy(g, { get: (t, k: string) => (k in t ? t[k] : () => {}), set: (t, k: string, v) => ((t[k] = v), true) });
  drawBoard({ width: W, height: H, getContext: () => context } as unknown as HTMLCanvasElement, page, 1);
  return { texts, W, H };
}

describe('le tableau du garage', () => {
  const long = { title: 'Pyramide de seuil avec relances au sommet de chaque palier', sub: '1 h 30 · 3 × 12 min à 95 % de la FTP, récupération longue', shapes: [], frame: { w: 100, h: 40 } };
  const next = 'puis mar. 29 : Seuil avec un nom qui n’en finit pas de s’allonger';

  it.each([
    ['la sortie libre', null],
    ['la sortie libre avec la suite', { session: null, next }],
    ['une séance au nom très long', { session: long }],
    ['la séance du jour et la suite', { session: long, kicker: 'Aujourd’hui', next }],
  ])('%s tient dans ses marges', (_, page) => {
    const { texts, W, H } = board(page);
    expect(texts.length).toBeGreaterThanOrEqual(2);
    for (const t of texts) {
      expect(t.left, t.text).toBeGreaterThanOrEqual(0);
      expect(t.right, t.text).toBeLessThanOrEqual(W * 0.945);
      expect(t.y, t.text).toBeGreaterThan(0);
      expect(t.y, t.text).toBeLessThan(H);
    }
  });

  it('écrit « Aujourd’hui » au-dessus du titre et la suite en bas', () => {
    const { texts } = board({ session: long, kicker: 'Aujourd’hui', next: 'puis mar. 29 : Seuil' });
    const at = (text: string) => texts.find((t) => t.text === text)!.y;
    expect(at('Aujourd’hui')).toBeLessThan(at(long.title));
    expect(at('puis mar. 29 : Seuil')).toBeGreaterThan(at(long.sub));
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

describe('l’écran de l’ordinateur, en miniature', () => {
  /** Les tracés que le dessin demande : un trait courbe par service relié, et aucun texte (illisible à cette taille). */
  function calls(screen: MiniScreen) {
    const count: Record<string, number> = {};
    const context = new Proxy({} as Record<string, unknown>, {
      get: (t, k: string) => (k in t ? t[k] : () => void (count[k] = (count[k] ?? 0) + 1)),
      set: (t, k: string, v) => ((t[k] = v), true),
    });
    drawScreen({ width: 528, height: 320, getContext: () => context } as unknown as HTMLCanvasElement, screen);
    return count;
  }
  const s = (on: boolean) => ({ color: '#FC5200', on });

  it('un trait pour chaque service relié, aucun texte', () => {
    const count = calls({ from: [s(true), s(false)], to: [s(true), s(true)] });
    expect(count.bezierCurveTo).toBe(3);
    expect(count.fillText ?? 0).toBe(0);
  });

  it('rien de relié : aucun trait', () => {
    expect(calls({ from: [s(false)], to: [s(false), s(false)] }).bezierCurveTo ?? 0).toBe(0);
  });
});

describe('la plaque du Hall of fame', () => {
  it('écrit son nom en entier, dans la plaque, même avec une police large', () => {
    const texts: { text: string; size: number }[] = [];
    const g: Record<string, unknown> = {
      font: '10px x',
      measureText: (text: string) => ({ width: text.length * parseInt(/(\d+)px/.exec(g.font as string)![1]!, 10) * 0.62 }),
      fillText: (text: string) => texts.push({ text, size: parseInt(/(\d+)px/.exec(g.font as string)![1]!, 10) }),
    };
    const context = new Proxy(g, { get: (t, k: string) => (k in t ? t[k] : () => {}), set: (t, k: string, v) => ((t[k] = v), true) });
    drawRecordsPlaque({ width: 1024, height: 212, getContext: () => context } as unknown as HTMLCanvasElement);
    expect(texts.map((t) => t.text)).toEqual(['HALL OF FAME']);
    expect(texts[0]!.size * 'HALL OF FAME'.length * 0.62).toBeLessThanOrEqual(1024 * 0.9);
  });
});
