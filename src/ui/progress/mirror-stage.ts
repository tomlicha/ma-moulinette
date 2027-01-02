import type { Paints, WardrobeSport } from '../../domain/progress/wardrobe/pieces';
import type { Figure } from '../../shared/figure';

/** Le coureur seul, en 3D (render/riders/rider-stage.ts), sur son canevas. */
export interface MirrorRider {
  /** Montre ou cache son canevas. */
  reveal(on: boolean): void;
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
 * La vie des coureurs de « Ta tenue » sans le garage : un par sport (vélo, course), créé au premier affichage, gardé d'une
 * ouverture à l'autre et libéré quand on quitte la page. Les refaire à chaque ouverture empilait les contextes 3D : WebKit
 * les compte jusqu'au ramasse-miettes et, au-delà de 16, en éteint un. Sans 3D, le panneau reste utilisable.
 */
export class MirrorStage {
  private readonly riders = new Map<WardrobeSport, Promise<MirrorRider | undefined>>();
  private sport: WardrobeSport | undefined;
  private degrees = 0;

  constructor(private readonly deps: MirrorDeps) {}

  show(kit: Paints, sport: WardrobeSport, figure: Figure): void {
    if (this.sport && this.sport !== sport) void this.riders.get(this.sport)?.then((r) => r?.reveal(false));
    this.sport = sport;
    this.deps.drawn(true);
    const degrees = this.degrees;
    void (this.riders.get(sport) ?? this.create(kit, sport, figure)).then((r) => {
      r?.reveal(this.sport === sport); // le sport a pu changer pendant le chargement
      r?.paint(kit);
      r?.turn(degrees);
      r?.setFigure(figure).catch(() => {}); // le personnage d'avant reste montré
    });
  }

  turn(degrees: number): void {
    this.degrees = degrees;
    if (this.sport) void this.riders.get(this.sport)?.then((r) => r?.turn(degrees));
  }

  /** L'écran se ferme : les coureurs restent, la prochaine ouverture repart de face. */
  close(): void {
    this.degrees = 0;
  }

  /** On quitte la page (la sortie démarre) : ils rendent leur moteur de rendu. */
  release(): void {
    for (const made of this.riders.values()) void made.then((r) => r?.dispose());
    this.riders.clear();
    this.sport = undefined;
    this.degrees = 0;
  }

  private create(kit: Paints, sport: WardrobeSport, figure: Figure): Promise<MirrorRider | undefined> {
    const made: Promise<MirrorRider | undefined> = this.deps.open(kit, sport, figure).catch(() => {
      // Un échec arrivé après que la page a été quittée n'a plus rien à dire ; la prochaine ouverture réessaie.
      if (this.riders.get(sport) === made) {
        this.riders.delete(sport);
        if (this.sport === sport) this.deps.drawn(false);
      }
      return undefined;
    });
    this.riders.set(sport, made);
    return made;
  }
}
