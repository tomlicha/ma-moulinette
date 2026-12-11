import { WardrobeKeeper } from '../app/wardrobe-keeper';
import type { Wiring } from './wiring';

/**
 * Le vestiaire (docs/design/defis.md). Ici, ce qui doit exister dès le lancement : la tenue gardée, dont la source de
 * synchronisation s'ajoute à celles du module `account` (qui doit donc passer avant), et son application au coureur de la
 * sortie et au portrait. Le catalogue des pièces est chargé à part (budget du lancement) ; les écrans sont avec la
 * progression (progress-kit.ts).
 */
export function composeWardrobe(w: Wiring): void {
  const keeper = new WardrobeKeeper(w.prefs, w.syncJournal);
  w.syncSources.push(keeper);
  w.wardrobe = keeper;

  const kits = () => import('../domain/progress/wardrobe/wardrobe').then((m) => m.kitsOf(keeper.current()));
  /** Le cycliste et le coureur à pied de la route portent chacun leur tenue, quel que soit le sport du garage. */
  const dressRide = () =>
    void kits().then(({ bike, run }) => {
      w.rideViews.view?.dress(bike);
      w.rideViews.view?.dressRunner(run);
    });
  const dressAll = () => {
    dressRide();
    void kits().then(w.dressPortrait);
  };
  keeper.on('changed', () => {
    dressAll();
    w.progressChanged();
  });
  const saved = () => w.prefs.getItem(WardrobeKeeper.KEY) !== null;
  /** Le sport du garage a changé : son personnage et le portrait deviennent ceux du coureur à pied, ou du cycliste. */
  w.applySportOutfit = () => {
    w.garageSport?.(w.devicesView.sport === 'run' ? 'run' : 'bike');
    if (saved()) void kits().then(w.dressPortrait);
    else w.dressPortrait();
  };
  // Une vue neuve (premier chargement, autre monde, GPU perdu) est habillée à son arrivée.
  w.rideViews.on('ready', () => saved() && dressRide());
  if (saved()) dressAll();
}
