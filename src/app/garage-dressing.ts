import { fitGestureOf, type FitGesture } from '../domain/garage/fit';
import { pressBuy } from '../domain/progress/credits/wallet';
import { pageCount, type ClosetContent } from '../domain/progress/wardrobe/closet-content';
import { slotsOf, type Paints, type Piece, type Slot, type WardrobeSport } from '../domain/progress/wardrobe/pieces';
import { kitsOf, tryOn, type Wardrobe } from '../domain/progress/wardrobe/wardrobe';
import type { Figure } from '../shared/figure';
import type { DressState, WardrobeSignals } from './dressing-state';

/** Le vestiaire tel que l'application le connaît : ce qu'il montre, et ce qu'on y enregistre. */
export interface ClosetAccess {
  content(): ClosetContent;
  current(): Wardrobe;
  wear(slot: Slot, pieceId: string | undefined): void;
  choose(level: number, pieceId: string): void;
  /** Achète une pièce de la boutique et la porte, si les gouttes suffisent. */
  buy(pieceId: string): void;
  chooseFigure(f: Figure): void;
}

export interface DressingDeps {
  closet: ClosetAccess;
  chooseSport(s: WardrobeSport): void;
  stage: { dress(): void; fit(g: FitGesture): void; turnTo(t: 'camera' | 'bike'): void; leave(): void };
  view: { setFocus(f: 'room' | 'rider' | 'bike'): void; setSpin(deg: number): void; dressTrial(kits: { bike: Paints; run: Paints } | undefined): void };
  panel: { show(s: DressState): void; hide(): void };
}

/** Les emplacements du vélo n'ont pas de geste : c'est le vélo qu'on regarde. */
const onBike = (slot: Slot): boolean => fitGestureOf(slot) === null;

/**
 * Le vestiaire du garage (docs/superpowers/specs/2026-12-15-vestiaire-garage-design.md) : il s'avance devant la penderie,
 * la caméra vient à lui (ou au vélo pour un cadre, une selle…), le panneau montre la tenue ; une pièce portée lui fait
 * faire un geste ; une pièce offerte ou à vendre s'essaie sans s'enregistrer ; on achète en deux touchers ; fermer rend
 * tout comme avant.
 */
export class GarageDressing implements WardrobeSignals {
  private open_ = false;
  private mode: DressState['mode'] = 'outfit';
  private slot_: Slot = 'jersey';
  private page_ = 0;
  private group_ = false;
  private trying: string | undefined;
  private confirming = false;
  private focus: 'rider' | 'bike' = 'rider';
  private spun = 0;

  constructor(private readonly deps: DressingDeps) {}

  get isOpen(): boolean {
    return this.open_;
  }

  /** Ce que la caméra cadre : un toucher bref dessus ne ferme pas le vestiaire. */
  get subject(): 'rider' | 'bike' {
    return this.focus;
  }

  open(): void {
    if (this.open_) return this.show();
    this.open_ = true;
    this.mode = 'outfit';
    this.slot_ = 'jersey';
    this.page_ = 0;
    this.group_ = false;
    this.trying = undefined;
    this.confirming = false;
    this.focus = 'rider';
    this.deps.stage.dress();
    this.show();
    // La caméra part tout de suite vers sa place, il y arrive en marchant (panneau posé d'abord : la caméra cadre la part libre).
    this.deps.view.setFocus(this.focus);
  }

  close(): void {
    if (!this.open_) return;
    this.open_ = false; // d'abord : le panneau qui se cache peut rappeler close()
    this.dropTrial();
    this.mode = 'outfit';
    this.deps.stage.leave();
    this.deps.view.setFocus('room');
    this.spun = 0;
    this.deps.view.setSpin(0);
    this.deps.panel.hide();
  }

  spin(deltaDeg: number): void {
    if (!this.open_) return;
    this.spun += deltaDeg;
    this.deps.view.setSpin(this.spun);
  }

  /** La tenue ou le carnet ont changé ailleurs : un essai devenu impossible s'en va, le panneau suit. */
  refresh(): void {
    if (!this.open_) return;
    const c = this.deps.closet.content();
    if (this.mode === 'choice' && !c.pending) this.mode = 'outfit';
    const triable = this.mode === 'choice' ? (c.pending?.offer ?? []) : c.shop;
    if (this.trying && !triable.some((p) => p.id === this.trying)) this.dropTrial();
    // Un essai encore possible se repeint sur la tenue enregistrée, qui a pu changer ailleurs.
    else if (this.trying) this.deps.view.dressTrial(kitsOf(tryOn(this.deps.closet.current(), this.trying, c.sport)));
    if (!slotsOf(c.sport).includes(this.slot_)) this.slot_ = 'jersey';
    if (this.mode === 'outfit') this.look(onBike(this.slot_) ? 'bike' : 'rider'); // la caméra suit l'emplacement montré
    this.show();
  }

  slot(slot: Slot): void {
    this.confirming = false;
    if (slot !== this.slot_) this.dropTrial();
    this.slot_ = slot;
    this.page_ = 0;
    this.group_ = false;
    this.look(onBike(slot) ? 'bike' : 'rider');
    this.show();
  }

  wear(slot: Slot, pieceId: string | undefined): void {
    this.dropTrial(); // l'essai cacherait la pièce qu'on vient de mettre
    this.deps.closet.wear(slot, pieceId);
    this.gesture(slot);
    this.show();
  }

  page(delta: -1 | 1): void {
    const c = this.deps.closet.content();
    this.confirming = false;
    this.page_ = Math.max(0, Math.min(this.page_ + delta, pageCount(c.owned, this.slot_, c.record, c.shop, this.group_) - 1));
    this.show();
  }

  group(open: boolean): void {
    this.confirming = false;
    this.group_ = open;
    this.page_ = 0;
    this.show();
  }

  choice(): void {
    if (!this.deps.closet.content().pending) return;
    this.dropTrial();
    this.mode = 'choice';
    this.show();
  }

  tryOn(pieceId: string): void {
    const c = this.deps.closet.content();
    const piece = c.pending?.offer.find((p) => p.id === pieceId);
    if (this.mode !== 'choice' || !piece) return;
    this.wearTrial(piece, c.sport);
  }

  shop(pieceId: string): void {
    const c = this.deps.closet.content();
    const piece = c.shop.find((p) => p.id === pieceId);
    if (this.mode !== 'outfit' || !piece) return;
    this.confirming = false;
    this.wearTrial(piece, c.sport);
  }

  buy(pieceId: string): void {
    if (this.trying !== pieceId) return;
    const c = this.deps.closet.content();
    const price = c.shop.find((p) => p.id === pieceId)?.price;
    if (price === undefined) return;
    // Le solde a pu baisser depuis le premier toucher (un autre appareil) : on le revoit avant d'acheter.
    const press = pressBuy(this.confirming, price, c.balance);
    this.confirming = press.armed;
    if (press.buy) {
      this.deps.closet.buy(pieceId);
      this.dropTrial();
    }
    this.show();
  }

  take(pieceId: string): void {
    const pending = this.deps.closet.content().pending;
    if (!pending) return;
    this.deps.closet.choose(pending.level, pieceId);
    this.dropTrial();
    if (!this.deps.closet.content().pending) {
      this.mode = 'outfit';
      this.look(onBike(this.slot_) ? 'bike' : 'rider'); // la caméra quitte la pièce essayée pour l'emplacement montré
    }
    this.show();
  }

  later(): void {
    this.dropTrial();
    this.mode = 'outfit';
    this.look(onBike(this.slot_) ? 'bike' : 'rider');
    this.show();
  }

  figure(f: Figure): void {
    this.confirming = false;
    this.deps.closet.chooseFigure(f);
    this.show();
  }

  sport(s: WardrobeSport): void {
    this.dropTrial();
    this.mode = 'outfit';
    this.deps.chooseSport(s);
    this.slot_ = 'jersey';
    this.page_ = 0;
    this.group_ = false;
    this.look('rider');
    this.show();
  }

  private look(at: 'rider' | 'bike'): void {
    if (at === this.focus) return;
    this.focus = at;
    this.deps.view.setFocus(at);
    this.deps.stage.turnTo(at === 'bike' ? 'bike' : 'camera');
  }

  private gesture(slot: Slot): void {
    const g = fitGestureOf(slot);
    if (g) this.deps.stage.fit(g);
  }

  private wearTrial(piece: Piece, sport: WardrobeSport): void {
    this.trying = piece.id;
    this.deps.view.dressTrial(kitsOf(tryOn(this.deps.closet.current(), piece.id, sport)));
    this.look(onBike(piece.slot) ? 'bike' : 'rider');
    this.gesture(piece.slot);
    this.show();
  }

  private dropTrial(): void {
    this.confirming = false;
    if (this.trying === undefined) return;
    this.trying = undefined;
    this.deps.view.dressTrial(undefined);
  }

  private show(): void {
    if (!this.open_) return;
    const content = this.deps.closet.content();
    this.deps.panel.show({ mode: this.mode, slot: this.slot_, page: this.page_, group: this.group_, trying: this.trying, confirming: this.confirming, content });
  }
}
