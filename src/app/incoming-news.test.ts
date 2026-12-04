import { describe, expect, it } from 'vitest';
import { IncomingNews } from './incoming-news';

function setup(published: unknown) {
  const raised: string[] = [];
  const news = new IncomingNews({
    published: async () => published,
    known: [],
    marks: { get: () => undefined, raise: (mark, id) => (raised.push(`${mark} ${id}`), true) },
    now: () => Date.UTC(2026, 11, 4),
  });
  return { news, raised };
}

describe('IncomingNews', () => {
  it('lit les nouveautés à venir et les marque présentées à la mise à jour, sans les marquer lues', async () => {
    const { news, raised } = setup([{ id: '2026-12-04-a', kind: 'new', title: 'T', text: 'X', icon: 'map' }]);
    expect((await news.load())?.total).toBe(1);
    expect(raised).toEqual([]);
    news.accept();
    expect(raised).toEqual(['announced 2026-12-04-a']);
  });

  it('ne retient rien quand le catalogue n’a pas pu être lu', async () => {
    const { news, raised } = setup(undefined);
    expect(await news.load()).toBeUndefined();
    news.accept();
    expect(raised).toEqual([]);
  });
});
