import type { RoadNetwork } from '../course/network';

/** La boucle d'un parcours, écrite comme le carnet écrit les routes (« > » ou « < », puis l'id). */
export interface CourseLoop {
  id: string;
  name: string;
  roads: string[];
}

export function courseLoops(network: RoadNetwork): CourseLoop[] {
  // Un parcours réservé à la course (le stade) n'est pas une boucle à boucler : un cycliste ne peut pas le faire.
  return network.courses.filter((c) => !c.sport).map((c) => ({
    id: c.id,
    name: c.name,
    roads: network.courseLegs(c).map((leg) => `${leg.forward ? '>' : '<'}${leg.edge.id}`),
  }));
}

/**
 * Vrai si la sortie a bouclé le parcours : toutes ses routes d'affilée, dans l'ordre et le bon sens. On peut l'avoir
 * pris en route (coureur rejoint) : la boucle compte quel que soit son premier tronçon.
 */
export function rodeLoop(ridden: readonly string[], loop: CourseLoop): boolean {
  const n = loop.roads.length;
  if (!n || ridden.length < n) return false;
  for (let from = 0; from + n <= ridden.length; from++) {
    for (let turn = 0; turn < n; turn++) {
      let i = 0;
      while (i < n && ridden[from + i] === loop.roads[(turn + i) % n]) i++;
      if (i === n) return true;
    }
  }
  return false;
}
