import { describe, expect, it } from 'vitest';
import { drawWallPoster, SHARE_POSTER_SIZE, WALL_POSTER_SIZE, type WallPoster } from './ride-poster';

/** Un canevas factice : une police plus large que la moyenne, et la place que prend chaque texte écrit. */
async function draw(poster: WallPoster, size: { w: number; h: number } = WALL_POSTER_SIZE) {
  const texts: { text: string; left: number; right: number; top: number; bottom: number }[] = [];
  let origin = 0;
  let originY = 0;
  let scale = 1;
  let scaleY = 1;
  const stack: [number, number, number, number][] = [];
  const g: Record<string, unknown> = {
    font: '10px x',
    textAlign: 'left',
    measureText(text: string) {
      return { width: text.length * parseInt(/(\d+)px/.exec(g.font as string)![1]!, 10) * 0.62 };
    },
    fillText(text: string, x: number, y: number) {
      const w = (g.measureText as (t: string) => { width: number })(text).width;
      const half = parseInt(/(\d+)px/.exec(g.font as string)![1]!, 10) / 2;
      const left = g.textAlign === 'center' ? x - w / 2 : x;
      texts.push({ text, left: origin + left * scale, right: origin + (left + w) * scale, top: originY + (y - half) * scaleY, bottom: originY + (y + half) * scaleY });
    },
    save: () => stack.push([origin, originY, scale, scaleY]),
    restore: () => ([origin, originY, scale, scaleY] = stack.pop()!),
    translate: (x: number, y: number) => {
      origin += x * scale;
      originY += y * scaleY;
    },
    scale: (x: number, y: number) => {
      scale *= x;
      scaleY *= y;
    },
    createLinearGradient: () => ({ addColorStop: () => {} }),
  };
  const context = new Proxy(g, { get: (t, k: string) => (k in t ? t[k] : () => {}), set: (t, k: string, v) => ((t[k] = v), true) });
  await drawWallPoster({ width: size.w, height: size.h, getContext: () => context } as unknown as HTMLCanvasElement, poster);
  return texts;
}

const ride: Extract<WallPoster, { kind: 'ride' }> = {
  kind: 'ride',
  courseId: 'col',
  art: { kind: 'session', mounts: [{ points: [[0.1, 0.5], [0.4, 0.9], [0.8, 0.6]], snow: true }] },
  title: 'Seuil 2 × 20',
  when: 'Dimanche · 18:30',
  cancelled: false,
};

describe('l’affiche d’une sortie', () => {
  it('écrit le titre, le jour et l’heure, et sa pastille', async () => {
    const texts = (await draw({ ...ride, badge: 'Ta sortie' })).map((t) => t.text);
    expect(texts).toContain('SEUIL 2 × 20');
    expect(texts).toContain('DIMANCHE · 18:30');
    expect(texts).toContain('Ta sortie');
    expect(texts).not.toContain('ANNULÉE');
  });

  it('annulée, elle le porte', async () => {
    expect((await draw({ ...ride, cancelled: true })).map((t) => t.text)).toContain('ANNULÉE');
  });

  it('une balade libre suit le relief du parcours', async () => {
    const texts = await draw({ ...ride, art: { kind: 'course', relief: [0, 0.4, 1, 0.2] }, title: 'Balade libre' });
    expect(texts.map((t) => t.text)).toContain('BALADE LIBRE');
  });

  it('un nom de 80 caractères tient en deux lignes au plus, sans déborder', async () => {
    const title = 'Pyramide de seuil avec relances au sommet de chaque palier et retour au calme ok';
    expect(title).toHaveLength(80);
    const texts = await draw({ ...ride, title });
    const lines = texts.filter((t) => t.text !== 'DIMANCHE · 18:30');
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.length).toBeLessThanOrEqual(2);
    for (const l of texts) {
      expect(l.left).toBeGreaterThanOrEqual(0);
      expect(l.right).toBeLessThanOrEqual(WALL_POSTER_SIZE.w);
    }
  });

  describe('l’image à partager', () => {
    const details = { info: 'Col des Érables · 1 h 00', by: 'Organisée par Tom Licha' };

    it('fait 1080 × 1440 et dit aussi le parcours, la durée, qui organise et « ma moulinette »', async () => {
      expect(SHARE_POSTER_SIZE).toEqual({ w: 1080, h: 1440 });
      const texts = await draw({ ...ride, details }, SHARE_POSTER_SIZE);
      expect(texts.map((t) => t.text)).toEqual(['SEUIL 2 × 20', 'DIMANCHE · 18:30', 'COL DES ÉRABLES · 1 H 00', 'Organisée par Tom Licha', 'MA MOULINETTE']);
    });

    it('rien ne sort de l’image ni ne se chevauche, même avec des noms très longs', async () => {
      const long = { info: 'Montée de l’Alpe d’Huez par les vingt et un virages · 12 h 00', by: `Organisée par ${'Jean-Baptiste '.repeat(5)}` };
      const texts = await draw({ ...ride, title: 'Pyramide de seuil avec relances au sommet de chaque palier et retour au calme ok', details: long }, SHARE_POSTER_SIZE);
      for (const t of texts) {
        expect(t.left).toBeGreaterThanOrEqual(0);
        expect(t.right).toBeLessThanOrEqual(SHARE_POSTER_SIZE.w);
        expect(t.bottom).toBeLessThanOrEqual(SHARE_POSTER_SIZE.h);
      }
      for (let i = 1; i < texts.length; i++) expect(texts[i]!.top).toBeGreaterThanOrEqual(texts[i - 1]!.bottom);
    });

    it('sans ces détails, l’affiche du mur n’écrit rien de plus', async () => {
      expect((await draw(ride)).map((t) => t.text)).toEqual(['SEUIL 2 × 20', 'DIMANCHE · 18:30']);
    });
  });

  it('« Proposer une sortie » ne dit que ça', async () => {
    expect((await draw({ kind: 'propose' })).map((t) => t.text)).toEqual(['+', 'PROPOSER', 'UNE SORTIE']);
  });
});
