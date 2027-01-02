/**
 * Les pièces du vestiaire (docs/design/defis.md) : couleurs et finitions, rien qui avantage la physique. Les zones
 * peintes portent les noms du contrat des modèles 3D (`render/core/asset-contract.ts`), ce qu'un test compare. Un id ne
 * change jamais : il est gardé avec la tenue.
 */

import { tr } from '../../../shared/i18n/tr';
import type { BikeModel, WheelModel } from './bike-model';
import type { Glasses } from './glasses';
import type { HelmetModel } from './helmet-model';
import type { SockDesign } from './sock-design';
import type { JerseyKind } from '../../segments/jerseys';
import { RECORD_CHOICE } from './saved';

/**
 * Le maillot d'abord : une tenue complète est peinte avant les pièces qui la recouvrent (`paintsOf`). Ces noms sont gardés
 * et échangés avec le compte : minuscules, chiffres et tirets seulement, sinon `saved.ts` refuse tout le vestiaire.
 */
export const SLOTS = ['jersey', 'shorts', 'helmet', 'helmetmodel', 'leather', 'glasses', 'lens', 'shoe', 'sock', 'glove', 'bike', 'frame', 'tape', 'saddle', 'tyre', 'wheels', 'frontwheel', 'wheel', 'frontbottle', 'rearbottle'] as const;
export type Slot = (typeof SLOTS)[number];

/** Le sport dont on porte la tenue : le vélo a tous les emplacements, la course à pied seulement ses vêtements (mains nues, pas de vélo). */
export type WardrobeSport = 'bike' | 'run';
export const RUN_SLOTS: readonly Slot[] = ['jersey', 'shorts', 'helmet', 'glasses', 'lens', 'shoe', 'sock'];

/** Les pièces du vélo (les autres emplacements habillent le personnage). */
export const BIKE_PARTS: readonly Slot[] = ['bike', 'frame', 'tape', 'saddle', 'tyre', 'wheels', 'frontwheel', 'wheel', 'frontbottle', 'rearbottle'];

export const slotsOf = (sport: WardrobeSport): readonly Slot[] => (sport === 'run' ? RUN_SLOTS : SLOTS);

/** Dans la tenue de quel sport se porte une pièce : celle du sport en cours si l'emplacement y existe, sinon celle du vélo. */
export const sportFor = (slot: Slot, sport: WardrobeSport): WardrobeSport => (slotsOf(sport).includes(slot) ? sport : 'bike');

export type PaintZone = 'jersey' | 'jerseyAlt' | 'jerseyAccent' | 'shorts' | 'shortsBand' | 'sock' | 'shoe' | 'glove' | 'helmet' | 'helmetAlt' | 'lens' | 'frame' | 'frameAlt' | 'tape' | 'saddle' | 'rubber' | 'leather';

export interface Paint {
  color: number;
  roughness?: number;
  metalness?: number;
}

/** Les couleurs que peint une pièce, zone par zone. */
export type ZonePaints = Partial<Record<PaintZone, Paint>>;

/**
 * Un dessin imprimé sur le maillot : l'écusson posé sur la poitrine (`src/assets/logos/`), ou une combinaison de
 * triathlon aux couleurs de la France (hexagones, manches au pinceau, logo, nom du cycliste dans le dos), ou celle du
 * club Dynamos (dégradé violet et orange, nom du club sur la poitrine, dans le dos et sur les cuisses).
 */
export type Logo = 'crest' | 'tri-france' | 'tri-dynamos';

/** La forme que donne une pièce : un modèle de casque, de lunettes ou de vélo, une roue à bâtons ou pleine, un bidon de plus. */
export interface Shape {
  glasses?: Glasses;
  helmetModel?: HelmetModel;
  /** Absent : le nom à la verticale. */
  sockDesign?: SockDesign;
  bike?: BikeModel;
  wheels?: WheelModel;
  batons?: boolean;
  disc?: boolean;
  rearBottle?: boolean;
  frontBottle?: boolean;
}

/** Ce qu'une tenue donne au personnage : ses couleurs, et le modèle de lunettes porté (absent : le grand écran d'origine). */
export type Paints = ZonePaints & Shape & { logo?: Logo; /** La couleur des pois du maillot. */ dots?: number };

export interface Piece {
  id: string;
  slot: Slot;
  name: string;
  /** Au choix à un niveau, au choix à un niveau multiple de cinq, donnée par un défi, donnée à tous dès le départ, réservée à certains comptes (colonne `users.pieces`, en base), ou à acheter avec des gouttes. */
  from: 'level' | 'milestone' | 'challenge' | 'base' | 'invitation' | 'shop';
  /** Pour une pièce à vendre : son prix, en gouttes (domain/progress/credits/). */
  price?: number;
  paint: ZonePaints;
  /** Pour une pièce de forme (lunettes, vélo et ses options) : ce qu'elle change sur le personnage. */
  shape?: Shape;
  /** Pour un maillot : l'écusson qu'il porte sur la poitrine. */
  logo?: Logo;
  /** La pièce qu'il faut porter avec elle (une roue pleine va sur le vélo de triathlon) : la porter la met, la quitter range celle-ci. */
  needs?: string;
}

/** Les emplacements dont les pièces de niveau sont des couleurs ; le modèle de casque, le vélo et ses options n'en ont pas. */
type ColourSlot = Exclude<Slot, 'helmetmodel' | 'leather' | 'bike' | 'wheels' | 'frontwheel' | 'wheel' | 'frontbottle' | 'rearbottle'>;

/** Zone peinte par les pièces de couleur d'un emplacement ; les lunettes n'ont que des pièces de forme (`glasses`). */
const ZONE: Record<ColourSlot, PaintZone> = { jersey: 'jersey', shorts: 'shorts', helmet: 'helmet', glasses: 'lens', lens: 'lens', shoe: 'shoe', sock: 'sock', glove: 'glove', frame: 'frame', tape: 'tape', saddle: 'saddle', tyre: 'rubber' };
/** Le nom d'une pièce de couleur : la place de la couleur dépend de la langue (« Maillot corail », « Coral jersey »). */
const NAMED: Record<ColourSlot, (colour: string) => string> = {
  jersey: (colour) => tr('Maillot {colour}', { colour }),
  shorts: (colour) => tr('Cuissard {colour}', { colour }),
  helmet: (colour) => tr('Casque {colour}', { colour }),
  glasses: (colour) => tr('Lunettes {colour}', { colour }),
  lens: (colour) => tr('Verres {colour}', { colour }),
  shoe: (colour) => tr('Chaussures {colour}', { colour }),
  sock: (colour) => tr('Chaussettes {colour}', { colour }),
  glove: (colour) => tr('Gants {colour}', { colour }),
  frame: (colour) => tr('Cadre {colour}', { colour }),
  tape: (colour) => tr('Guidoline {colour}', { colour }),
  saddle: (colour) => tr('Selle {colour}', { colour }),
  tyre: (colour) => tr('Pneus {colour}', { colour }),
};
const capitalised = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Noms de couleur tirés d'une chose : ils ne s'accordent pas (« Chaussures crème », « Gants framboise »). */
const COLORS = {
  corail: [tr('corail'), 0xff6b5a],
  soleil: [tr('soleil'), 0xffc93c],
  azur: [tr('azur'), 0x2f9bff],
  prairie: [tr('prairie'), 0x4cc35a],
  framboise: [tr('framboise'), 0xe8427a],
  lavande: [tr('lavande'), 0x9b7bff],
  creme: [tr('crème'), 0xfff1d6],
  ocre: [tr('ocre'), 0xf0a830],
  encre: [tr('encre'), 0x1d2a4a],
  brique: [tr('brique'), 0xc4553a],
  sable: [tr('sable'), 0xd9b88a],
} as const;
type Color = keyof typeof COLORS;

const piece = (slot: ColourSlot, color: Color): Piece => ({ id: `${slot}-${color}`, slot, name: capitalised(NAMED[slot](COLORS[color][0])), from: 'level', paint: { [ZONE[slot]]: { color: COLORS[color][1] } } });

/** Dans l'ordre où elles sont proposées : trois voisines habillent trois endroits différents. */
const LEVEL: [ColourSlot, Color][] = [
  ['jersey', 'corail'], ['sock', 'soleil'], ['frame', 'azur'],
  ['helmet', 'creme'], ['shorts', 'encre'], ['shoe', 'ocre'],
  ['glove', 'framboise'], ['tape', 'soleil'], ['jersey', 'azur'],
  ['lens', 'lavande'], ['frame', 'corail'], ['sock', 'prairie'],
  ['saddle', 'creme'], ['helmet', 'corail'], ['tyre', 'sable'],
  ['jersey', 'soleil'], ['shoe', 'azur'], ['tape', 'creme'],
  ['frame', 'creme'], ['glove', 'soleil'], ['shorts', 'brique'],
  ['sock', 'framboise'], ['helmet', 'azur'], ['lens', 'prairie'],
  ['jersey', 'prairie'], ['saddle', 'ocre'], ['frame', 'framboise'],
  ['shoe', 'corail'], ['tape', 'azur'], ['helmet', 'soleil'],
  ['jersey', 'lavande'], ['tyre', 'brique'], ['glove', 'azur'],
  ['frame', 'ocre'], ['sock', 'creme'], ['shorts', 'sable'],
  ['helmet', 'prairie'], ['shoe', 'framboise'], ['jersey', 'creme'],
  ['frame', 'prairie'], ['tape', 'framboise'], ['lens', 'soleil'],
];

const metal = (color: number): Paint => ({ color, roughness: 0.18, metalness: 0.9 });
const mat = (color: number): Paint => ({ color, roughness: 0.85, metalness: 0 });
const special = (from: Piece['from'], id: string, slot: Slot, name: string, paint: ZonePaints): Piece => ({ id, slot, name, from, paint });
/** Une paire de lunettes : une forme, sans couleur à elle (le verre est l'emplacement « Verres »). */
const glasses = (from: Piece['from'], id: string, name: string, model: Glasses): Piece => ({ id, slot: 'glasses', name, from, paint: {}, shape: { glasses: model } });

/** Une option du vélo de triathlon : une forme, sans couleur à elle. */
const triOption = (id: string, slot: Slot, name: string, shape: Shape): Piece => ({ id, slot, name, from: 'milestone', paint: {}, shape, needs: 'velo-triathlon' });

const MILESTONE: Piece[] = [
  special('milestone', 'frame-chrome', 'frame', tr('Cadre chrome'), { frame: metal(0xe8ecf2) }),
  triOption('roue-batons', 'frontwheel', tr('Roue à bâtons'), { batons: true }),
  triOption('roue-pleine', 'wheel', tr('Roue pleine'), { disc: true }),
  triOption('bidon-avant', 'frontbottle', tr('Bidon aéro'), { frontBottle: true }),
  triOption('bidon-selle', 'rearbottle', tr('Bidon de selle'), { rearBottle: true }),
  special('milestone', 'helmet-cuivre', 'helmet', tr('Casque cuivre'), { helmet: metal(0xe0875a) }),
  special('milestone', 'lens-miroir-bleu', 'lens', tr('Verres bleu miroir'), { lens: metal(0x4fa8ff) }),
  glasses('milestone', 'lunettes-rondes', tr('Lunettes rondes'), 'round'),
  special('milestone', 'shoe-argent', 'shoe', tr('Chaussures argent'), { shoe: metal(0xd5d9e0) }),
  special('milestone', 'frame-noir-mat', 'frame', tr('Cadre noir mat'), { frame: mat(0x17181c) }),
  special('milestone', 'jersey-tricolore', 'jersey', tr('Maillot trois couleurs'), { jersey: { color: 0x2f6bff }, jerseyAlt: { color: 0xffffff }, jerseyAccent: { color: 0xff4d4d } }),
  special('milestone', 'helmet-rouge-metal', 'helmet', tr('Casque rouge métal'), { helmet: metal(0xd8283c) }),
  special('milestone', 'frame-emeraude', 'frame', tr('Cadre émeraude métal'), { frame: metal(0x1fbf8a) }),
  special('milestone', 'tape-or', 'tape', tr('Guidoline dorée'), { tape: metal(0xf2c14e) }),
  special('milestone', 'frame-violet-metal', 'frame', tr('Cadre violet métal'), { frame: metal(0x8e5cff) }),
  special('milestone', 'jersey-nuit-or', 'jersey', tr('Maillot nuit et or'), { jersey: { color: 0x14202e }, jerseyAccent: metal(0xf2c14e) }),
  special('milestone', 'shoe-or', 'shoe', tr('Chaussures dorées'), { shoe: metal(0xf2c14e) }),
];

const CHALLENGE: Piece[] = [
  special('challenge', 'chaussettes-erable', 'sock', tr('Chaussettes érable'), { sock: { color: 0xe8452c } }),
  special('challenge', 'chaussures-neige', 'shoe', tr('Chaussures blanc neige'), { shoe: { color: 0xffffff, roughness: 0.2 } }),
  special('challenge', 'verres-ambres', 'lens', tr('Verres ambrés'), { lens: metal(0xffb02e) }),
  special('challenge', 'casque-blanc-or', 'helmet', tr('Casque blanc et or'), { helmet: { color: 0xfffaf0, roughness: 0.2 }, helmetAlt: metal(0xf2c14e) }),
  special('challenge', 'cadre-mars', 'frame', tr('Cadre rouge de Mars'), { frame: { color: 0xb8402a, roughness: 0.7 }, frameAlt: { color: 0x5a1e14 } }),
  special('challenge', 'tenue-brique', 'jersey', tr('Tenue brique'), { jersey: { color: 0xb5523b }, jerseyAccent: { color: 0xf1e4d0 }, shorts: { color: 0x6e2f22 } }),
  special('challenge', 'chaussettes-edelweiss', 'sock', tr('Chaussettes edelweiss'), { sock: { color: 0xf3f6e8 } }),
  special('challenge', 'casque-chrome', 'helmet', tr('Casque chrome'), { helmet: metal(0xeef1f6) }),
  special('challenge', 'verres-arc-en-ciel', 'lens', tr('Verres arc-en-ciel'), { lens: { color: 0xff5fd2, roughness: 0.05, metalness: 1 } }),
  special('challenge', 'cadre-bleu-nuit', 'frame', tr('Cadre bleu nuit'), { frame: metal(0x24366e), frameAlt: { color: 0x0e1630 } }),
  special('challenge', 'cadre-sept-couleurs', 'frame', tr('Cadre aux sept couleurs'), { frame: metal(0xff4fa0), frameAlt: metal(0x28d0c0) }),
  special('challenge', 'maillot-signature', 'jersey', tr('Maillot signature'), { jersey: { color: 0xfff1d6 }, jerseyAlt: { color: 0xf0a830 }, jerseyAccent: { color: 0x1d2a4a } }),
  special('challenge', 'casque-profile', 'helmet', tr('Casque profilé'), { helmet: mat(0x2b2f38), helmetAlt: { color: 0xffe14d } }),
  special('challenge', 'maillot-pi', 'jersey', tr('Maillot π'), { jersey: { color: 0x31416c }, jerseyAccent: { color: 0xffd15c } }),
  special('challenge', 'selle-aurore', 'saddle', tr('Selle aurore'), { saddle: { color: 0xff9a76 } }),
  special('challenge', 'casque-noel', 'helmet', tr('Casque de Noël'), { helmet: { color: 0xd8202c }, helmetAlt: { color: 0xffffff } }),
  special('challenge', 'tenue-pailletee', 'jersey', tr('Tenue pailletée'), { jersey: { color: 0xc9a8ff, roughness: 0.2, metalness: 0.8 }, shorts: { color: 0x3a2a5e, roughness: 0.25, metalness: 0.6 } }),
  special('challenge', 'cadre-automne', 'frame', tr('Cadre automne'), { frame: { color: 0xd9702a }, frameAlt: { color: 0x7a2e12 } }),
  special('challenge', 'cadre-or', 'frame', tr('Cadre or'), { frame: metal(0xf6c453), frameAlt: metal(0xb88a2a) }),
  special('challenge', 'gants-dores', 'glove', tr('Gants dorés'), { glove: metal(0xf2c14e) }),
  special('challenge', 'maillot-revoila', 'jersey', tr('Maillot « Revoilà »'), { jersey: { color: 0x39d0b0 }, jerseyAccent: { color: 0xfff1d6 } }),
  special('challenge', 'casque-noir-or', 'helmet', tr('Casque noir et or'), { helmet: { color: 0x131418, roughness: 0.2 }, helmetAlt: metal(0xf2c14e) }),
];

/** Le blanc du haut et le marine du cuissard de la combinaison de triathlon ; les manches et les hexagones sont imprimés par-dessus. */
const TRI_PAINT: ZonePaints = { jersey: { color: 0xf3f5f9 }, jerseyAlt: { color: 0xf3f5f9 }, jerseyAccent: { color: 0xf3f5f9 }, shorts: { color: 0x15245c }, shortsBand: { color: 0x15245c } };

/**
 * Le violet du haut, le noir du cuissard et du col, le parme du revers de jambe de la combinaison Dynamos ; le dégradé
 * violet, rose et orange, le zip et le nom du club sont imprimés par-dessus (render/riders/suit-art.ts).
 */
const DYNAMOS_PAINT: ZonePaints = { jersey: { color: 0x7864b4 }, jerseyAlt: { color: 0x0d0b12 }, jerseyAccent: { color: 0x0d0b12 }, shorts: { color: 0x0d0b12 }, shortsBand: { color: 0x8c78c6 } };

/** Données à tous : on roule mains nues au départ, et chacun peut mettre des gants sans attendre un niveau. */
const BASE: Piece[] = [
  special('base', 'gants-gris', 'glove', tr('Gants gris'), { glove: { color: 0xd4d7dc, roughness: 0.7 } }),
  // Le cuissard et les chaussettes de la tenue vert et blanc ; son maillot se gagne en croisant Marie (`INVITED`).
  special('base', 'cuissard-blanc', 'shorts', tr('Cuissard blanc'), { shorts: { color: 0xf4f6f2 } }),
  special('base', 'chaussettes-vertes', 'sock', tr('Chaussettes vertes'), { sock: { color: 0x0a8a3c } }),
  // La combinaison du club Dynamos : un dégradé violet qui s'embrase vers la ceinture, un cuissard noir.
  { ...special('base', 'combinaison-dynamos', 'jersey', tr('Combinaison Dynamos'), DYNAMOS_PAINT), logo: 'tri-dynamos' },
  // Enlever ses lunettes n'est pas une récompense.
  glasses('base', 'sans-lunettes', tr('Sans lunettes'), 'none'),
  // Le vélo de triathlon est un choix de monture, pas un avantage : ses options, elles, se gagnent (`MILESTONE`).
  // L'autre modèle de casque, à tout le monde : la couleur reste celle de l'emplacement « Casque ».
  { id: 'casque-grimpeur', slot: 'helmetmodel', name: tr('Casque grimpeur'), from: 'base', paint: {}, shape: { helmetModel: 'climb' } },
  // Le casque de contre-la-montre va avec le vélo de triathlon, comme la roue pleine.
  { id: 'casque-chrono', slot: 'helmetmodel', name: tr('Chrono goutte d’eau'), from: 'base', paint: {}, shape: { helmetModel: 'chrono' }, needs: 'velo-triathlon' },
  { id: 'casque-ecran', slot: 'helmetmodel', name: tr('Chrono grand écran'), from: 'base', paint: {}, shape: { helmetModel: 'screen' }, needs: 'velo-triathlon' },
  // Le casque rétro : un cuir noir d'origine, la couleur de casque ne le repeint pas. Ses autres cuirs ont leur emplacement.
  { id: 'casque-boudins', slot: 'helmetmodel', name: tr('Casque à boudins'), from: 'base', paint: {}, shape: { helmetModel: 'leather' } },
  { id: 'casque-80', slot: 'helmetmodel', name: tr('Casque 80-90'), from: 'base', paint: {}, shape: { helmetModel: 'retro' } },
  { id: 'casque-1989', slot: 'helmetmodel', name: tr('Chrono 1989'), from: 'base', paint: {}, shape: { helmetModel: 'tt89' }, needs: 'velo-triathlon' },
  special('base', 'cuir-marron', 'leather', tr('Marron'), { leather: { color: 0x7a431f, roughness: 0.4 } }),
  { id: 'velo-triathlon', slot: 'bike', name: tr('Vélo de triathlon'), from: 'base', paint: {}, shape: { bike: 'tri' } },
];

/** Les pièces de niveau, dans l'ordre où elles sont proposées : les demi-cerclées viennent après le maillot azur. */
const LEVEL_PIECES: Piece[] = LEVEL.map(([slot, color]) => piece(slot, color));
LEVEL_PIECES.splice(9, 0, glasses('level', 'lunettes-demi-cerclees', tr('Lunettes demi-cerclées'), 'half'));

/** Réservées à certains comptes par la base (`users.pieces`), jamais proposées ni offertes à un niveau. */
const INVITED: Piece[] = [
  // La combinaison de triathlon dessinée par un ami : un haut blanc et un cuissard marine, le reste est imprimé (render/riders/suit-art.ts).
  // Le maillot vert et blanc à l'écusson : on le gagne en croisant Marie (`encounters.ts`).
  { ...special('invitation', 'tenue-vert-blanc', 'jersey', tr('Maillot vert et blanc'), { jersey: { color: 0x0a8a3c }, jerseyAlt: { color: 0xffffff }, jerseyAccent: { color: 0xffffff } }), logo: 'crest' },
  { ...special('invitation', 'combinaison-france', 'jersey', tr('Combinaison France'), TRI_PAINT), logo: 'tri-france' },
];

/**
 * La boutique (docs/superpowers/specs/2026-12-31-boutique-design.md) : des pièces qu'on achète avec les gouttes gagnées en
 * roulant. Un vélo et des roues inspirés du réel, sans rien changer à la physique. Le prix payé est gardé avec le
 * vestiaire : le changer ici ne touche pas ceux qui ont déjà acheté.
 */
export const SHOP_PIECES: readonly Piece[] = [
  // Un cadre acier à manchons : laque rouge foncé, fourche et raccords chromés, guidoline crème, selle en cuir.
  { id: 'velo-classique', slot: 'bike', name: tr('Vintage'), from: 'shop', price: 1500, shape: { bike: 'classic' }, paint: { frame: { color: 0x8f1d24, roughness: 0.25 }, frameAlt: metal(0xd4d7dc), tape: { color: 0xe8dcc0 }, saddle: { color: 0x6b3a1f } } },
  { id: 'roues-carbone', slot: 'wheels', name: tr('Carbone profondes'), from: 'shop', price: 800, shape: { wheels: 'deep' }, paint: {} },
];

export const PIECES: readonly Piece[] = [...BASE, ...LEVEL_PIECES, ...MILESTONE, ...CHALLENGE, ...INVITED, ...SHOP_PIECES];

export const pieceById = (id: string): Piece | undefined => PIECES.find((p) => p.id === id);

/**
 * Les maillots des records du jour (domain/segments/jerseys.ts) : ni au vestiaire ni au choix, ils se posent par-dessus la
 * tenue, sous une clé à part que la salle refuse aux autres (`look.ts`). Le vert est uni, pour ne pas se confondre avec le
 * maillot vert et blanc.
 */
export const RECORD_SLOT = 'record';
export const RECORD_PIECE: Record<JerseyKind, string> = { polka: 'maillot-a-pois', green: 'maillot-sprint' };
export { RECORD_CHOICE };

const whole = (color: number): ZonePaints => ({ jersey: { color }, jerseyAlt: { color }, jerseyAccent: { color } });
export const RECORD_PAINTS: Readonly<Record<string, Paints>> = {
  [RECORD_PIECE.polka]: { ...whole(0xffffff), dots: 0xff0019 },
  [RECORD_PIECE.green]: whole(0x15a04a),
};

/** La case du vestiaire d'un maillot de record qu'on détient : hors catalogue, elle ne se gagne ni ne se garde. */
export function recordCard(kind: JerseyKind): Piece {
  const { dots: _, ...paint } = RECORD_PAINTS[RECORD_PIECE[kind]]!;
  return { id: RECORD_PIECE[kind], slot: 'jersey', name: kind === 'polka' ? tr('Maillot à pois') : tr('Maillot vert'), from: 'base', paint };
}
