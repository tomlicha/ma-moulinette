import { GarageDressing, type ClosetAccess } from '../app/garage-dressing';
import type { DressState, WardrobeSignals } from '../app/dressing-state';
import { paintsOf, withRecordJersey } from '../domain/progress/wardrobe/wardrobe';
import type { Paints, WardrobeSport } from '../domain/progress/wardrobe/pieces';
import { GarageWardrobeView } from '../ui/home/garage-wardrobe-view';
import { setupWardrobeScreen } from '../ui/progress/wardrobe-screen';

/**
 * « Ta tenue » sans le garage : la même logique (`GarageDressing`) et le même panneau (`GarageWardrobeView`) qu'au garage,
 * sur un écran à part où le coureur est dessiné seul.
 */
export function composeWardrobeScreen(closet: ClosetAccess, chooseSport: (s: WardrobeSport) => void) {
  /** La tenue à l'essai (pièce offerte ou à vendre), jamais enregistrée. */
  let trial: Record<WardrobeSport, Paints> | undefined;
  const screen = setupWardrobeScreen({
    rider: async (canvas, kit, sport, figure) => (await import('../render/riders/rider-stage')).createRiderStage(canvas, kit, sport, figure),
    closed: () => dressing.close(),
  });
  // Les photos des cases : le studio ne se charge qu'à la première demande.
  let shots: typeof import('../render/riders/piece-shots') | undefined;
  let shotsLoading: Promise<typeof import('../render/riders/piece-shots')> | undefined;
  const loadShots = () => (shotsLoading ??= import('../render/riders/piece-shots').then((m) => (shots = m)));
  const signals: WardrobeSignals = {
    slot: (s) => dressing.slot(s),
    wear: (s, id) => dressing.wear(s, id),
    page: (d) => dressing.page(d),
    group: (open) => dressing.group(open),
    choice: () => dressing.choice(),
    tryOn: (id) => dressing.tryOn(id),
    shop: (id) => dressing.shop(id),
    buy: (id) => dressing.buy(id),
    take: (id) => dressing.take(id),
    later: () => dressing.later(),
    figure: (f) => dressing.figure(f),
    sport: (s) => dressing.sport(s),
    close: () => dressing.close(),
  };
  const view = new GarageWardrobeView(screen.body, screen.heading, signals, (slot, paints, sport, figure) =>
    shots ? shots.pieceShot(slot, paints, sport, figure) : loadShots().then((m) => m.pieceShot(slot, paints, sport, figure)),
  );
  const noop = () => {};
  const dressing = new GarageDressing({
    closet,
    chooseSport,
    // Pas de scène : ni marche, ni geste, ni caméra.
    stage: { dress: noop, fit: noop, turnTo: noop, leave: noop },
    view: { setFocus: noop, setSpin: noop, dressTrial: (kits) => void (trial = kits) },
    panel: {
      show(s: DressState) {
        view.render(s);
        const c = s.content;
        screen.show(trial?.[c.sport] ?? paintsOf(withRecordJersey(c.outfit, c.record)), c.sport, c.figure);
      },
      hide() {
        screen.hide();
        void shotsLoading?.then((m) => m.releaseShots());
      },
    },
  });
  return {
    open: () => dressing.open(),
    /** Le carnet ou la tenue ont changé : l'écran ouvert suit. */
    refresh: () => dressing.refresh(),
  };
}
