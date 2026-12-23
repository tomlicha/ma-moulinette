import { WORLDS } from '../../../domain/course/courses/worlds';
import { courseOutline } from '../../../domain/course/network-map';
import { MAP_SPOTS, mapFrame, projectRoute } from '../../../domain/course/world-map';

/** Pour les tests du dessin : les vrais tracés, posés dans le cadre d'un écran d'ordinateur. */
export const frame = mapFrame(1280, 800);
export const routes = Object.fromEntries(
  WORLDS.courses.map((c) => {
    const spot = MAP_SPOTS[c.id]!;
    return [c.id, projectRoute(courseOutline(WORLDS, c.id, spot.stepM).points, spot, frame)];
  }),
);
