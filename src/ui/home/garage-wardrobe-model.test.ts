import { describe, expect, it } from 'vitest';
import type { DressState } from '../../app/dressing-state';
import type { ClosetContent } from '../../domain/progress/wardrobe/closet-content';
import { PIECES, SHOP_PIECES } from '../../domain/progress/wardrobe/pieces';
import { wardrobePanel } from './garage-wardrobe-model';

const jerseys = PIECES.filter((p) => p.slot === 'jersey');
const helmet = PIECES.find((p) => p.slot === 'helmet')!;
const content = (over: Partial<ClosetContent> = {}): ClosetContent => ({
  level: { level: 4, into: 0, span: 100 },
  owned: [...jerseys.slice(0, 7), helmet],
  sport: 'bike',
  outfit: { jersey: jerseys[1]!.id },
  figure: 'm',
  pending: undefined,
  challenges: [],
  balance: 0,
  shop: [],
  ...over,
});
const state = (over: Partial<DressState> = {}): DressState => ({ mode: 'outfit', slot: 'jersey', page: 0, trying: undefined, confirming: false, group: false, content: content(), ...over });

describe('wardrobePanel : ce que montre le panneau du vestiaire', () => {
  it('un maillot de record détenu est une case parmi les maillots, portée seulement si on l’a choisie', () => {
    const off = wardrobePanel(state({ content: content({ record: 'green' }) }));
    expect(off.pieces[1]).toMatchObject({ id: 'maillot-sprint', name: 'Maillot vert', worn: false });
    expect(off.pieces[1]!.paints.jersey?.color).toBe(0x15a04a);
    expect(off.pieces.filter((x) => x.worn).map((x) => x.id)).toEqual([jerseys[1]!.id]);
    const on = wardrobePanel(state({ content: content({ record: 'green', outfit: { jersey: jerseys[1]!.id, 'record-choice': 'on' } }) }));
    expect(on.pieces.filter((x) => x.worn).map((x) => x.id)).toEqual(['maillot-sprint']);
    expect(on.slots[0]!.paints.jersey?.color).toBe(0x15a04a);
  });

  it('casque à boudins porté : le volet Couleur du casque montre ses cuirs', () => {
    const owned = PIECES.filter((p) => p.id === 'casque-boudins' || p.id === 'cuir-marron');
    const p = wardrobePanel(state({ slot: 'helmet', content: content({ owned, outfit: { helmetmodel: 'casque-boudins' } }) }));
    expect(p.slot).toBe('leather');
    expect(p.parts!.map((x) => [x.slot, x.pressed])).toEqual([['leather', true], ['helmetmodel', false]]);
    expect(p.pieces.map((x) => [x.name, x.worn])).toEqual([['Noir', true], ['Marron', false]]);
    expect(p.pieces[1]!.paints).toMatchObject({ helmetModel: 'leather', leather: { color: 0x7a431f } });
  });

  it('en tête : Ta tenue, le niveau, Homme / Femme et Vélo / Course', () => {
    const p = wardrobePanel(state());
    expect(p.title).toBe('Ta tenue');
    expect(p.level).toBe('Niveau 4');
    expect(p.figures.map((f) => [f.label, f.pressed])).toEqual([['Homme', true], ['Femme', false]]);
    expect(p.sports.map((s) => [s.label, s.pressed])).toEqual([['Vélo', true], ['Course', false]]);
  });

  it('les emplacements du sport, celui qu’on regarde enfoncé, avec le nombre de pièces', () => {
    const p = wardrobePanel(state());
    expect(p.slots).toHaveLength(7);
    expect(p.slots[0]).toMatchObject({ slot: 'jersey', label: 'Maillot', count: 7, pressed: true });
    expect(wardrobePanel(state({ content: content({ sport: 'run' }) })).slots.map((s) => s.slot)).toEqual(['jersey', 'shorts', 'helmet', 'glasses', 'shoe', 'sock']);
  });

  it('six pièces par page, l’origine d’abord, celle qu’on porte marquée', () => {
    const p = wardrobePanel(state());
    expect(p.pieces).toHaveLength(6);
    expect(p.pieces[0]).toMatchObject({ id: undefined, name: 'Origine', worn: false });
    expect(p.pieces[2]).toMatchObject({ id: jerseys[1]!.id, worn: true, badge: 'Porté' });
    expect(p.pager).toEqual({ page: 0, pages: 2 });
    expect(wardrobePanel(state({ page: 1 })).pieces).toHaveLength(2);
  });

  it('une page trop loin revient à la dernière', () => {
    expect(wardrobePanel(state({ page: 9 })).pager).toEqual({ page: 1, pages: 2 });
  });

  it('un niveau en attente : le bouton doré ; en choix, les trois offres, celle essayée marquée', () => {
    const offer = PIECES.slice(20, 23);
    const pending = { count: 2, level: 3, offer };
    expect(wardrobePanel(state({ content: content({ pending }) })).choose).toBe('2 pièces à choisir ›');
    const p = wardrobePanel(state({ mode: 'choice', trying: offer[1]!.id, content: content({ pending }) }));
    expect(p.title).toBe('Niveau 3');
    expect(p.offers!.map((o) => o.trying)).toEqual([false, true, false]);
    expect(p.after).toBe('Encore 1 pièce à choisir après celle-ci.');
  });

  it('chaque case porte son dessin : la pièce en couleurs, l’emplacement à la couleur de ce qu’on porte', () => {
    const p = wardrobePanel(state());
    expect(p.pieces[1]!.art).toMatch(/^<svg /);
    // L'icône du maillot montre celui qu'on porte, pas l'origine.
    const worn = wardrobePanel(state()).pieces.find((x) => x.worn)!;
    expect(p.slots[0]!.art.replace(/pt\d+/g, '')).toBe(worn.art.replace(/pt\d+/g, ''));
    expect(p.slots[2]!.art).toMatch(/^<svg /);
  });

  it('les offres d’un niveau ont leur dessin', () => {
    const p = wardrobePanel(state({ mode: 'choice', content: content({ pending: { count: 1, level: 2, offer: jerseys.slice(1, 4) } }) }));
    expect(p.offers!.every((o) => o.art.startsWith('<svg '))).toBe(true);
  });

  it('chaque case dit la tenue à photographier : ce qu’on porte, avec à sa place la pièce de la case (ou l’origine)', () => {
    const p = wardrobePanel(state());
    const piece = jerseys[3]!;
    expect(p.pieces[4]!.paints.jersey).toEqual(piece.paint.jersey);
    expect(p.pieces[0]!.paints.jersey).toBeUndefined();
    expect(p.slots[0]!.paints.jersey).toEqual(jerseys[1]!.paint.jersey);
    const offer = PIECES.slice(20, 23);
    const choice = wardrobePanel(state({ mode: 'choice', trying: undefined, content: content({ pending: { count: 1, level: 3, offer } }) }));
    expect(choice.offers![0]!.paints).toMatchObject(offer[0]!.paint);
  });

  it('la photo d’une roue ou d’un bidon la montre montée sur le vélo de triathlon, même si on roule sur le vélo de route', () => {
    const offer = PIECES.filter((p) => ['roue-batons', 'roue-pleine', 'bidon-avant'].includes(p.id));
    const p = wardrobePanel(state({ mode: 'choice', content: content({ pending: { count: 1, level: 5, offer } }) }));
    expect(p.offers!.map((o) => o.paints)).toMatchObject([{ bike: 'tri', batons: true }, { bike: 'tri', disc: true }, { bike: 'tri', frontBottle: true }]);
  });

  it('à vélo, deux sous-menus : Tenue (les vêtements) et Vélo (modèle, cadre, guidoline, selle, roues, bidons), selon l’emplacement regardé', () => {
    const p = wardrobePanel(state());
    expect(p.groups!.map((g) => [g.label, g.pressed, g.first])).toEqual([['Tenue', true, 'jersey'], ['Vélo', false, 'bike']]);
    expect(p.slots.map((x) => x.slot)).toEqual(['jersey', 'shorts', 'helmet', 'glasses', 'shoe', 'sock', 'glove']);
    const bike = wardrobePanel(state({ slot: 'saddle' }));
    expect(bike.groups!.map((g) => g.pressed)).toEqual([false, true]);
    expect(bike.slots.map((x) => x.slot)).toEqual(['bike', 'frame', 'tape', 'saddle', 'tyre', 'wheels', 'frontwheel', 'wheel', 'frontbottle', 'rearbottle']);
  });

  it('le casque et les lunettes : une entrée chacun, un sous-menu, et la grille de la partie choisie', () => {
    const helmetModel = PIECES.find((p) => p.id === 'casque-grimpeur')!;
    const p = wardrobePanel(state({ slot: 'helmetmodel', content: content({ owned: [helmet, helmetModel] }) }));
    expect(p.slot).toBe('helmetmodel');
    expect(p.slotTitle).toBe('Casque');
    expect(p.count).toBe(1);
    expect(p.slots.filter((x) => x.pressed).map((x) => x.slot)).toEqual(['helmet']);
    expect(p.parts!.map((x) => [x.label, x.pressed])).toEqual([['Couleur', false], ['Modèle', true]]);
    expect(p.pieces.map((x) => x.name)).toEqual(['Casque aéro', 'Casque grimpeur']);
    const lens = wardrobePanel(state({ slot: 'lens' }));
    expect(lens.slotTitle).toBe('Lunettes');
    expect(lens.slots.filter((x) => x.pressed).map((x) => x.slot)).toEqual(['glasses']);
    expect(lens.parts!.map((x) => x.slot)).toEqual(['glasses', 'lens']);
    expect(wardrobePanel(state()).parts).toBeUndefined();
  });

  it('en course à pied, pas de sous-menu : il n’y a que la tenue', () => {
    expect(wardrobePanel(state({ content: content({ sport: 'run' }) })).groups).toBeUndefined();
  });
});

describe('wardrobePanel : la boutique', () => {
  const shop = (balance: number, over: Partial<DressState> = {}) => wardrobePanel(state({ slot: 'bike', content: content({ balance, shop: [...SHOP_PIECES] }), ...over }));

  it('les gouttes à côté du niveau, et le prix sur la case d’une pièce à vendre', () => {
    const p = shop(320);
    expect([p.level, p.balance]).toEqual(['Niveau 4', '320 gouttes']);
    expect(shop(1).balance).toBe('1 goutte');
    expect(p.pieces.map((x) => [x.id, x.price])).toEqual([[undefined, undefined], ['velo-classique', '1\u202f500 gouttes']]);
    expect(p.count).toBe(1);
    expect(p.buy).toBeUndefined();
  });

  it('la pièce essayée : « Acheter », puis « Confirmer l’achat », ou ce qui manque', () => {
    const rich = shop(1600, { trying: 'velo-classique' });
    expect(rich.buy).toEqual({ id: 'velo-classique', label: 'Acheter · 1\u202f500 gouttes', enabled: true });
    expect(rich.pieces.map((x) => x.trying ?? false)).toEqual([false, true]);
    expect(shop(1600, { trying: 'velo-classique', confirming: true }).buy).toEqual({ id: 'velo-classique', label: 'Confirmer l’achat', enabled: true });
    expect(shop(1499, { trying: 'velo-classique' }).buy).toEqual({ id: 'velo-classique', label: 'Il manque 1 goutte', enabled: false });
    expect(shop(0, { trying: 'velo-classique', confirming: true }).buy).toEqual({ id: 'velo-classique', label: 'Il manque 1\u202f500 gouttes', enabled: false });
  });

  it('une pièce achetée redevient une pièce ordinaire', () => {
    const owned = [SHOP_PIECES[0]!];
    const p = wardrobePanel(state({ slot: 'bike', content: content({ owned, shop: [SHOP_PIECES[1]!], outfit: { bike: 'velo-classique' } }) }));
    expect(p.pieces[1]).toMatchObject({ id: 'velo-classique', worn: true });
    expect(p.pieces[1]!.price).toBeUndefined();
    expect(p.buy).toBeUndefined();
  });
});

describe('wardrobePanel : la case « Casque chrono »', () => {
  const owned = PIECES.filter((p) => p.slot === 'helmetmodel');
  const panel = (over: Partial<DressState> = {}, outfit: Record<string, string> = {}) => wardrobePanel(state({ slot: 'helmetmodel', content: content({ owned, outfit }), ...over }));

  it('chrono porté, liste fermée : la case du groupe est marquée et montre ce casque', () => {
    const p = panel({}, { helmetmodel: 'casque-ecran' });
    expect(p.pieces.map((x) => x.name)).toEqual(['Casque aéro', 'Casque grimpeur', 'Casque chrono ›', 'Casque à boudins', 'Casque 80-90']);
    expect(p.pieces[2]).toMatchObject({ group: 'open', worn: true, badge: 'Porté' });
    expect(p.pieces[2]!.paints.helmetModel).toBe('screen');
  });

  it('aucun chrono porté : la case montre la goutte d’eau, sans marque', () => {
    const p = panel();
    expect(p.pieces[2]).toMatchObject({ group: 'open', worn: false });
    expect(p.pieces[2]!.badge).toBeUndefined();
    expect(p.pieces[2]!.paints.helmetModel).toBe('chrono');
  });

  it('ouverte : le retour puis les trois chronos, sur une page, et toujours 7 modèles', () => {
    const p = panel({ group: true });
    expect(p.pieces.map((x) => x.name)).toEqual(['‹ Tous les casques', 'Chrono goutte d’eau', 'Chrono grand écran', 'Chrono 1989']);
    expect(p.pieces[0]).toMatchObject({ group: 'back', worn: false });
    expect(p.pager.pages).toBe(1);
    expect(p.count + 1).toBe(7);
  });
});
