import { WORLDS } from '../../../domain/course/courses/worlds';
import { courseOutline } from '../../../domain/course/network-map';
import { MAP_SPOTS, mapFrame, projectRoute } from '../../../domain/course/world-map';
import { coursesFor } from '../course-selection';

/** Pour les tests du dessin : les vrais tracés, posés dans le cadre d'un écran d'ordinateur. */
export const frame = mapFrame(1280, 800);
const routesFor = (sport: 'bike' | 'run') =>
  Object.fromEntries(
    coursesFor(WORLDS, sport).map((c) => {
      const spot = MAP_SPOTS[c.id]!;
      return [c.id, projectRoute(courseOutline(WORLDS, c.id, spot.stepM).points, spot, frame)];
    }),
  );
export const routes = routesFor('bike');
export const runRoutes = routesFor('run');
