import { WardrobeKeeper } from '../app/wardrobe-keeper';
import { FigureWatch } from '../app/figure-watch';
import { LookAnnouncer } from '../app/look-announcer';
import { figureOf } from '../domain/progress/wardrobe/saved';
import type { Wiring } from './wiring';

/**
 * Le vestiaire (docs/design/defis.md). Ici, ce qui doit exister dès le lancement : la tenue gardée, dont la source de
 * synchronisation s'ajoute à celles du module `account` (qui doit donc passer avant), et son application au coureur de la
 * sortie et au portrait, et l'allure que la salle montre aux autres. Le catalogue des pièces est chargé à part (budget du
 * lancement) ; les écrans sont avec la progression (progress-kit.ts).
 */
export function composeWardrobe(w: Wiring): void {
  const keeper = new WardrobeKeeper(w.prefs, w.syncJournal);
  w.syncSources.push(keeper);
  w.wardrobe = keeper;

  const kits = () => import('../domain/progress/wardrobe/wardrobe').then((m) => m.kitsOf(keeper.current()));
  /** Le cycliste et le coureur à pied de la route portent chacun leur tenue, quel que soit le sport du garage ; le portrait suit le sport. */
  const dress = () =>
    void kits().then((k) => {
      w.rideViews.view?.dress(k.bike, k.run);
      w.dressPortrait(k);
    });
  /**
   * Le personnage (homme, femme) : la route et le garage changent de modèle, la salle le dit aux autres ; le portrait suit
   * avec la tenue (`dress`).
   */
  const figure = new FigureWatch(
    () => figureOf(keeper.current()),
    (f) => {
      void w.rideViews.view?.setCharacter(f);
      w.garageCharacter?.(f);
      w.world.setFigure(f);
    },
  );
  w.world.setFigure(figure.current); // retenu, envoyé à la connexion
  /** Mon allure pour les autres : retenue par la salle, envoyée à la connexion. */
  const look = new LookAnnouncer({
    wardrobe: () => keeper.current(),
    garageSport: () => (w.devicesView.sport === 'run' ? 'run' : 'bike'),
    riding: () => w.rideSession.active,
    send: (l) => w.world.setLook(l),
  });
  w.announceLook = () => look.check();
  w.announceLook();
  keeper.on('changed', () => {
    w.announceLook();
    figure.check();
    dress();
    w.progressChanged();
  });
  const saved = () => w.prefs.getItem(WardrobeKeeper.KEY) !== null;
  /** Le sport du garage a changé : son personnage et le portrait deviennent ceux du coureur à pied, ou du cycliste. */
  w.dressSport = () => {
    w.announceLook();
    w.garageSport?.();
    dress();
  };
  // Une vue neuve (premier chargement, autre monde, GPU perdu) est habillée à son arrivée.
  w.rideViews.on('ready', (v) => {
    void v.setCharacter(figure.current); // construite avant un changement de personnage
    if (saved()) dress();
  });
  if (saved()) dress();

  /**
   * La couleur du maillot des autres (`RemoteRiderView.jerseyColor`) : le catalogue est chargé à la première allure reçue.
   * La salle la demande à chaque image pour chaque coureur : retenue par tenue.
   */
  let colors: Promise<void> | undefined;
  const onLook = w.world.onLook;
  w.world.onLook = () => {
    onLook?.();
    colors ??= import('../domain/progress/wardrobe/wardrobe').then(({ paintsOf }) => {
      const known = new WeakMap<object, number | undefined>();
      w.world.jerseyColorOf = (outfit) => {
        if (!known.has(outfit)) known.set(outfit, paintsOf(outfit).jersey?.color);
        return known.get(outfit);
      };
    });
  };
}
