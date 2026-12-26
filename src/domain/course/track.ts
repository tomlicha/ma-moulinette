import type { Edge } from './network';

/** Rayon de l'arc qui arrondit le coin d'un carrefour, en m : de part et d'autre du nœud. */
export const CORNER_M = 12;
/** Le même pour un coin serré (plus qu'un angle droit), pris plus large : sous les 20 m plats de toute extrémité. */
export const SHARP_CORNER_M = 18;

/** Demi-longueur de l'arc d'un coin qui fait tourner de `turnRad` : de `CORNER_M` (angle droit) à `SHARP_CORNER_M` (130°). */
export function cornerReach(turnRad: number): number {
  const t = Math.min(1, Math.max(0, (Math.abs(turnRad) - Math.PI / 2) / ((40 * Math.PI) / 180)));
  return CORNER_M + (SHARP_CORNER_M - CORNER_M) * t;
}

export interface JourneyPoint {
  x: number;
  y: number;
  z: number;
  /** Cap en rad (`atan2(dz, dx)`), positif vers la droite. */
  heading: number;
  edgeId: string;
}

/** Une route d'un trajet, parcourue dans un sens, placée à la distance `startM` du trajet. */
export interface Leg {
  edge: Edge;
  /** Vrai si la route se parcourt dans son sens de définition (départ → arrivée). */
  forward: boolean;
  startM: number;
  lengthM: number;
  /**
   * Hauteur donnée par les ascenseurs avant cette route, en m (négative après une descente en ascenseur) : le trajet la
   * retranche de l'altitude du monde pour obtenir l'altitude pédalée.
   */
  liftedM?: number;
}

/**
 * Position d'un coureur sur le réseau, la même pour tous les joueurs : la distance d'un trajet, elle, dépend du point de
 * départ et des choix de chacun.
 */
export interface NetPosition {
  edgeId: string;
  forward: boolean;
  /** Abscisse depuis le nœud de départ de la route (dans son sens de définition), en m. */
  s: number;
  /** La route suivante, quand elle est déjà décidée : un autre joueur peut alors arrondir le virage à temps. */
  next?: { edgeId: string; forward: boolean };
}

const wrapPi = (a: number) => {
  let x = (a + Math.PI) % (2 * Math.PI);
  if (x < 0) x += 2 * Math.PI;
  return x - Math.PI;
};

/** Abscisse sur la route, dans son sens de définition, de la distance `d` du trajet. */
export function edgeS(leg: Leg, d: number): number {
  const local = d - leg.startM;
  return leg.forward ? local : leg.lengthM - local;
}

/** Distance du trajet qui correspond à l'abscisse `s` de la route de `leg`. */
export function legDistance(leg: Leg, s: number): number {
  return leg.startM + (leg.forward ? s : leg.lengthM - s);
}

/** Nœud où finit `leg`. */
export function endNodeId(leg: Leg): string {
  return leg.forward ? leg.edge.to.id : leg.edge.from.id;
}

/** Vrai si `edge`, parcourue dans le sens `forward`, part du nœud `nodeId`. */
export function startsAt(edge: Edge, forward: boolean, nodeId: string): boolean {
  return (forward ? edge.from.id : edge.to.id) === nodeId;
}

/** La route d'une liste triée par `startM` qui couvre la distance `d` (la première si `d` tombe avant). */
export function findLeg(legs: readonly Leg[], d: number): Leg {
  let lo = 0;
  let hi = legs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (legs[mid]!.startM <= d) lo = mid;
    else hi = mid - 1;
  }
  return legs[lo]!;
}

/** Point sur la route elle-même, sans arrondir les coins. */
function rawPoint(legAt: (d: number) => Leg, d: number): JourneyPoint {
  const leg = legAt(d);
  const s = edgeS(leg, d);
  const p = leg.edge.pointAt(s);
  // Cap continu (pas par palier de segment) : la caméra qui le suit ne tressaute pas dans les virages serrés.
  const heading = leg.edge.smoothHeadingAt(s) + (leg.forward ? 0 : Math.PI);
  return { x: p.x, y: leg.edge.altitudeAt(s), z: p.z, heading: wrapPi(heading), edgeId: leg.edge.id };
}

/** Demi-angle des virages d'entrée et de sortie d'un demi-tour (voir `uTurnPoint`) : 60°. */
const U_ENTRY = Math.PI / 3;
/**
 * Rayon de la boucle d'un demi-tour, en m : son centre est sur le nœud, `CORNER_M` après l'entrée (le rendu y pose une
 * placette de cette taille, chaussée comprise).
 */
export const U_TURN_R = CORNER_M / (2 * Math.sin(U_ENTRY));

/**
 * Demi-tour au bout d'une route : une raquette, comme sur une placette. Le cycliste s'écarte à droite (60°), fait le
 * tour d'un cercle centré sur le nœud par la gauche (300°), puis revient à droite (60°) sur la route, en sens inverse.
 * Le cap tourne sans à-coup ; l'entrée et la sortie sont au même point, `CORNER_M` avant le nœud.
 */
function uTurnPoint(legAt: (d: number) => Leg, leg: Leg, boundary: number, d: number): JourneyPoint {
  const a = rawPoint(legAt, boundary - CORNER_M);
  const c = rawPoint(legAt, boundary);
  const len = Math.hypot(c.x - a.x, c.z - a.z);
  const h = len > 1e-6 ? Math.atan2(c.z - a.z, c.x - a.x) : a.heading;
  const R = len / (2 * Math.sin(U_ENTRY)) || U_TURN_R;
  const arc = R * U_ENTRY;
  const total = R * (Math.PI + 4 * U_ENTRY);
  const sigma = Math.min(total, Math.max(0, ((d - (boundary - CORNER_M)) / (2 * CORNER_M)) * total));
  // Repère local : u vers l'avant (cap h), v vers la droite ; `local` est le cap relatif.
  let u: number;
  let v: number;
  let local: number;
  if (sigma <= arc) {
    const phi = sigma / R;
    [u, v, local] = [R * Math.sin(phi), R * (1 - Math.cos(phi)), phi];
  } else if (sigma < total - arc) {
    local = U_ENTRY - (sigma - arc) / R;
    const cu = 2 * R * Math.sin(U_ENTRY);
    const cv = R * (1 - 2 * Math.cos(U_ENTRY));
    [u, v] = [cu - R * Math.sin(local), cv + R * Math.cos(local)];
  } else {
    const tau = total - sigma;
    [u, v, local] = [R * Math.sin(tau / R), -R * (1 - Math.cos(tau / R)), -Math.PI - tau / R];
  }
  const [fx, fz] = [Math.cos(h), Math.sin(h)];
  return {
    x: a.x + u * fx - v * fz,
    z: a.z + u * fz + v * fx,
    y: leg.edge.altitudeAt(edgeS(leg, d)),
    heading: wrapPi(h + local),
    edgeId: leg.edge.id,
  };
}

/**
 * Position, altitude et cap à la distance `d` d'un trajet décrit par `legAt`. À moins de `CORNER_M` d'un carrefour, la
 * trajectoire est un arc (courbe de Bézier) qui coupe le coin entre les deux routes : le cycliste tourne, il ne pivote
 * pas sur un angle. L'altitude et la distance n'en sont pas touchées (les bouts de route sont plats).
 *
 * `firstM` : début de la première route connue ; aucun coin n'est arrondi avant. `lastM` : fin de la dernière route
 * connue ; aucun coin n'est arrondi après (la suite n'est pas encore décidée).
 */
export function trackPoint(legAt: (d: number) => Leg, d: number, firstM = 0, lastM = Infinity): JourneyPoint {
  const leg = legAt(d);
  const toStart = d - leg.startM;
  const toEnd = leg.startM + leg.lengthM - d;
  // Le nœud qu'on vient de passer, ou celui qu'on approche : `boundary` est sa distance sur le trajet.
  let boundary: number | undefined;
  if (leg.startM > firstM && toStart < SHARP_CORNER_M) boundary = leg.startM;
  else if (toEnd < SHARP_CORNER_M && leg.startM + leg.lengthM < lastM) boundary = leg.startM + leg.lengthM;
  if (boundary === undefined) return rawPoint(legAt, d);
  // Pas d'arc autour d'un ascenseur : la plateforme ne bouge pas, le cycliste y tourne sur place en montant.
  const other = legAt(boundary === leg.startM ? boundary - 1e-3 : boundary + 1e-3);
  if (leg.edge.isLift || other.edge.isLift) return rawPoint(legAt, d);
  const away = Math.abs(d - boundary);
  if (other.edge === leg.edge && other.forward !== leg.forward) return away < CORNER_M ? uTurnPoint(legAt, leg, boundary, d) : rawPoint(legAt, d);

  // L'angle du coin se lit hors de l'arc le plus large : il ne change pas d'un point à l'autre de l'arc. Une route du
  // ciel garde le coin court, que son rendu dessine (`sky-corners.ts`).
  const sky = leg.edge.def.surface === 'sky' || other.edge.def.surface === 'sky';
  const turn = wrapPi(rawPoint(legAt, boundary + SHARP_CORNER_M).heading - rawPoint(legAt, boundary - SHARP_CORNER_M).heading);
  const reach = sky ? CORNER_M : cornerReach(turn);
  if (away >= reach) return rawPoint(legAt, d);

  const a = rawPoint(legAt, boundary - reach);
  const c = rawPoint(legAt, boundary);
  const b = rawPoint(legAt, boundary + reach);
  const t = (d - (boundary - reach)) / (2 * reach);
  const u = 1 - t;
  const x = u * u * a.x + 2 * u * t * c.x + t * t * b.x;
  const z = u * u * a.z + 2 * u * t * c.z + t * t * b.z;
  const dx = 2 * u * (c.x - a.x) + 2 * t * (b.x - c.x);
  const dz = 2 * u * (c.z - a.z) + 2 * t * (b.z - c.z);
  return { x, z, y: leg.edge.altitudeAt(edgeS(leg, d)), heading: Math.atan2(dz, dx), edgeId: leg.edge.id };
}
