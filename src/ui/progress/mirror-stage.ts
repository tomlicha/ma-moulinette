import type { Paints, WardrobeSport } from '../../domain/progress/wardrobe/pieces';
import type { Figure } from '../../shared/figure';

/** Le coureur seul, en 3D (render/riders/rider-stage.ts). */
export interface MirrorRider {
  paint(kit: Paints): void;
  turn(degrees: number): void;
  setFigure(figure: Figure): Promise<void>;
  dispose(): void;
}

export interface MirrorDeps {
  /** Dessine le coureur sur un canevas neuf : un canevas garde le contexte 3D qu'on a libéré. */
  open(kit: Paints, sport: WardrobeSport, figure: Figure): Promise<MirrorRider>;
  /** Faux : le coureur ne peut pas être dessiné sur cet appareil. */
  drawn(ok: boolean): void;
}

/**
 * La vie du coureur de « Ta tenue » sans le garage : créé au premier affichage, repeint ensuite, refait quand le sport
 * change (vélo ou course), libéré à la fermeture. Sans 3D, le panneau reste utilisable.
 */
export class MirrorStage {
  private rider: Promise<MirrorRider | undefined> | undefined;
  private sport: WardrobeSport | undefined;
  private degrees = 0;

  constructor(private readonly deps: MirrorDeps) {}

  show(kit: Paints, sport: WardrobeSport, figure: Figure): void {
    if (this.rider && this.sport !== sport) this.release();
    if (!this.rider) {
      this.sport = sport;
      this.deps.drawn(true);
      const made: Promise<MirrorRider | undefined> = this.deps.open(kit, sport, figure).catch(() => {
        // Un échec arrivé après un changement de sport ou une fermeture n'a plus rien à dire.
        if (this.rider === made) this.deps.drawn(false);
        return undefined;
      });
      this.rider = made;
    }
    const degrees = this.degrees;
    void this.rider.then((r) => {
      r?.paint(kit);
      if (degrees) r?.turn(degrees);
      r?.setFigure(figure).catch(() => {}); // le personnage d'avant reste montré
    });
  }

  turn(degrees: number): void {
    this.degrees = degrees;
    void this.rider?.then((r) => r?.turn(degrees));
  }

  close(): void {
    this.release();
    this.degrees = 0;
  }

  private release(): void {
    void this.rider?.then((r) => r?.dispose());
    this.rider = undefined;
  }
}
