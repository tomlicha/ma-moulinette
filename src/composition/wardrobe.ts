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

  const paints = () => import('../domain/progress/wardrobe/wardrobe').then((m) => m.paintsOf(keeper.current().outfit));
  const dressRide = () => void paints().then((kit) => w.rideViews.view?.dress(kit));
  const dressAll = () => {
    dressRide();
    void paints().then(w.dressPortrait);
  };
  keeper.on('changed', () => {
    dressAll();
    w.progressChanged();
  });
  const saved = () => w.prefs.getItem(WardrobeKeeper.KEY) !== null;
  // Une vue neuve (premier chargement, autre monde, GPU perdu) est habillée à son arrivée.
  w.rideViews.on('ready', () => saved() && dressRide());
  if (saved()) dressAll();
}
