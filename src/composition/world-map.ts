import { WorldMapSession } from '../app/world-map-session';
import { WORLDS } from '../domain/course/courses/worlds';
import { coursesFor } from '../ui/home/course-selection';
import { byId as $ } from '../ui/shared/dom';
import { WorldMapView } from '../ui/home/world-map/world-map-view';
import type { Wiring } from './wiring';

/**
 * La carte des parcours du garage (chargée avec lui) : l'affiche l'ouvre ; « Choisir » passe par l'accueil, comme une
 * vignette ; `covered` arrête le dessin de la scène qu'elle recouvre.
 */
export function composeWorldMap(w: Wiring, covered: (on: boolean) => void): { open(opener: HTMLElement | null): void; dismiss(): void } {
  const view = new WorldMapView($<HTMLDialogElement>('world-map'), {
    network: WORLDS,
    winter: w.winter,
    sport: () => w.devicesView.sport,
    reducedMotion: () => matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
  const session = new WorldMapSession(view, {
    ids: () => coursesFor(WORLDS, w.devicesView.sport).map((c) => c.id),
    selected: () => w.home.selectedCourseId(),
    canOpen: () => w.departure.phase === 'idle',
    choose: (id) => w.home.chooseCourse(id),
    detail: (id) => w.home.openCourseDetail(id),
    covered,
    // La carte détaillée, ouverte par-dessus, part avec elle : sans cela la page resterait bloquée derrière.
    closeDetail: () => {
      const detail = $<HTMLDialogElement>('map-dialog');
      if (detail.open) detail.close();
    },
  });
  view.bind(session);
  return {
    open: (opener) => session.open(opener),
    dismiss: () => session.dismiss(),
  };
}
