import type { Figure } from '../shared/figure';
import type { User } from '../shared/protocol/user';
import type { Wardrobe } from '../domain/progress/wardrobe/saved';

/** Où proposer le personnage : dans la fenêtre du nom, dans sa propre petite fenêtre, ou nulle part. */
export type OfferPlace = 'in-name-dialog' | 'ask' | 'nothing';

/**
 * La proposition de personnage tirée du profil Strava (docs/design/compte.md). Strava ne fait que proposer : le choix
 * est celui du coureur, gardé dans son vestiaire, et la question n'est posée qu'une fois (le serveur la clôt).
 */
export class FigureOffer {
  private answered = false;

  constructor(
    private readonly deps: {
      /** Porter ce personnage (vestiaire). */
      save: (figure: Figure) => void;
      /** Dire au serveur que la question est close. */
      dismiss: () => Promise<void>;
    },
  ) {}

  /** `hint` : `f` si Strava suggère le personnage féminin. */
  decide(user: User, wardrobe: Wardrobe, hint: 'f' | null): OfferPlace {
    if (!user.nameConfirmed) return 'in-name-dialog';
    return hint === 'f' && wardrobe.figure === undefined ? 'ask' : 'nothing';
  }

  /** Le coureur a répondu : son choix est porté, la question close (une fois ; un serveur injoignable n'y change rien). */
  async answer(figure: Figure): Promise<void> {
    this.deps.save(figure);
    if (this.answered) return;
    this.answered = true;
    await this.deps.dismiss().catch(() => {});
  }
}
