import { describe, expect, it } from 'vitest';
import { placeNames, placeSignBox, shortName, type NameWish, type Rect } from './name-places';

const WIDTHS = [1280, 915, 844, 1194];

const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const clear = (rects: readonly Rect[]) => {
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) expect(overlap(rects[i]!, rects[j]!), `${i} sur ${j}`).toBe(false);
};
const wish = (cx: number, bottom: number, w = 110): NameWish => ({ cx, bottom, w, h: 44 });

describe.each(WIDTHS)('noms derrière la porte, écran de %i px', (width) => {
  const o = { width, minTop: 68 };

  it('sépare trois noms voulus au même endroit, sans passer au-dessus du bandeau', () => {
    const { places } = placeNames([wish(width * 0.65, 170), wish(width * 0.65, 170), wish(width * 0.65, 170)], o);
    const out = places.map((p) => p!);
    clear(out);
    for (const p of out) expect(p.y).toBeGreaterThanOrEqual(68);
  });

  it('écarte un peu deux voisins plutôt que de les empiler', () => {
    const { places } = placeNames([wish(width * 0.55, 112, 52), wish(width * 0.55 + 50, 112, 60)], o);
    expect(places[0]!.y).toBe(68);
    expect(places[1]!.y).toBe(68);
    clear(places.map((p) => p!));
  });

  it('monte un nom au-dessus de « Moi » quand la place existe', () => {
    const me = { x: width * 0.6 - 60, y: 180, w: 130, h: 19 };
    const { places, meLow } = placeNames([wish(width * 0.6, 210)], { ...o, me });
    expect(meLow).toBe(false);
    expect(overlap(places[0]!, me)).toBe(false);
    expect(places[0]!.y + places[0]!.h).toBeLessThanOrEqual(me.y);
  });

  it('fait descendre « Moi » quand il n’y a pas la place au-dessus', () => {
    const me = { x: width * 0.6 - 60, y: 90, w: 130, h: 19 };
    const { places, meLow } = placeNames([wish(width * 0.6, 112)], { ...o, me });
    expect(meLow).toBe(true);
    expect(places[0]).toMatchObject({ y: 68 });
  });

  it('les noms évitent l’enseigne', () => {
    const sign = { x: width * 0.6 - 90, y: 80, w: 180, h: 60 };
    const { places } = placeNames([wish(width * 0.6 - 50, 130), wish(width * 0.6, 130), wish(width * 0.6 + 50, 130)], { ...o, avoid: [sign] });
    const out = places.map((p) => p!);
    clear([sign, ...out]);
    for (const p of out) expect(p.y).toBeGreaterThanOrEqual(68);
  });

  it('« Moi » reste à sa place quand le descendre ne libérerait rien', () => {
    // L'enseigne prend tout le haut : les noms passent dessous avec ou sans « Moi », qu'il ne faut alors pas recouvrir.
    const sign = { x: width * 0.6 - 120, y: 68, w: 240, h: 50 };
    const me = { x: width * 0.6 - 60, y: 126, w: 130, h: 19 };
    const { places, meLow } = placeNames([wish(width * 0.6, 125)], { ...o, me, avoid: [sign] });
    expect(meLow).toBe(false);
    clear([sign, me, places[0]!]);
  });

  it('garde dans l’écran un nom près d’un bord', () => {
    const { places } = placeNames([wish(10, 170), wish(width - 5, 170)], o);
    for (const p of places) {
      expect(p!.x).toBeGreaterThanOrEqual(0);
      expect(p!.x + p!.w).toBeLessThanOrEqual(width);
    }
  });

  it('laisse vide la place d’un ami qu’on ne voit pas', () => {
    expect(placeNames([null, wish(width / 2, 170), null], o).places.map((p) => !!p)).toEqual([false, true, false]);
  });
});

describe('sur iPhone, avec les places relevées à l’écran', () => {
  it('garde sur une seule ligne deux noms coupés et un court', () => {
    const me = { x: 427, y: 90, w: 131, h: 19 };
    const { places, meLow } = placeNames([wish(477, 112, 96), wish(534, 112, 86), wish(610, 112, 44)], { width: 844, minTop: 68, me });
    expect(places.map((p) => p!.y)).toEqual([68, 68, 68]);
    expect(meLow).toBe(true);
    clear(places.map((p) => p!));
  });
});

describe('shortName', () => {
  it('garde le prénom', () => {
    expect(shortName('Léa R.')).toBe('Léa');
    expect(shortName('  Marc ')).toBe('Marc');
    expect(shortName('Zoé')).toBe('Zoé');
  });
});

describe('l’enseigne', () => {
  // iPhone 13 : la porte sous les pastilles de l'en-tête, qui commencent à 652 px et finissent à 60 px.
  const door = { x: 416, y: 7, w: 270, h: 240 };
  const o = { width: 844, namesTop: 84, chips: { left: 652, bottom: 60 } };

  it('s’écarte des pastilles de l’en-tête quand elle est à leur hauteur', () => {
    const r = placeSignBox(door, { w: 250, h: 51 }, o);
    expect(r.x + r.w).toBeLessThanOrEqual(652 - 8);
    expect(r).toMatchObject({ y: 13, w: 250, h: 51 });
  });

  it('reste au milieu de la porte quand elle pend sous elles, ou sans elles', () => {
    const low = { ...door, y: 102 };
    expect(placeSignBox(low, { w: 250, h: 51 }, { ...o, namesTop: 200 })).toEqual({ x: 426, y: 108, w: 250, h: 51 });
    expect(placeSignBox(door, { w: 160, h: 51 }, { width: 844, namesTop: 84 }).x).toBe(471);
  });

  it('remonte au-dessus des noms, et reste dans l’écran', () => {
    expect(placeSignBox({ ...door, y: 60 }, { w: 200, h: 51 }, { width: 844, namesTop: 100 }).y).toBe(45);
    expect(placeSignBox({ x: 800, y: -30, w: 80, h: 40 }, { w: 200, h: 51 }, { width: 844, namesTop: 500 })).toMatchObject({ x: 636, y: 8 });
  });
});
