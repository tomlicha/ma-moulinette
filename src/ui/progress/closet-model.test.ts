import { describe, expect, it } from 'vitest';
import { CHALLENGES, type ChallengeState } from '../../domain/progress/challenges/challenges';
import { PIECES, pieceById, SHOP_PIECES } from '../../domain/progress/wardrobe/pieces';
import { DEFAULT_FINISH } from '../../render/core/asset-contract';
import { buyButton, ORIGIN_SWATCH, challengeCard, choicesLabel, figureChoices, menuSlotOf, menuSlots, originLabel, shownSlot, slotCounts, slotLabel, subSlots, swatchOf } from './closet-model';

const state = (id: string, over: Partial<ChallengeState> = {}): ChallengeState => ({ challenge: CHALLENGES.find((c) => c.id === id)!, value: 0, done: false, hinted: false, ...over });

describe('le cuir du casque à boudins : une sous-couleur de ce modèle', () => {
  const boudins = { helmetmodel: 'casque-boudins' };

  it('quand on le porte, le volet Couleur du casque donne ses cuirs, noir d’origine ou marron', () => {
    expect(shownSlot('helmet', boudins)).toBe('leather');
    expect(subSlots('helmetmodel', 'bike', boudins).map((s) => [s.slot, s.label, s.pressed])).toEqual([['leather', 'Couleur', false], ['helmetmodel', 'Modèle', true]]);
    expect(slotLabel('leather', 'bike')).toBe('Cuir');
    expect(originLabel('leather')).toBe('Noir');
    expect(ORIGIN_SWATCH.leather).toBe('#2c292a');
    expect(pieceById('cuir-marron')).toMatchObject({ slot: 'leather', name: 'Marron' });
    expect(swatchOf(pieceById('cuir-marron')!)).toBe('#7a431f');
  });

  it('avec un autre casque, le volet Couleur reste la peinture du casque', () => {
    expect(shownSlot('helmet', { helmetmodel: 'casque-grimpeur' })).toBe('helmet');
    expect(shownSlot('leather', {})).toBe('helmet');
    expect(shownSlot('jersey', boudins)).toBe('jersey');
    expect(subSlots('helmet', 'bike').map((s) => s.slot)).toEqual(['helmet', 'helmetmodel']);
    expect(menuSlotOf('leather')).toBe('helmet');
  });

  it('la case du modèle se dessine', () => {
    expect(decodeURIComponent(swatchOf(pieceById('casque-boudins')!).split('"')[1]!)).toContain('<svg');
  });
});

describe('cartes des défis', () => {
  it('ne dévoile ni le nom, ni la condition, ni la pièce d’un défi caché', () => {
    for (const c of CHALLENGES) {
      const text = JSON.stringify(challengeCard(state(c.id)));
      expect(text, c.id).not.toContain(c.condition);
      expect(text, c.id).not.toContain(pieceById(c.reward)!.name);
      expect(challengeCard(state(c.id)).title).toBe('?');
    }
  });

  it('montre l’avancement d’un cumul à mi-chemin', () => {
    const card = challengeCard(state('everest', { value: 4510.4, hinted: true }));
    expect(card.kind).toBe('hinted');
    expect(card.progress!.label.replace(/\s/g, ' ')).toBe('4 510 / 8 848 m');
    expect(card.progress!.share).toBeCloseTo(0.51, 2);
  });

  it('dit tout d’un défi réussi', () => {
    const card = challengeCard(state('everest', { done: true, unlockedBy: { rideId: 'r', day: '2027-01-09' } }));
    expect(card).toMatchObject({ kind: 'done', title: 'Everest' });
    expect(card.line).toContain('9 janv. 2027');
    expect(card.detail[1]).toBe('Casque blanc et or · 500 points');
  });
});

describe('pièces', () => {
  it('peint une pastille pour chacune', () => {
    for (const p of PIECES) expect(swatchOf(p), p.id).toMatch(/^(#[0-9a-f]{6}|linear-gradient\(|url\("data:image\/svg\+xml,)/);
  });

  it('compte les pièces par emplacement et dit les choix qui attendent', () => {
    expect(slotCounts([pieceById('jersey-corail')!], 'bike').find((s) => s.slot === 'jersey')!.count).toBe(1);
    expect([choicesLabel(1), choicesLabel(3)]).toEqual(['1 pièce à choisir', '3 pièces à choisir']);
  });

  it('à vélo vingt emplacements, à pied sept dans l’ordre de la tenue de course', () => {
    expect(slotCounts([], 'bike')).toHaveLength(20);
    expect(slotCounts([], 'run').map((s) => s.slot)).toEqual(['jersey', 'shorts', 'helmet', 'glasses', 'lens', 'shoe', 'sock']);
    expect(slotCounts([pieceById('jersey-corail')!], 'run').find((s) => s.slot === 'jersey')!.count).toBe(1);
  });

  it('appelle « Casquette » le casque de la course à pied, et rien d’autre ne change', () => {
    expect(slotLabel('helmet', 'run')).toBe('Casquette');
    expect(slotLabel('helmet', 'bike')).toBe('Casque');
    expect(slotLabel('jersey', 'run')).toBe('Maillot');
    expect(slotLabel('shoe', 'run')).toBe('Chaussures');
  });

  it('appelle « Mains nues » l’origine des gants, de la couleur de la peau', () => {
    expect(originLabel('glove')).toBe('Mains nues');
    expect(originLabel('jersey')).toBe('Origine');
    expect(ORIGIN_SWATCH.glove).toBe(`#${DEFAULT_FINISH.skin.color.toString(16).padStart(6, '0')}`);
  });

  it('appelle « Lunettes » l’emplacement, « Grand écran » son origine', () => {
    expect(slotLabel('glasses', 'bike')).toBe('Lunettes');
    expect(slotLabel('glasses', 'run')).toBe('Lunettes');
    expect(originLabel('glasses')).toBe('Grand écran');
  });

  it('dessine chaque modèle de lunettes dans sa pastille, l’origine en grand écran', () => {
    const ids = ['sans-lunettes', 'lunettes-demi-cerclees', 'lunettes-rondes'];
    const swatches = ids.map((id) => swatchOf(pieceById(id)!));
    for (const s of [...swatches, ORIGIN_SWATCH.glasses]) expect(s).toMatch(/^url\("data:image\/svg\+xml,/);
    expect(new Set([...swatches, ORIGIN_SWATCH.glasses]).size).toBe(4);
  });
});

describe('figureChoices', () => {
  it('propose Homme et Femme, le personnage porté enfoncé', () => {
    expect(figureChoices('f')).toEqual([
      { figure: 'm', label: 'Homme', pressed: false },
      { figure: 'f', label: 'Femme', pressed: true },
    ]);
    expect(figureChoices('m').map((c) => c.pressed)).toEqual([true, false]);
  });
});

describe('le vélo et ses options au vestiaire', () => {
  it('nomme leurs emplacements et ce qu’on a sans rien choisir', () => {
    expect((['bike', 'frontwheel', 'wheel', 'frontbottle', 'rearbottle'] as const).map((s) => [slotLabel(s, 'bike'), originLabel(s)])).toEqual([
      ['Modèle', 'Vélo de route'],
      ['Roue avant', 'À rayons'],
      ['Roue arrière', 'À rayons'],
      ['Bidon avant', 'Sans bidon'],
      ['Bidon de selle', 'Sans bidon'],
    ]);
  });

  it('dessine leur pastille', () => {
    for (const id of ['velo-triathlon', 'roue-pleine', 'bidon-avant', 'bidon-selle']) expect(swatchOf(pieceById(id)!), id).toContain('data:image/svg+xml,');
  });
});


describe('les emplacements réunis : le casque (couleur et modèle), les lunettes (modèle et verres)', () => {
  it('une seule entrée pour le casque et une pour les lunettes, qui comptent les pièces des deux', () => {
    const owned = ['casque-grimpeur', 'sans-lunettes'].map((id) => pieceById(id)!);
    const menu = menuSlots(owned, 'bike');
    expect(menu.map((s) => s.slot).slice(0, 7)).toEqual(['jersey', 'shorts', 'helmet', 'glasses', 'shoe', 'sock', 'glove']);
    expect(menu.find((s) => s.slot === 'helmet')).toMatchObject({ label: 'Casque', count: 1 });
    expect(menu.find((s) => s.slot === 'glasses')).toMatchObject({ label: 'Lunettes', count: 1 });
    expect(menuSlots([], 'run').map((s) => s.slot)).toEqual(['jersey', 'shorts', 'helmet', 'glasses', 'shoe', 'sock']);
  });

  it('chaque emplacement réuni a son entrée ; les autres sont la leur', () => {
    expect((['helmet', 'helmetmodel', 'glasses', 'lens', 'shoe'] as const).map(menuSlotOf)).toEqual(['helmet', 'helmet', 'glasses', 'glasses', 'shoe']);
  });

  it('le sous-menu : Couleur et Modèle pour le casque, Modèle et Verres pour les lunettes, celui qu’on regarde enfoncé', () => {
    expect(subSlots('helmetmodel', 'bike')).toEqual([{ slot: 'helmet', label: 'Couleur', pressed: false }, { slot: 'helmetmodel', label: 'Modèle', pressed: true }]);
    expect(subSlots('glasses', 'run').map((s) => [s.slot, s.label, s.pressed])).toEqual([['glasses', 'Modèle', true], ['lens', 'Verres', false]]);
  });

  it('pas de sous-menu pour la casquette (une seule partie) ni pour un autre emplacement', () => {
    expect(subSlots('helmet', 'run')).toEqual([]);
    expect(subSlots('jersey', 'bike')).toEqual([]);
  });
});

describe('le bouton d’achat (garage et « Ta tenue »)', () => {
  const [, wheels] = SHOP_PIECES;
  it('parle la langue de la page : le bouton d’achat et les gouttes', () => {
    globalThis.__mmLang = {
      lang: 'en',
      dict: { 'Acheter · {drops}': 'Buy · {drops}', 'Confirmer l’achat': 'Confirm purchase', 'Il manque {drops}': '{drops} more needed', '{n} goutte': '{n} drop', '{n} gouttes': '{n} drops' },
    };
    try {
      expect(buyButton(wheels!, 800, false).label).toBe('Buy · 800 drops');
      expect(buyButton(wheels!, 800, true).label).toBe('Confirm purchase');
      expect(buyButton(wheels!, 799, false).label).toBe('1 drop more needed');
    } finally {
      globalThis.__mmLang = undefined;
    }
  });

  it('« Acheter », puis « Confirmer l’achat », ou ce qui manque', () => {
    expect(buyButton(wheels!, 800, false)).toEqual({ id: 'roues-carbone', label: 'Acheter · 800 gouttes', enabled: true });
    expect(buyButton(wheels!, 800, true)).toEqual({ id: 'roues-carbone', label: 'Confirmer l’achat', enabled: true });
    expect(buyButton(wheels!, 799, true)).toEqual({ id: 'roues-carbone', label: 'Il manque 1 goutte', enabled: false });
  });
});

describe('La Classique au vestiaire', () => {
  it('se montre par un vélo dessiné à la couleur de son cadre, différent du vélo de triathlon', () => {
    const drawing = (id: string) => {
      const swatch = swatchOf(pieceById(id)!);
      expect(swatch, id).toMatch(/^url\("data:image\/svg\+xml,/);
      return decodeURIComponent(swatch.split('"')[1]!);
    };
    const classic = drawing('velo-classique');
    expect(classic).toContain('#8f1d24');
    const path = (svg: string) => /<path d="([^"]+)"/.exec(svg)![1];
    expect(path(classic)).not.toBe(path(drawing('velo-triathlon')));
  });
});
