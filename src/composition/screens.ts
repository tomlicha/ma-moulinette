import { WORLDS } from '../domain/course/courses/worlds';
import { HomeView } from '../ui/home/home-view';
import { setupAppShell } from '../ui/shared/app-shell';
import { setupHomeBackground } from '../ui/home/home-background';
import { setupHeaderChips } from '../ui/shared/header-chips';
import { setupRideMenu } from '../ui/ride/ride-menu';
import { setupRouter } from '../ui/shared/router';
import { byId as $ } from '../ui/shared/dom';
import type { Wiring } from './wiring';

export function composeScreens(w: Wiring): void {
  // --- Séance structurée ---

  // L'accueil : parcours retenu, menu du parcours, bouton « Rouler » (home-view.ts). Le HUD n'existe pas encore quand le menu
  // se crée (il annonce le premier choix d'emblée) : on ne le touche qu'ensuite.
  let courseUiReady = false;
  let starting = false;

  const home = new HomeView(WORLDS, w.prefs, () => w.rideSession.active || w.runActive(), {
    courseSelected: (course) => {
      w.courseShown?.(course);
      if (w.rideSession.active || w.runActive()) return;
      w.journey.setCourse(course.id);
      w.syncViewWorld(); // un parcours d'un autre monde : la vue 3D se refait pour lui
      if (courseUiReady) w.hud.refreshRoute();
    },
    startRide: () => {
      // Dans le garage, le personnage monte d'abord sur son vélo ; un second toucher pendant ce temps ne relance rien.
      if (starting) return;
      starting = true;
      void (w.beforeRide?.() ?? Promise.resolve()).then(() => {
        starting = false;
        router.go('sortie');
        w.startRide();
      });
    },
    resumeRide: () => router.go('sortie'),
  });
  w.home = home;
  home.setSport(w.devicesView.sport); // le garage a pu être laissé en course : « Courir » dès le lancement
  w.refreshWorkoutChoices(); // la ligne « Ta sortie » attendait l'accueil

  courseUiReady = true;

  // L'écran Séances a le même fond, sans titre ni description.
  setupHomeBackground($('sea-scenes'));

  setupAppShell();

  const rideMenu = setupRideMenu({ prefs: w.prefs, opener: $<HTMLButtonElement>('ride-menu-open'), dialog: $<HTMLDialogElement>('ride-menu'), stats: $('view-stats') });
  w.rideMenu = rideMenu;

  // Les pastilles d'en-tête suivent l'écran : accueil et Séances les montrent (repère `data-chips-slot` de leur en-tête).
  const chips = setupHeaderChips($('home-chips'), 'accueil');

  const router = setupRouter((v) => {
    chips.show(v);
    w.rideViews.view?.setActive(v === 'sortie');
    if (v === 'sortie') w.rideViews.hurry(); // la construction se presse, et démarre si le temps mort n'est pas encore venu
    else w.rideViews.calm(); // on a quitté la sortie avant la fin : la construction repasse derrière l'interface
    if (v !== 'sortie') {
      rideMenu.close();
      w.recap.close();
    }
    else w.autoStart.arm();
    if (v === 'accueil') w.exporter.endOuting(); // après la fermeture du récapitulatif, qui peut encore envoyer
    if (v === 'seances') w.editor.sync();
  });
  w.router = router;
}
