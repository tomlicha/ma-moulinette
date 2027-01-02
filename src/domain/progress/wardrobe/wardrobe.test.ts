import { describe, expect, it } from 'vitest';
import { pieceById, PIECES, RECORD_CHOICE, RECORD_PIECE, RECORD_SLOT, RUN_SLOTS, SLOTS, slotsOf, sportFor } from './pieces';
import { choose, EMPTY_WARDROBE, kitsOf, offerAt, outfitOf, ownedPieces, paintsOf, pendingLevels, tryOn, trySlot, wear, wearingOnSegment, withRecordJersey } from './wardrobe';

describe('catalogue des pièces', () => {
  it('a des identifiants uniques et des emplacements connus', () => {
    expect(new Set(PIECES.map((p) => p.id)).size).toBe(PIECES.length);
    expect(PIECES.every((p) => SLOTS.includes(p.slot))).toBe(true);
  });

  it('propose encore trois pièces à chaque niveau jusqu’au cinquantième', () => {
    let w = EMPTY_WARDROBE;
    for (const n of pendingLevels(EMPTY_WARDROBE, 50)) {
      const offer = offerAt(w, n);
      expect(offer, `niveau ${n}`).toHaveLength(3);
      expect(offer.every((p) => p.from === (n % 5 === 0 ? 'milestone' : 'level'))).toBe(true);
      w = choose(w, n, 50, offer[2]!.id, 'bike');
    }
  });
});

describe('choisir et porter', () => {
  it('n’a rien à choisir au niveau 1, puis un choix par niveau', () => {
    expect(pendingLevels(EMPTY_WARDROBE, 1)).toEqual([]);
    expect(pendingLevels(EMPTY_WARDROBE, 4)).toEqual([2, 3, 4]);
  });

  it('porte la pièce prise et repropose les deux autres', () => {
    const first = offerAt(EMPTY_WARDROBE, 2);
    const w = choose(EMPTY_WARDROBE, 2, 3, first[1]!.id, 'bike');
    expect(w.outfit[first[1]!.slot]).toBe(first[1]!.id);
    expect(offerAt(w, 3).map((p) => p.id)).toEqual(expect.arrayContaining([first[0]!.id, first[2]!.id]));
  });

  it('refuse un niveau pas atteint ou déjà choisi, et une pièce non proposée', () => {
    const id = offerAt(EMPTY_WARDROBE, 2)[0]!.id;
    expect(choose(EMPTY_WARDROBE, 2, 1, id, 'bike')).toBe(EMPTY_WARDROBE);
    expect(choose(EMPTY_WARDROBE, 2, 2, 'cadre-or', 'bike')).toBe(EMPTY_WARDROBE);
    const w = choose(EMPTY_WARDROBE, 2, 2, id, 'bike');
    expect(choose(w, 2, 2, offerAt(w, 2)[0]!.id, 'bike')).toBe(w);
  });

  it('ne porte que ce qu’on possède, à son emplacement', () => {
    expect(wear(EMPTY_WARDROBE, [], 'frame', 'cadre-or', 'bike')).toBe(EMPTY_WARDROBE);
    expect(wear(EMPTY_WARDROBE, ['cadre-or'], 'helmet', 'cadre-or', 'bike')).toBe(EMPTY_WARDROBE);
    const w = wear(EMPTY_WARDROBE, ['cadre-or'], 'frame', 'cadre-or', 'bike');
    expect(w.outfit.frame).toBe('cadre-or');
    expect(wear(w, [], 'frame', undefined, 'bike').outfit.frame).toBeUndefined();
    expect(ownedPieces(w, ['cadre-or']).filter((p) => p.slot === 'frame').map((p) => p.id)).toEqual(['cadre-or']);
  });

  it('donne d’office une paire de gants gris, jamais proposée à un niveau', () => {
    expect(ownedPieces(EMPTY_WARDROBE, []).map((p) => p.id)).toEqual(['gants-gris', 'cuissard-blanc', 'chaussettes-vertes', 'combinaison-dynamos', 'sans-lunettes', 'casque-grimpeur', 'casque-chrono', 'casque-ecran', 'casque-boudins', 'casque-80', 'casque-1989', 'cuir-marron', 'velo-triathlon']);
    for (let n = 2; n <= 60; n++) expect(offerAt(EMPTY_WARDROBE, n).map((p) => p.id)).not.toContain('gants-gris');
    const w = wear(EMPTY_WARDROBE, [], 'glove', 'gants-gris', 'bike');
    expect(w.outfit.glove).toBe('gants-gris');
    expect(paintsOf(w.outfit).glove?.color).toBe(0xd4d7dc);
  });

  it('peint la tenue, un cuissard passant sur celui d’une tenue complète', () => {
    const paints = paintsOf({ jersey: 'tenue-brique', shorts: 'shorts-sable' });
    expect(paints.jersey?.color).toBe(0xb5523b);
    expect(paints.shorts?.color).toBe(0xd9b88a);
    expect(paintsOf({})).toEqual({});
    expect(paintsOf({ frame: 'disparue' })).toEqual({});
  });
});

describe('une tenue par sport', () => {
  it('à pied, sept emplacements dans l’ordre du catalogue ; à vélo, tous', () => {
    expect(slotsOf('run')).toEqual(['jersey', 'shorts', 'helmet', 'glasses', 'lens', 'shoe', 'sock']);
    expect(RUN_SLOTS).toEqual(slotsOf('run'));
    expect(slotsOf('bike')).toEqual(SLOTS);
  });

  it('un emplacement de vélo seul se porte dans la tenue du vélo, même en course', () => {
    expect(sportFor('jersey', 'run')).toBe('run');
    expect(sportFor('frame', 'run')).toBe('bike');
    expect(sportFor('frame', 'bike')).toBe('bike');
  });

  it('porte un maillot dans la tenue du sport demandé, sans toucher à l’autre', () => {
    const run = wear(EMPTY_WARDROBE, ['jersey-corail'], 'jersey', 'jersey-corail', 'run');
    expect(run.runOutfit?.jersey).toBe('jersey-corail');
    expect(run.outfit.jersey).toBeUndefined();
    const bike = wear(EMPTY_WARDROBE, ['jersey-corail'], 'jersey', 'jersey-corail', 'bike');
    expect(bike.outfit.jersey).toBe('jersey-corail');
    expect(bike.runOutfit).toBeUndefined();
  });

  it('porte un cadre gagné en mode course dans la tenue du vélo', () => {
    const w = wear(EMPTY_WARDROBE, ['cadre-or'], 'frame', 'cadre-or', 'run');
    expect(w.outfit.frame).toBe('cadre-or');
    expect(w.runOutfit).toBeUndefined();
  });

  it('retire un emplacement de la seule tenue du sport', () => {
    let w = wear(EMPTY_WARDROBE, ['jersey-corail'], 'jersey', 'jersey-corail', 'bike');
    w = wear(w, ['jersey-corail'], 'jersey', 'jersey-corail', 'run');
    const cleared = wear(w, ['jersey-corail'], 'jersey', undefined, 'run');
    expect(cleared.runOutfit?.jersey).toBeUndefined();
    expect(cleared.outfit.jersey).toBe('jersey-corail');
  });

  it('une pièce de niveau prise en course habille le coureur ; un cadre, le vélo', () => {
    const [jersey, , frame] = offerAt(EMPTY_WARDROBE, 2);
    const a = choose(EMPTY_WARDROBE, 2, 2, jersey!.id, 'run');
    expect(a.runOutfit?.jersey).toBe(jersey!.id);
    expect(a.outfit.jersey).toBeUndefined();
    expect(a.choices[2]).toBe(jersey!.id);
    const b = choose(EMPTY_WARDROBE, 2, 2, frame!.id, 'run');
    expect(b.outfit.frame).toBe(frame!.id);
    expect(b.runOutfit).toBeUndefined();
  });

  it('lit la tenue d’un sport, vide sans tenue de course gardée', () => {
    expect(outfitOf({ choices: {}, outfit: { jersey: 'a' } }, 'run')).toEqual({});
    expect(outfitOf({ choices: {}, outfit: { jersey: 'a' }, runOutfit: { jersey: 'b' } }, 'run')).toEqual({ jersey: 'b' });
    expect(outfitOf({ choices: {}, outfit: { jersey: 'a' } }, 'bike')).toEqual({ jersey: 'a' });
  });
});

describe('les deux tenues peintes', () => {
  it('peint le cycliste et le coureur chacun avec sa tenue', () => {
    const w = { choices: {}, outfit: { jersey: 'jersey-corail' }, runOutfit: { jersey: 'jersey-azur', shoe: 'shoe-ocre' } };
    const { bike, run } = kitsOf(w);
    expect(bike.jersey?.color).toBe(0xff6b5a);
    expect(bike.shoe).toBeUndefined();
    expect(run.jersey?.color).toBe(0x2f9bff);
    expect(run.shoe?.color).toBe(0xf0a830);
  });

  it('laisse le coureur à ses couleurs d’origine sans tenue de course', () => {
    expect(kitsOf({ choices: {}, outfit: { jersey: 'jersey-corail' } }).run).toEqual({});
  });
});

describe('lunettes', () => {
  it('ont leur emplacement juste avant les verres, au vélo et en course', () => {
    expect(SLOTS.indexOf('glasses')).toBe(SLOTS.indexOf('lens') - 1);
    expect(slotsOf('run')).toContain('glasses');
  });

  it('« Sans lunettes » est donnée à tous', () => {
    expect(ownedPieces(EMPTY_WARDROBE, []).map((p) => p.id)).toContain('sans-lunettes');
  });

  it('passent leur forme dans les couleurs de la tenue', () => {
    expect(paintsOf({ glasses: 'sans-lunettes' }).glasses).toBe('none');
    expect(paintsOf({ glasses: 'lunettes-demi-cerclees' }).glasses).toBe('half');
    expect(paintsOf({ glasses: 'lunettes-rondes' }).glasses).toBe('round');
  });

  it('sans choix ou avec un id inconnu, gardent le grand écran d’origine', () => {
    expect(paintsOf({}).glasses).toBeUndefined();
    expect(paintsOf({ glasses: 'lunettes-inconnues' }).glasses).toBeUndefined();
  });

  it('demi-cerclées aux niveaux, rondes aux niveaux multiples de cinq', () => {
    expect(pieceById('lunettes-demi-cerclees')?.from).toBe('level');
    expect(pieceById('lunettes-rondes')?.from).toBe('milestone');
  });

  it('chaque sport porte les siennes', () => {
    const k = kitsOf({ choices: {}, outfit: {}, runOutfit: { glasses: 'sans-lunettes' } });
    expect(k.run.glasses).toBe('none');
    expect(k.bike.glasses).toBeUndefined();
  });

  it('le maillot vert et blanc porte son écusson, et lui seul', () => {
    expect(paintsOf({ jersey: 'tenue-vert-blanc' }).logo).toBe('crest');
    expect(paintsOf({ jersey: 'jersey-corail' }).logo).toBeUndefined();
    expect(paintsOf({}).logo).toBeUndefined();
  });
});

describe('essayer', () => {
  it('tryOn porte une pièce qu’on n’a pas encore, dans la tenue du bon sport', () => {
    const frame = PIECES.find((p) => p.slot === 'frame' && p.from !== 'base')!;
    const jersey = PIECES.find((p) => p.slot === 'jersey' && p.from !== 'base')!;
    expect(ownedPieces(EMPTY_WARDROBE, []).some((p) => p.id === frame.id)).toBe(false);
    const tried = tryOn(EMPTY_WARDROBE, frame.id, 'run');
    expect(outfitOf(tried, 'bike').frame).toBe(frame.id); // le cadre ne va qu'au vélo
    expect(tried.choices).toEqual(EMPTY_WARDROBE.choices); // rien de choisi
    expect(outfitOf(tryOn(EMPTY_WARDROBE, jersey.id, 'run'), 'run').jersey).toBe(jersey.id);
  });

  it('une pièce inconnue ne change rien', () => {
    expect(tryOn(EMPTY_WARDROBE, 'nulle-part', 'bike')).toBe(EMPTY_WARDROBE);
  });
});

describe('la tenue d’une case', () => {
  it('trySlot met une pièce ou l’origine à un emplacement, sans rien enregistrer', () => {
    const worn = { ...EMPTY_WARDROBE, outfit: { jersey: 'tenue-vert-blanc', glove: 'gants-gris' } };
    expect(outfitOf(trySlot(worn, 'jersey', undefined, 'bike'), 'bike')).toEqual({ glove: 'gants-gris' });
    expect(outfitOf(trySlot(worn, 'jersey', 'jersey-corail', 'bike'), 'bike').jersey).toBe('jersey-corail');
    expect(outfitOf(trySlot(worn, 'frame', 'frame-chrome', 'run'), 'bike').frame).toBe('frame-chrome');
    expect(trySlot(worn, 'jersey', 'cadre-mars', 'bike')).toBe(worn); // pas la pièce de cet emplacement
  });

  it('la combinaison de triathlon habille haut et cuissard et porte son impression ; elle n’est à personne par défaut', () => {
    expect(ownedPieces(EMPTY_WARDROBE, []).map((p) => p.id)).not.toContain('combinaison-france');
    expect(ownedPieces(EMPTY_WARDROBE, ['combinaison-france']).map((p) => p.id)).toContain('combinaison-france');
    const paints = paintsOf({ jersey: 'combinaison-france' });
    expect(paints.logo).toBe('tri-france');
    expect(paints.jersey).toBeDefined();
    expect(paints.shorts).toBeDefined();
  });

  it('la combinaison Dynamos : haut violet, cuissard noir, impression Dynamos ; donnée à tous dès le départ, une seule fois', () => {
    expect(ownedPieces(EMPTY_WARDROBE, []).map((p) => p.id)).toContain('combinaison-dynamos');
    expect(ownedPieces(EMPTY_WARDROBE, ['combinaison-dynamos']).filter((p) => p.id === 'combinaison-dynamos')).toHaveLength(1);
    const paints = paintsOf({ jersey: 'combinaison-dynamos' });
    expect(paints.logo).toBe('tri-dynamos');
    expect(paints.jersey).toBeDefined();
    expect(paints.shorts?.color).toBe(0x0d0b12);
    expect(paints.shortsBand).toBeDefined();
  });
});

describe('le vélo de triathlon et ses options', () => {
  const owned = ['roue-batons', 'roue-pleine', 'bidon-avant', 'bidon-selle'];

  it('le vélo est donné à tous ; les roues et les bidons se gagnent aux paliers, les roues d’abord, dès le niveau 5', () => {
    expect(ownedPieces(EMPTY_WARDROBE, []).map((p) => p.id)).toContain('velo-triathlon');
    for (const id of owned) expect(ownedPieces(EMPTY_WARDROBE, []).map((p) => p.id)).not.toContain(id);
    expect(offerAt(EMPTY_WARDROBE, 5).map((p) => p.id)).toEqual(['frame-chrome', 'roue-batons', 'roue-pleine']);
    const chosen = choose(EMPTY_WARDROBE, 5, 5, 'frame-chrome', 'bike');
    expect(offerAt(chosen, 10).map((p) => p.id)).toEqual(['roue-batons', 'roue-pleine', 'bidon-avant']);
    // Prises l'une après l'autre : les deux roues et les deux bidons finissent tous dans le vestiaire.
    let all = chosen;
    for (const level of [10, 15, 20, 25]) all = choose(all, level, level, offerAt(all, level)[0]!.id, 'bike');
    expect(ownedPieces(all, []).map((p) => p.id)).toEqual(expect.arrayContaining(owned));
  });

  it('sans rien choisir, on roule sur le vélo de route ; celui de triathlon vient sans option, sur ses roues à rayons', () => {
    expect(paintsOf(EMPTY_WARDROBE.outfit)).toEqual({});
    const tri = wear(EMPTY_WARDROBE, [], 'bike', 'velo-triathlon', 'bike');
    expect(paintsOf(tri.outfit)).toEqual({ bike: 'tri' });
  });

  it('porter une option enfourche le vélo de triathlon', () => {
    const w = wear(EMPTY_WARDROBE, owned, 'wheel', 'roue-pleine', 'bike');
    expect(w.outfit).toEqual({ wheel: 'roue-pleine', bike: 'velo-triathlon' });
    expect(paintsOf(w.outfit)).toEqual({ bike: 'tri', disc: true });
    const front = wear(EMPTY_WARDROBE, owned, 'frontwheel', 'roue-batons', 'bike');
    expect(paintsOf(front.outfit)).toEqual({ bike: 'tri', batons: true });
  });

  it('la prendre à un niveau, ou l’essayer, aussi', () => {
    const w = choose(EMPTY_WARDROBE, 5, 5, 'roue-batons', 'run');
    expect(w.outfit).toEqual({ frontwheel: 'roue-batons', bike: 'velo-triathlon' });
    expect(w.runOutfit).toBeUndefined();
    expect(paintsOf(tryOn(EMPTY_WARDROBE, 'roue-pleine', 'bike').outfit)).toEqual({ bike: 'tri', disc: true });
  });

  it('quitter le vélo de triathlon range ce qui ne va que sur lui', () => {
    let w = wear(EMPTY_WARDROBE, owned, 'wheel', 'roue-pleine', 'bike');
    w = wear(w, owned, 'rearbottle', 'bidon-selle', 'bike');
    w = wear(w, owned, 'frontbottle', 'bidon-avant', 'bike');
    expect(paintsOf(w.outfit)).toEqual({ bike: 'tri', disc: true, frontBottle: true, rearBottle: true });
    w = wear(w, owned, 'frame', undefined, 'bike');
    expect(Object.keys(w.outfit).sort()).toEqual(['bike', 'frontbottle', 'rearbottle', 'wheel']);
    expect(wear(w, owned, 'bike', undefined, 'bike').outfit).toEqual({});
    expect(trySlot(w, 'bike', undefined, 'bike').outfit).toEqual({});
  });

  it('retirer une option garde le vélo', () => {
    const w = wear(EMPTY_WARDROBE, owned, 'wheel', 'roue-pleine', 'bike');
    expect(wear(w, owned, 'wheel', undefined, 'bike').outfit).toEqual({ bike: 'velo-triathlon' });
  });
});

describe('les modèles de casque', () => {
  it('le grimpeur est donné à tous ; le porter change la forme, pas la couleur', () => {
    const w = wear(EMPTY_WARDROBE, [], 'helmetmodel', 'casque-grimpeur', 'bike');
    expect(paintsOf(w.outfit)).toEqual({ helmetModel: 'climb' });
  });

  it('le chrono est donné à tous et se porte sur le vélo de triathlon : le mettre enfourche, quitter le vélo le range', () => {
    const w = wear(EMPTY_WARDROBE, [], 'helmetmodel', 'casque-chrono', 'bike');
    expect(w.outfit).toEqual({ helmetmodel: 'casque-chrono', bike: 'velo-triathlon' });
    expect(paintsOf(w.outfit)).toEqual({ helmetModel: 'chrono', bike: 'tri' });
    expect(wear(w, [], 'bike', undefined, 'bike').outfit).toEqual({});
    expect(wear(w, [], 'helmetmodel', 'casque-grimpeur', 'bike').outfit).toEqual({ helmetmodel: 'casque-grimpeur', bike: 'velo-triathlon' });
  });

  it('sans choix, l’aéro d’origine ; la course à pied garde sa casquette', () => {
    expect(paintsOf(EMPTY_WARDROBE.outfit).helmetModel).toBeUndefined();
    expect(slotsOf('run')).not.toContain('helmetmodel');
    expect(wear(EMPTY_WARDROBE, [], 'helmetmodel', 'casque-grimpeur', 'run').outfit.helmetmodel).toBe('casque-grimpeur');
  });
});

describe('les maillots des records', () => {
  const vertBlanc = { jersey: 'tenue-vert-blanc', shorts: 'cuissard-blanc' };
  /** La même, quand on a choisi de porter son maillot de record. */
  const choisi = { ...vertBlanc, [RECORD_CHOICE]: 'on' };

  it('ne se choisissent pas au vestiaire et ne se mettent pas à la place d’un maillot', () => {
    for (const id of Object.values(RECORD_PIECE)) {
      expect(pieceById(id), id).toBeUndefined();
      expect(PIECES.some((p) => p.id === id), id).toBe(false);
      expect(paintsOf({ jersey: id }), id).toEqual({});
    }
  });

  it('sans record, la tenue est la même', () => {
    expect(withRecordJersey(vertBlanc, undefined)).toBe(vertBlanc);
  });

  it('à pois : un haut blanc aux pois rouges, sans l’écusson du maillot choisi', () => {
    const worn = paintsOf(withRecordJersey(choisi, 'polka'));
    expect([worn.jersey?.color, worn.jerseyAlt?.color, worn.jerseyAccent?.color, worn.dots]).toEqual([0xffffff, 0xffffff, 0xffffff, 0xff0019]);
    expect(worn.logo).toBeUndefined();
    expect(worn.shorts?.color).toBe(0xf4f6f2);
  });

  it('vert : uni, sans pois ni écusson', () => {
    const worn = paintsOf(withRecordJersey(choisi, 'green'));
    expect([worn.jersey?.color, worn.jerseyAlt?.color, worn.jerseyAccent?.color]).toEqual([0x15a04a, 0x15a04a, 0x15a04a]);
    expect(worn.dots).toBeUndefined();
    expect(worn.logo).toBeUndefined();
  });

  it('sur une combinaison, remplace le haut et garde le bas', () => {
    const suit = paintsOf({ jersey: 'combinaison-dynamos' });
    const worn = paintsOf(withRecordJersey({ jersey: 'combinaison-dynamos', [RECORD_CHOICE]: 'on' }, 'green'));
    expect(worn.jersey?.color).toBe(0x15a04a);
    expect([worn.shorts, worn.shortsBand]).toEqual([suit.shorts, suit.shortsBand]);
    expect(worn.logo).toBeUndefined();
  });

  it('se retire : une tenue sans record ne garde pas l’ancien', () => {
    expect(withRecordJersey(withRecordJersey(choisi, 'polka'), undefined)).toEqual(choisi);
    expect(RECORD_SLOT in withRecordJersey(withRecordJersey(choisi, 'polka'), undefined)).toBe(false);
  });

  it('habille le cycliste, jamais le coureur à pied', () => {
    const kits = kitsOf({ choices: {}, outfit: choisi, runOutfit: { jersey: 'tenue-vert-blanc' } }, 'green');
    expect(kits.bike.jersey?.color).toBe(0x15a04a);
    expect(kits.run.jersey?.color).toBe(0x0a8a3c);
  });
});

describe('porter ou non son maillot de record', () => {
  const tenue = { choices: {}, outfit: { jersey: 'tenue-vert-blanc' } };

  it('sans l’avoir choisi, on garde sa tenue même en détenant un record', () => {
    expect(kitsOf(tenue, 'green').bike).toEqual(paintsOf(tenue.outfit));
  });

  it('choisi au vestiaire, il se pose ; un autre maillot, ou l’origine, le range', () => {
    const porte = wear(tenue, [], 'jersey', RECORD_PIECE.green, 'bike');
    expect(porte.outfit).toEqual({ jersey: 'tenue-vert-blanc', [RECORD_CHOICE]: 'on' });
    expect(kitsOf(porte, 'green').bike.jersey?.color).toBe(0x15a04a);
    expect(wear(porte, [], 'jersey', undefined, 'bike').outfit).toEqual({});
    expect(wear(porte, ['jersey-corail'], 'jersey', 'jersey-corail', 'bike').outfit).toEqual({ jersey: 'jersey-corail' });
    expect(wear(porte, [], 'glove', 'gants-gris', 'bike').outfit[RECORD_CHOICE as 'glove']).toBe('on');
  });

  it('à pied, il ne se choisit pas', () => {
    expect(wear(tenue, [], 'jersey', RECORD_PIECE.polka, 'run')).toBe(tenue);
  });
});

describe('le maillot le temps d’un segment', () => {
  const tenue = { choices: {}, outfit: { jersey: 'jersey-corail' } };

  it('se pose même sans l’avoir choisi, celui du segment, sans rien retenir', () => {
    expect(kitsOf(tenue, undefined, 'polka').bike.dots).toBeDefined();
    expect(kitsOf(tenue, 'green', 'polka').bike.dots).toBeDefined();
    expect(kitsOf(tenue, 'green').bike).toEqual(paintsOf(tenue.outfit));
    expect(tenue.outfit).toEqual({ jersey: 'jersey-corail' });
  });

  it('chez les autres, la tenue annoncée l’emporte sur le maillot que dit la salle', () => {
    const dit = wearingOnSegment(tenue, 'polka').outfit;
    expect(paintsOf(withRecordJersey(dit, 'green')).dots).toBeDefined();
    expect(paintsOf(withRecordJersey(dit, undefined)).jersey?.color).toBe(0xff6b5a);
  });
});

describe('le triathlon garde ses roues', () => {
  const shop = { ...EMPTY_WARDROBE, bought: { 'roues-carbone': 800, 'velo-classique': 1500 } };
  const put = (w: typeof shop, slot: Parameters<typeof wear>[2], id: string) => wear(w, ['roue-batons'], slot, id, 'bike') as typeof shop;
  const wheels = put(shop, 'wheels', 'roues-carbone');

  it('porter le vélo de triathlon, ou une de ses options, range les roues', () => {
    expect(put(wheels, 'bike', 'velo-triathlon').outfit.wheels).toBeUndefined();
    const batons = put(wheels, 'frontwheel', 'roue-batons').outfit;
    expect([batons.bike, batons.frontwheel, batons.wheels]).toEqual(['velo-triathlon', 'roue-batons', undefined]);
  });

  it('porter les roues sur le triathlon le range avec ses options', () => {
    const out = put(put(shop, 'frontwheel', 'roue-batons'), 'wheels', 'roues-carbone').outfit;
    expect([out.bike, out.frontwheel, out.wheels]).toEqual([undefined, undefined, 'roues-carbone']);
  });

  it('passer du triathlon à La Classique range aussi les options, et garde les roues', () => {
    const out = put(put(shop, 'frontwheel', 'roue-batons'), 'bike', 'velo-classique').outfit;
    expect([out.bike, out.frontwheel]).toEqual(['velo-classique', undefined]);
    expect(put(wheels, 'bike', 'velo-classique').outfit.wheels).toBe('roues-carbone');
  });
});

describe('motif des chaussettes', () => {
  it('celui de la case suit la tenue jusqu’au personnage', () => {
    expect(paintsOf({ sock: 'chaussettes-erable' }).sockDesign).toBe('band');
    expect(paintsOf({ sock: 'chaussettes-vertes' }).sockDesign).toBe('aero');
    // Le nom à la verticale est le motif de qui n'a rien choisi.
    expect(paintsOf({}).sockDesign).toBeUndefined();
  });
});
