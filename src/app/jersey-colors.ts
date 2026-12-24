import type { Look } from '../domain/progress/wardrobe/saved';
import type { LogFn } from '../shared/util/log';

type ColorOf = (outfit: Look['outfit']) => number | undefined;

export interface JerseyColorsDeps {
  /** Charge le catalogue des pièces (hors du lancement) et rend la couleur du maillot d'une tenue. */
  load: () => Promise<ColorOf>;
  /** Reçoit de quoi lire la couleur, une fois le catalogue là. */
  use: (colorOf: ColorOf) => void;
  log: LogFn;
}

/**
 * La couleur du maillot des autres (`RemoteRiderView.jerseyColor`) : le catalogue se charge à la première allure reçue ; un
 * chargement raté se dit et se retente à la suivante. La salle la demande à chaque image pour chaque coureur : retenue par
 * tenue.
 */
export class JerseyColors {
  private loading: Promise<void> | undefined;

  constructor(private readonly deps: JerseyColorsDeps) {}

  ensure(): void {
    this.loading ??= this.deps.load().then(
      (paint) => {
        const known = new WeakMap<object, number | undefined>();
        this.deps.use((outfit) => {
          if (!known.has(outfit)) known.set(outfit, paint(outfit));
          return known.get(outfit);
        });
      },
      (e: unknown) => {
        this.loading = undefined;
        this.deps.log(`maillots des autres : catalogue indisponible (${e instanceof Error ? e.message : String(e)})`);
      },
    );
  }
}
