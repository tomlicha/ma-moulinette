/**
 * Réseau routier : des nœuds (carrefours) reliés par des arêtes (routes). Chaque arête est une courbe en plan
 * (x vers l'est, z vers le sud, en m) et un profil d'altitude lisse. Les altitudes aux extrémités sont celles des
 * nœuds, donc le réseau est continu par construction. Les 20 derniers mètres de chaque extrémité sont plats :
 * la pente envoyée au trainer ne saute pas au passage d'un carrefour.
 */
import { VelodromeSite, type VelodromeDef } from './velodrome-track';

export interface NodeDef {
  id: string;
  name: string;
  x: number;
  z: number;
  /** Altitude, en m. */
  altitude: number;
  /** Ce qu'on trouve à ce carrefour : le rendu y pose les bâtiments et les objets du lieu. */
  place?: 'village' | 'mill' | 'summit' | 'viewpoint' | 'harbour' | 'tarn';
  /**
   * Placette de demi-tour : identifiant de la route par laquelle on peut, arrivé ici, repartir en sens inverse (le pied
   * et le haut de l'Alpe d'Huez). Le demi-tour s'ajoute aux autres routes du carrefour.
   */
  turnaround?: string;
  /** Altitude affichée = `altitude` + `datumM` : une vraie montagne posée plus bas dans le monde garde ses vraies cotes. */
  datumM?: number;
}

export interface EdgeDef {
  id: string;
  name: string;
  from: string;
  to: string;
  /** Points de passage en plan (x, z) entre les deux nœuds ; la courbe les traverse. */
  plan: [number, number][];
  /** Altitudes intermédiaires : [fraction de la longueur, altitude en m]. Les extrémités viennent des nœuds. */
  profile: [number, number][];
  /**
   * Tracé exact, du nœud de départ au nœud d'arrivée compris, à suivre tel quel au lieu de lisser `plan` : la piste
   * d'un vélodrome, dont la géométrie est imposée.
   */
  path?: [number, number][];
  /** Route à sens unique : on ne la prend que dans son sens de définition (la piste d'un vélodrome). */
  oneWay?: boolean;
  /**
   * `track` : piste de vélodrome, dessinée par le vélodrome lui-même (ni asphalte, ni piquets, ni parapets).
   * `sky` : route suspendue dans le ciel (la Route arc-en-ciel), qui ne porte pas le sol : elle peut passer au-dessus
   * d'une autre route, pourvu qu'elle en reste à `MIN_CLEARANCE_M` de hauteur.
   * `lift` : un ascenseur, de `from` (en bas) à `to` (en haut), au même endroit ; voir `lift`.
   * `athletics` : la piste d'athlétisme, dessinée par le vélodrome qui l'entoure.
   */
  surface?: 'track' | 'athletics' | 'sky' | 'lift';
  /** Écart du coureur à l'axe de cette route, en m, à la place du couloir habituel (la piste d'athlétisme : 0). */
  laneM?: number;
  /**
   * Ascenseur (`surface: 'lift'`) : la cabine met `durationS` secondes, quoi que fasse le cycliste, à parcourir
   * `lengthM` mètres de trajet (une longueur symbolique, sur la plateforme). La hauteur gagnée n'est pas pédalée : le
   * trajet la retranche de l'altitude de la simulation (voir `Journey.altitudeAt`).
   */
  lift?: {
    lengthM: number;
    durationS: number;
    /**
     * Un téléphérique : de `from` à `to`, ailleurs en plan, le long d'un câble droit d'un pylône à l'autre. `profile`
     * donne alors les têtes de pylône : [fraction de la distance en plan, altitude en m].
     */
    cable?: boolean;
  };
  /** Pente maximale admise sur cette route, en % (défaut `MAX_GRADE_PCT`) : une vraie montagne a ses vraies pentes. */
  maxGradePct?: number;
  /** Écart minimal avec les autres routes et avec elle-même, en m (défaut `MIN_SEPARATION_M`) : des lacets serrés. */
  minSeparationM?: number;
  /** Épingles numérotées, de la dernière en bas à 1 en haut, chacune avec son panneau (les 21 virages). */
  numberedHairpins?: boolean;
  /** Voir `NodeDef.datumM`. */
  datumM?: number;
}

/**
 * Modèle d'un site au bord d'une vraie route : église, chapelle, tour, croix, belvédère, dôme, bâtiment de campus,
 * monument, panneau d'entrée de commune (à la française, blanc bordé de rouge ; au Québec, vert).
 */
export type SiteModel = 'church' | 'chapel' | 'tower' | 'cross' | 'viewpoint' | 'dome' | 'campus' | 'monument' | 'entry-fr' | 'entry-qc';

/**
 * Allure de la chaussée sur un tronçon, là où elle change en vrai : voie rapide (accotement asphalté, glissières,
 * panneaux verts), bretelle, rue de ville (trottoirs, poteaux), route de campagne (ni ligne de rive, accotement de
 * gravier), route de parc sous les arbres. Hors tronçon, la route ordinaire du monde.
 */
export type RoadCharacter = 'highway' | 'ramp' | 'town' | 'country' | 'park';

/** Éléments de décor posés sur une route, repérés par son identifiant et l'abscisse `s` depuis son nœud de départ. */
export type Landmark =
  /**
   * Un lieu réel au bord de la route (OpenStreetMap) : à sa vraie place `x`, `z` dans le monde, rattaché à l'abscisse
   * `s` (la carte, le profil). Un panneau d'entrée se dresse au bord de la chaussée, à `s` : `name` dans le sens de la
   * route, `back` dans l'autre.
   */
  | { kind: 'site'; edge: string; s: number; x: number; z: number; name: string; model: SiteModel; back?: string }
  /**
   * L'allure de la chaussée de `from` à `to`. Une voie rapide et ses bretelles nomment leur route et leurs destinations,
   * pour les panneaux verts : `ahead` dans le sens de la route (« 117 Nord », « Labelle »), `behind` dans l'autre.
   */
  | {
      kind: 'stretch';
      edge: string;
      from: number;
      to: number;
      character: RoadCharacter;
      road?: { ahead: readonly [string, string]; behind: readonly [string, string] };
    }
  /** Un pont réel (OpenStreetMap) de `from` à `to` : tablier, parapets, piles ; la rivière passe dessous. */
  | { kind: 'bridge'; edge: string; from: number; to: number; name?: string }
  | { kind: 'arch'; edge: string; s: number; text: string }
  | { kind: 'marie'; edge: string; s: number }
  /** Richard monte et descend un escalier sur la roue arrière de son vélo. */
  | { kind: 'richard'; edge: string; s: number }
  /** Clôture en bois à droite de la route dans son sens de définition, entre `from` et `to`. */
  | { kind: 'fence'; edge: string; from: number; to: number }
  /** Essence qui borde la route des deux côtés entre `from` et `to` : les érables roux du Col. */
  | { kind: 'grove'; edge: string; from: number; to: number; species: 'maple' };

/**
 * Un plan d'eau : un lac au niveau `level`, de contour `shore`. Le rendu creuse le terrain dedans et dresse la berge
 * autour ; la simulation n'en tient pas compte.
 */
export interface WaterDef {
  id: string;
  name: string;
  /** Altitude de la surface, en m. */
  level: number;
  /** Contour en plan, points (x, z) dans l'ordre, fermé du dernier au premier. */
  shore: [number, number][];
  /**
   * `canal` : un bief étroit aux berges raides et au tracé net, au lieu d'un lac à grève. `river` : un bout de rivière
   * réelle, au tracé net, que la route franchit sur un pont (`Landmark` `bridge`) : le sol s'y creuse sous le tablier.
   */
  kind?: 'canal' | 'river';
}

/** Distance de (x, z) au contour `shore`, en m : négative dans l'eau, positive sur la terre. */
export function shoreDistance(shore: readonly (readonly [number, number])[], x: number, z: number): number {
  let d2 = Infinity;
  let inside = false;
  for (let i = 0, j = shore.length - 1; i < shore.length; j = i++) {
    const ax = shore[j]![0];
    const az = shore[j]![1];
    const ex = shore[i]![0] - ax;
    const ez = shore[i]![1] - az;
    const len2 = ex * ex + ez * ez;
    const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / len2)) : 0;
    const dx = ax + ex * t - x;
    const dz = az + ez * t - z;
    d2 = Math.min(d2, dx * dx + dz * dz);
    if (az > z !== az + ez > z && x < ax + ((z - az) * ex) / ez) inside = !inside;
  }
  return inside ? -Math.sqrt(d2) : Math.sqrt(d2);
}

/**
 * Un parcours : une boucle recommandée dans le réseau. Le cycliste reste libre de la quitter à chaque carrefour, mais
 * c'est la route de la boucle qui est proposée d'office (et que le profil du HUD annonce). Plusieurs parcours se
 * partagent le même monde et se croisent là où leurs boucles passent par les mêmes routes ou carrefours.
 */
export interface CourseDef {
  id: string;
  name: string;
  description: string;
  /** Emoji du parcours, devant son nom dans la description de l'activité Strava. */
  emoji?: string;
  /** Lumière du parcours : plein jour par défaut, coucher de soleil ou nuit étoilée. */
  ambiance?: 'day' | 'sunset' | 'night';
  /** Parcours réservé à un sport (le stade, à la course à pied) ; sans rien, il se fait à vélo comme à pied. */
  sport?: 'run';
  /**
   * Routes de la boucle, dans l'ordre. Chacune se parcourt dans son sens de définition (départ → arrivée), ou en sens
   * inverse si son identifiant est précédé de `-` (voir `guideSteps`), et finit au nœud où commence la suivante ; la
   * dernière ramène au départ de la première. Le parcours part de la première. Une route reprise aussitôt en sens
   * inverse est un demi-tour : il faut une placette (`NodeDef.turnaround`) au nœud.
   */
  guide: string[];
  /**
   * Aller-retour : après la dernière route du guide, on revient par les mêmes routes, en sens inverse, jusqu'au départ.
   * La première route part d'un bout de route (`terminus`) et la dernière y finit : on y fait demi-tour.
   */
  back?: boolean;
  /** Ce que l'accueil dit sous « Monde · » pour ce parcours ; par défaut celui du monde. */
  tagline?: string;
  /** Le même, pendant la saison d'hiver, pour un parcours que la neige couvre (`RealRegion.winter`). */
  winterTagline?: string;
  /** Sources à créditer (tracé OpenStreetMap, relief IGN), affichées avec le parcours. */
  credit?: string;
}

/** Une route d'un parcours, dans son sens de marche. */
export interface CourseLeg {
  edge: Edge;
  forward: boolean;
}

/** Les routes du guide d'un parcours, avec leur sens : `-id` se parcourt en sens inverse. */
export function guideSteps(course: Pick<CourseDef, 'guide'>): { id: string; forward: boolean }[] {
  return course.guide.map((step) => (step.startsWith('-') ? { id: step.slice(1), forward: false } : { id: step, forward: true }));
}

/**
 * Une région au vrai relief, posée dans un monde inventé : l'Alpe d'Huez à l'ouest des Érables, Mont-Tremblant à l'est.
 * Ses routes gardent leurs pentes ; leurs altitudes sont abaissées de `datumM` pour que l'entrée soit à celle de la
 * vallée voisine. Le rendu y lit le relief mesuré (`realTerrainOf`), tourné et déplacé comme le tracé. Les régions d'un
 * monde sont de part et d'autre du pays inventé, en x : leurs fondus ne se chevauchent pas.
 */
/**
 * Fondu le long d'un axe, en m. `[a, b]` : 0 en a, 1 en b et au-delà (a > b : un fondu vers les valeurs décroissantes).
 * `[a, b, c, d]` : une bande, 0 avant a, 1 de b à c, 0 après d.
 */
export type Fade = readonly [number, number] | readonly [number, number, number, number];

export interface RealRegion {
  /** Identifiant du relief mesuré. */
  id: string;
  /** Routes de la région : elles ne soutiennent pas le relief inventé. */
  edges: string[];
  /**
   * Place dans le monde de l'origine des données mesurées, qui y sont tournées de `turns` quarts de tour, sans miroir
   * (voir `regionToWorld`).
   */
  origin: [number, number];
  /**
   * Quarts de tour, dans le sens inverse des aiguilles d'une montre vu du ciel (défaut 1, l'Alpe : leur est devient le
   * nord) ; voir `regionToWorld`.
   */
  turns?: 0 | 1 | 2 | 3;
  /** Altitude mesurée posée à l'altitude 0 du monde, en m. */
  datumM: number;
  /**
   * Abscisses du fondu du relief (voir `Fade`) : à la première, le relief inventé ; à la seconde et au-delà, le relief
   * mesuré. L'Alpe, à l'ouest, a la première plus grande que la seconde ; Montréal, entre l'Alpe et Mont-Tremblant, a
   * une bande de quatre abscisses.
   */
  terrainFadeX: Fade;
  /** Le même fondu en z, pour une région au nord ou au sud du pays inventé (Montréal) ; sans lui, toutes les z. */
  terrainFadeZ?: Fade;
  /** Abscisses où l'image passe de l'exagération du monde (à la première) au relief réel (à la seconde et au-delà), en m. */
  reliefFadeX: Fade;
  /** Le même passage en z ; sans lui, toutes les z. */
  reliefFadeZ?: Fade;
  /** Altitudes mesurées du fond de vallée et de la limite des arbres, en m : les étages de végétation. */
  floorM: number;
  treeLineM: number;
  /**
   * Part des feuillus en couleurs d'automne (érables rouges et orangés, bouleaux jaunes), de 0 à 1 ; les conifères
   * restent verts. Sans elle, la région a ses feuillages d'été.
   */
  fall?: number;
  /** La région se couvre de neige pendant la saison d'hiver (`isWinterSeason`), fondue à sa lisière comme son relief. */
  winter?: boolean;
  /** Le fondu de la neige en x, s'il diffère de celui du relief (`terrainFadeX`) : une neige qui déborde un peu de la région. */
  winterFadeX?: Fade;
  /**
   * La ville : les routes (mesurées ou inventées) où l'allure `'town'` veut dire immeubles et trottoirs, sans prés ni
   * bosquets, et la longueur sur laquelle la ville se fond dans le parc voisin (`'park'`), côté forêt, en m. Sans elle,
   * un tronçon `'town'` n'est qu'une rue de plus (l'Alpe, Mont-Tremblant).
   */
  city?: { edges: readonly string[]; fadeM: number };
}

/**
 * Un point des données mesurées d'une région (x vers l'est, z vers le sud), dans le monde : `turns` quarts de tour
 * (sans miroir), puis `origin`. Un quart de tour (l'Alpe) : leur est devient le nord, leur nord l'ouest.
 */
export function regionToWorld(r: Pick<RealRegion, 'origin' | 'turns'>, x: number, z: number): [number, number] {
  const [rx, rz] = rotate(r.turns ?? 1, x, z);
  return [r.origin[0] + rx, r.origin[1] + rz];
}

/** L'inverse de `regionToWorld`. */
export function regionToLocal(r: Pick<RealRegion, 'origin' | 'turns'>, x: number, z: number): [number, number] {
  return rotate((4 - (r.turns ?? 1)) % 4, x - r.origin[0], z - r.origin[1]);
}

/** (x, z) tourné de `turns` quarts de tour : à chaque quart, l'est vers le nord, le nord vers l'ouest. */
function rotate(turns: number, x: number, z: number): [number, number] {
  switch (turns) {
    case 0:
      return [x, z];
    case 1:
      return [z, -x];
    case 2:
      return [-x, -z];
    default:
      return [-z, x];
  }
}

export interface NetworkDef {
  /** Identifiant du monde, quand le réseau en réunit plusieurs (voir `RoadNetwork.join`). */
  id?: string;
  name: string;
  /** Les régions au vrai relief posées dans le monde. */
  regions?: RealRegion[];
  /** Ce que l'accueil dit du monde sous « Monde · » : sa saison, sa région. Par défaut, son nom. */
  tagline?: string;
  nodes: NodeDef[];
  edges: EdgeDef[];
  /** Première route du trajet. */
  start: { edge: string; forward: boolean };
  landmarks?: Landmark[];
  /** Parcours proposés ; le premier est celui par défaut. */
  courses?: CourseDef[];
  /** Lacs du monde. */
  water?: WaterDef[];
  /** Vélodromes : leurs routes (piste, porte) sont dans `nodes` et `edges`, données par `VelodromeSite.roads()`. */
  velodromes?: VelodromeDef[];
}

export interface PlanPoint {
  x: number;
  z: number;
}

/** Longueur plate au bout de chaque arête, en m. */
export const FLAT_END_M = 20;
/** Pas d'échantillonnage de la courbe en plan, en m. */
const SAMPLE_M = 3;

type Pt = readonly [number, number];

const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Catmull-Rom centripète : passe par les points sans boucle ni dépassement, même aux épingles. */
function catmullRom(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const t1 = Math.sqrt(dist(p0, p1));
  const t2 = t1 + Math.sqrt(dist(p1, p2));
  const t3 = t2 + Math.sqrt(dist(p2, p3));
  const u = t1 + (t2 - t1) * t;
  const mix = (a: Pt, b: Pt, ta: number, tb: number): Pt => {
    const k = (u - ta) / (tb - ta);
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  };
  const a1 = mix(p0, p1, 0, t1);
  const a2 = mix(p1, p2, t1, t2);
  const a3 = mix(p2, p3, t2, t3);
  const b1 = mix(a1, a2, 0, t2);
  const b2 = mix(a2, a3, t1, t3);
  return mix(b1, b2, t1, t2);
}

/** Courbe lissée passant par `pts`, rendue en points espacés d'environ `SAMPLE_M`. */
function smoothCurve(pts: Pt[]): Pt[] {
  const n = pts.length;
  const ext: Pt[] = [
    [2 * pts[0]![0] - pts[1]![0], 2 * pts[0]![1] - pts[1]![1]],
    ...pts,
    [2 * pts[n - 1]![0] - pts[n - 2]![0], 2 * pts[n - 1]![1] - pts[n - 2]![1]],
  ];
  const out: Pt[] = [pts[0]!];
  for (let i = 0; i < n - 1; i++) {
    const steps = Math.max(8, Math.ceil((dist(pts[i]!, pts[i + 1]!) * 1.3) / SAMPLE_M));
    for (let k = 1; k <= steps; k++) out.push(catmullRom(ext[i]!, ext[i + 1]!, ext[i + 2]!, ext[i + 3]!, k / steps));
  }
  return out;
}

/** Lissage de 0 à 1, à dérivée nulle aux deux bouts : la cabine d'un ascenseur part et arrive en douceur. */
export const smoothstep = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/** Index du dernier élément de `xs` (croissant) qui est ≤ `v`, borné à [0, n-2]. */
function segmentOf(xs: number[], v: number): number {
  let lo = 0;
  let hi = xs.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (xs[mid]! <= v) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export class Edge {
  readonly id: string;
  readonly name: string;
  readonly lengthM: number;
  private readonly xs: number[] = [];
  private readonly zs: number[] = [];
  private readonly cum: number[] = [];
  private readonly knotS: number[] = [];
  private readonly knotY: number[] = [];
  private readonly knotD: number[] = [];
  /** Ascenseur : cap d'arrivée sur la plateforme et cap de départ en haut (posés par le réseau, `setLiftHeadings`). */
  private liftIn = 0;
  private liftOut = 0;

  constructor(readonly def: EdgeDef, readonly from: NodeDef, readonly to: NodeDef) {
    this.id = def.id;
    this.name = def.name;
    if (def.surface === 'lift') {
      // Un ascenseur monte à la verticale ; un téléphérique file en ligne droite d'une gare à l'autre.
      if (!def.lift || def.lift.lengthM <= 0 || def.lift.durationS <= 0) throw new Error(`ascenseur ${def.id} : longueur et durée requises`);
      if (!def.lift.cable && dist([from.x, from.z], [to.x, to.z]) > 0.01) throw new Error(`ascenseur ${def.id} : le haut n'est pas au-dessus du bas`);
      this.lengthM = def.lift.lengthM;
      this.xs.push(from.x, to.x);
      this.zs.push(from.z, to.z);
      this.cum.push(0, this.lengthM);
      return;
    }
    if (def.path) {
      const [a, b] = [def.path[0]!, def.path[def.path.length - 1]!];
      if (dist(a, [from.x, from.z]) > 0.01 || dist(b, [to.x, to.z]) > 0.01) throw new Error(`arête ${def.id} : le tracé ne part pas de ${from.id} ou n'arrive pas à ${to.id}`);
    }
    const pts = def.path ?? smoothCurve([[from.x, from.z], ...def.plan, [to.x, to.z]]);
    let total = 0;
    for (let i = 0; i < pts.length; i++) {
      if (i > 0) total += dist(pts[i - 1]!, pts[i]!);
      this.xs.push(pts[i]![0]);
      this.zs.push(pts[i]![1]);
      this.cum.push(total);
    }
    this.lengthM = total;
    this.buildProfile();
  }

  private buildProfile() {
    const L = this.lengthM;
    const { from, to, def } = this;
    if (L < 2 * FLAT_END_M + 10) throw new Error(`arête ${def.id} trop courte (${L.toFixed(0)} m)`);
    const s = [0, FLAT_END_M];
    const y = [from.altitude, from.altitude];
    for (const [f, alt] of def.profile) {
      const at = f * L;
      if (at <= s[s.length - 1]! + 1 || at >= L - FLAT_END_M - 1) {
        throw new Error(`arête ${def.id} : le point d'altitude à ${f} tombe dans une extrémité plate ou hors de l'arête`);
      }
      s.push(at);
      y.push(alt);
    }
    s.push(L - FLAT_END_M, L);
    y.push(to.altitude, to.altitude);

    // Interpolation monotone par morceaux (Fritsch-Butland) : pas de bosse parasite entre deux points d'altitude.
    const n = s.length;
    const h: number[] = [];
    const m: number[] = [];
    for (let k = 0; k < n - 1; k++) {
      h.push(s[k + 1]! - s[k]!);
      m.push((y[k + 1]! - y[k]!) / h[k]!);
    }
    const d: number[] = new Array<number>(n).fill(0);
    for (let k = 1; k < n - 1; k++) {
      const a = m[k - 1]!;
      const b = m[k]!;
      if (a * b > 0) {
        const hp = h[k - 1]!;
        const hn = h[k]!;
        d[k] = (3 * (hp + hn)) / ((2 * hn + hp) / a + (hn + 2 * hp) / b);
      }
    }
    this.knotS.push(...s);
    this.knotY.push(...y);
    this.knotD.push(...d);
  }

  /** Vrai pour un ascenseur (`surface: 'lift'`). */
  get isLift(): boolean {
    return this.def.surface === 'lift';
  }

  /** Ascenseur : caps d'arrivée (en bas) et de départ (en haut), pour que le cycliste tourne sur la plateforme en montant. */
  setLiftHeadings(inHeading: number, outHeading: number): void {
    this.liftIn = inHeading;
    this.liftOut = outHeading;
  }

  private hermite(s: number): { y: number; dy: number } {
    if (this.isLift) {
      // La cabine monte en douceur ; sa « pente » n'a pas de sens physique (le trajet la retranche).
      const t = Math.min(Math.max(s, 0), this.lengthM) / this.lengthM;
      const rise = this.to.altitude - this.from.altitude;
      const u = smoothstep(t);
      const du = (6 * t * (1 - t)) / this.lengthM;
      if (!this.def.lift!.cable) return { y: this.from.altitude + rise * u, dy: rise * du };
      // Le câble va tout droit d'une tête de pylône à la suivante.
      const knots: [number, number][] = [[0, this.from.altitude], ...this.def.profile, [1, this.to.altitude]];
      let k = 0;
      while (k < knots.length - 2 && u > knots[k + 1]![0]) k++;
      const [[u0, y0], [u1, y1]] = [knots[k]!, knots[k + 1]!];
      return { y: y0 + ((y1 - y0) * (u - u0)) / (u1 - u0), dy: ((y1 - y0) / (u1 - u0)) * du };
    }
    const S = this.knotS;
    const x = Math.min(Math.max(s, 0), this.lengthM);
    const k = segmentOf(S, x);
    const h = S[k + 1]! - S[k]!;
    const t = (x - S[k]!) / h;
    const y0 = this.knotY[k]!;
    const y1 = this.knotY[k + 1]!;
    const d0 = this.knotD[k]!;
    const d1 = this.knotD[k + 1]!;
    const t2 = t * t;
    const t3 = t2 * t;
    return {
      y: (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * d0 + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * d1,
      dy:
        ((6 * t2 - 6 * t) * y0 + (3 * t2 - 4 * t + 1) * h * d0 + (-6 * t2 + 6 * t) * y1 + (3 * t2 - 2 * t) * h * d1) / h,
    };
  }

  /** Altitude à l'abscisse `s` depuis le nœud de départ, en m. */
  altitudeAt(s: number): number {
    return this.hermite(s).y;
  }

  /** Pente exacte (non lissée) à l'abscisse `s`, en %. */
  gradePctAt(s: number): number {
    return this.hermite(s).dy * 100;
  }

  pointAt(s: number): PlanPoint {
    if (this.isLift) {
      // Au même rythme que la hauteur : un câble reste droit, une cabine verticale ne bouge pas en plan.
      const u = smoothstep(Math.min(Math.max(s, 0), this.lengthM) / this.lengthM);
      return { x: this.from.x + (this.to.x - this.from.x) * u, z: this.from.z + (this.to.z - this.from.z) * u };
    }
    const x = Math.min(Math.max(s, 0), this.lengthM);
    const k = segmentOf(this.cum, x);
    const span = this.cum[k + 1]! - this.cum[k]!;
    const t = span > 0 ? (x - this.cum[k]!) / span : 0;
    return {
      x: this.xs[k]! + (this.xs[k + 1]! - this.xs[k]!) * t,
      z: this.zs[k]! + (this.zs[k + 1]! - this.zs[k]!) * t,
    };
  }

  /** Cap en rad dans le sens départ → arrivée : `atan2(dz, dx)`, donc positif en tournant vers la droite (z vers le sud). */
  headingAt(s: number): number {
    if (this.isLift) return this.liftHeadingAt(s);
    const x = Math.min(Math.max(s, 0), this.lengthM);
    const k = segmentOf(this.cum, x);
    return Math.atan2(this.zs[k + 1]! - this.zs[k]!, this.xs[k + 1]! - this.xs[k]!);
  }

  /**
   * Cap continu à l'abscisse `s` : interpolé entre le cap d'un segment (en son milieu) et celui du voisin. `headingAt`
   * avance par paliers, un par segment ; dans un virage serré (la piste d'un vélodrome : 2,6° tous les 2 m), la caméra
   * qui le suit tressaute à chaque palier. Aux bouts de l'arête, c'est le cap du segment, comme `headingAt`.
   */
  smoothHeadingAt(s: number): number {
    if (this.isLift) return this.liftHeadingAt(s);
    const x = Math.min(Math.max(s, 0), this.lengthM);
    const k = segmentOf(this.cum, x);
    const seg = (i: number) => Math.atan2(this.zs[i + 1]! - this.zs[i]!, this.xs[i + 1]! - this.xs[i]!);
    const mid = (i: number) => (this.cum[i]! + this.cum[i + 1]!) / 2;
    const j = x < mid(k) ? k - 1 : k + 1;
    if (j < 0 || j > this.cum.length - 2) return seg(k);
    const t = (x - mid(k)) / (mid(j) - mid(k));
    let d = (seg(j) - seg(k)) % (2 * Math.PI);
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    return seg(k) + d * t;
  }

  /** Ascenseur : le cap tourne de celui de l'arrivée à celui du départ, au rythme de la montée. */
  private liftHeadingAt(s: number): number {
    let d = (this.liftOut - this.liftIn) % (2 * Math.PI);
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    return this.liftIn + d * smoothstep(Math.min(Math.max(s, 0), this.lengthM) / this.lengthM);
  }

  /** Points échantillonnés tous les `stepM` (pour l'index spatial, les tests et le rendu). */
  sample(stepM: number): { s: number; x: number; z: number; altitude: number }[] {
    const n = Math.max(1, Math.round(this.lengthM / stepM));
    const out = [];
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * this.lengthM;
      const p = this.pointAt(s);
      out.push({ s, x: p.x, z: p.z, altitude: this.altitudeAt(s) });
    }
    return out;
  }
}

export class RoadNetwork {
  readonly name: string;
  readonly nodes = new Map<string, NodeDef>();
  readonly edges = new Map<string, Edge>();
  readonly start: { edge: string; forward: boolean };
  readonly landmarks: Landmark[];
  readonly courses: CourseDef[];
  readonly water: WaterDef[];
  readonly velodromes: VelodromeSite[];
  /**
   * Les mondes que ce réseau réunit (`join`), chacun avec ses coordonnées : la simulation, le protocole et le serveur
   * voient un seul réseau, le rendu et les cartes un monde à la fois. Un réseau simple est son propre et unique monde.
   */
  readonly worlds: readonly RoadNetwork[];
  private readonly incidentTo = new Map<string, Edge[]>();
  private readonly worldByEdge = new Map<string, RoadNetwork>();
  /** Tronçons (`stretch`) par route, indexés à la première demande (`characterAt`). */
  private stretches?: Map<string, Extract<Landmark, { kind: 'stretch' }>[]>;

  /**
   * Réunit des mondes en un seul réseau logique. Leurs routes, carrefours et parcours gardent leur identifiant, qui doit
   * être unique d'un monde à l'autre, et leur ordre : un monde ajouté en fin de liste ne change pas le rang des routes
   * des autres (le protocole désigne une route par son rang). Les routes sont partagées avec les mondes, pas recopiées.
   */
  static join(name: string, worlds: RoadNetwork[]): RoadNetwork {
    const ids = worlds.map((w) => w.def.id);
    if (ids.some((id) => !id) || new Set(ids).size !== ids.length) throw new Error('réunion de mondes : chacun un identifiant unique');
    const all = <T>(pick: (d: NetworkDef) => T[] | undefined) => worlds.flatMap((w) => pick(w.def) ?? []);
    const def: NetworkDef = {
      name,
      start: worlds[0]!.start,
      nodes: all((d) => d.nodes),
      edges: all((d) => d.edges),
      landmarks: all((d) => d.landmarks),
      courses: all((d) => d.courses),
      water: all((d) => d.water),
      velodromes: all((d) => d.velodromes),
    };
    for (const [kind, list] of [['carrefour', def.nodes], ['route', def.edges], ['parcours', def.courses ?? []]] as const) {
      const seen = new Set<string>();
      for (const { id } of list) {
        if (seen.has(id)) throw new Error(`réunion de mondes : ${kind} ${id} en double`);
        seen.add(id);
      }
    }
    return new RoadNetwork(def, worlds);
  }

  constructor(readonly def: NetworkDef, worlds?: RoadNetwork[]) {
    this.name = def.name;
    this.start = def.start;
    this.landmarks = def.landmarks ?? [];
    this.courses = def.courses ?? [];
    this.water = def.water ?? [];
    this.velodromes = (def.velodromes ?? []).map((v) => new VelodromeSite(v));
    this.worlds = worlds ?? [this];
    const built = new Map<string, Edge>();
    for (const w of worlds ?? []) {
      for (const e of w.edges.values()) {
        built.set(e.id, e);
        this.worldByEdge.set(e.id, w);
      }
    }
    for (const n of def.nodes) {
      this.nodes.set(n.id, n);
      this.incidentTo.set(n.id, []);
    }
    for (const e of def.edges) {
      const a = this.nodes.get(e.from);
      const b = this.nodes.get(e.to);
      if (!a || !b) throw new Error(`arête ${e.id} : nœud inconnu`);
      const edge = built.get(e.id) ?? new Edge(e, a, b);
      this.edges.set(e.id, edge);
      this.worldByEdge.set(e.id, this.worldByEdge.get(e.id) ?? this);
      this.incidentTo.get(a.id)!.push(edge);
      this.incidentTo.get(b.id)!.push(edge);
    }
    for (const e of this.edges.values()) {
      if (!e.isLift) continue;
      if (e.def.lift!.cable) {
        const along = Math.atan2(e.to.z - e.from.z, e.to.x - e.from.x);
        e.setLiftHeadings(along, along);
        continue;
      }
      // Cap d'arrivée : celui de la route qui mène au pied ; cap de départ : celui de la route qui part d'en haut.
      const below = this.incidentTo.get(e.from.id)!.find((o) => o !== e);
      const above = this.incidentTo.get(e.to.id)!.find((o) => o !== e);
      const inH = below ? (below.to.id === e.from.id ? below.headingAt(below.lengthM) : below.headingAt(0) + Math.PI) : 0;
      const outH = above ? (above.from.id === e.to.id ? above.headingAt(0) : above.headingAt(above.lengthM) + Math.PI) : inH;
      e.setLiftHeadings(inH, outH);
    }
    if (!this.edges.has(def.start.edge)) throw new Error(`départ : arête ${def.start.edge} inconnue`);
    for (const c of this.courses) {
      if (c.guide.length < (c.back ? 1 : 2)) throw new Error(`parcours ${c.id} : au moins deux routes`);
      const steps = guideSteps(c);
      if (c.back && steps.some((s) => !s.forward)) throw new Error(`parcours ${c.id} : un aller-retour ne prend ses routes que dans leur sens`);
      steps.forEach(({ id, forward }, i) => {
        const e = this.edges.get(id);
        if (!e) throw new Error(`parcours ${c.id} : route ${id} inconnue`);
        if (c.back && i === steps.length - 1) return;
        const step = steps[(i + 1) % steps.length]!;
        const next = this.edges.get(step.id);
        if (!next) throw new Error(`parcours ${c.id} : route suivant ${id} inconnue`);
        const end = forward ? e.to : e.from;
        const start = step.forward ? next.from : next.to;
        if (end.id !== start.id) throw new Error(`parcours ${c.id} : ${id} finit en ${end.id} mais ${next.id} part de ${start.id}`);
        // La même route aussitôt en sens inverse : un demi-tour, qui demande une placette.
        if (next === e && step.forward !== forward && end.turnaround !== e.id) throw new Error(`parcours ${c.id} : demi-tour sur ${id} sans placette en ${end.id}`);
      });
      if (c.back) {
        const first = this.edges.get(c.guide[0]!)!;
        const last = this.edges.get(c.guide[c.guide.length - 1]!)!;
        if (first.from.turnaround !== first.id || last.to.turnaround !== last.id) throw new Error(`parcours ${c.id} : un aller-retour part d'une placette de demi-tour et finit à une autre`);
      }
    }
    for (const l of this.landmarks) {
      const e = this.edges.get(l.edge);
      if (!e) throw new Error(`repère ${l.kind} : arête ${l.edge} inconnue`);
      const ends = 'from' in l ? [l.from, l.to] : [l.s];
      if (ends.some((s) => s < 0 || s > e.lengthM)) throw new Error(`repère ${l.kind} sur ${l.edge} hors de la route (${e.lengthM.toFixed(0)} m)`);
    }
  }

  /** L'allure de la chaussée de la route `edgeId` à l'abscisse `s` ; `undefined` : la route ordinaire. */
  characterAt(edgeId: string, s: number): RoadCharacter | undefined {
    if (!this.stretches) {
      this.stretches = new Map();
      for (const l of this.landmarks) {
        if (l.kind !== 'stretch') continue;
        const list = this.stretches.get(l.edge) ?? [];
        list.push(l);
        this.stretches.set(l.edge, list);
      }
    }
    return this.stretches.get(edgeId)?.find((l) => s >= l.from && s <= l.to)?.character;
  }

  /** Le parcours d'identifiant `id`, sinon le premier. */
  course(id?: string): CourseDef | undefined {
    return this.courses.find((c) => c.id === id) ?? this.courses[0];
  }

  /**
   * Longueur de la boucle d'un parcours et total de ses montées pédalées (échantillonné tous les 20 m), en m : la
   * hauteur donnée par un ascenseur n'y compte pas.
   */
  courseStats(course: CourseDef): { lengthM: number; climbM: number } {
    let lengthM = 0;
    let climbM = 0;
    for (const { edge: e, forward } of this.courseLegs(course)) {
      lengthM += e.lengthM;
      if (e.isLift) continue;
      const alts = e.sample(20).map((p) => p.altitude);
      if (!forward) alts.reverse();
      for (let i = 1; i < alts.length; i++) climbM += Math.max(0, alts[i]! - alts[i - 1]!);
    }
    return { lengthM, climbM };
  }

  /** Les routes d'une boucle, dans l'ordre et dans leur sens de marche : le retour d'un aller-retour compris. */
  courseLegs(course: CourseDef): CourseLeg[] {
    const out: CourseLeg[] = guideSteps(course).map(({ id, forward }) => ({ edge: this.edges.get(id)!, forward }));
    if (course.back) for (let i = course.guide.length - 1; i >= 0; i--) out.push({ edge: out[i]!.edge, forward: false });
    return out;
  }

  /** Le monde du parcours `courseId` (du premier parcours sans identifiant connu). */
  worldOf(courseId?: string): RoadNetwork {
    const course = this.course(courseId);
    return (course && this.worldOfEdge(guideSteps(course)[0]!.id)) ?? this.worlds[0]!;
  }

  /** Le monde de la route `edgeId`, `undefined` si elle n'est pas de ce réseau. */
  worldOfEdge(edgeId: string): RoadNetwork | undefined {
    return this.worldByEdge.get(edgeId);
  }

  /** Routes qui touchent le nœud, triées par identifiant. */
  incident(nodeId: string): Edge[] {
    return [...(this.incidentTo.get(nodeId) ?? [])].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  get lengthM(): number {
    let t = 0;
    for (const e of this.edges.values()) t += e.lengthM;
    return t;
  }

  /** Boîte englobante en plan. */
  bounds(): { minX: number; maxX: number; minZ: number; maxZ: number } {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const e of this.edges.values()) {
      for (const p of e.sample(20)) {
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minZ = Math.min(minZ, p.z);
        maxZ = Math.max(maxZ, p.z);
      }
    }
    return { minX, maxX, minZ, maxZ };
  }
}

/* ---------- Contrôle de cohérence ---------- */

export const MAX_GRADE_PCT = 10;
/** Écart minimal entre deux routes qui ne se touchent pas, en m. */
export const MIN_SEPARATION_M = 60;
/** Écart minimal entre deux routes qui partent du même carrefour, mesuré au-delà de `JUNCTION_ZONE_M`, en m. */
const MIN_SIBLING_SEPARATION_M = 40;
const JUNCTION_ZONE_M = 100;
/** Angle minimal entre deux routes d'un même carrefour, en degrés. */
export const MIN_JUNCTION_ANGLE_DEG = 35;
export const MIN_EDGE_M = 150;
/** Écart minimal entre une route et la rive d'un lac, en m : la place de la berge. */
export const MIN_SHORE_M = 18;
/** Une route à moins de `SHORE_ZONE_M` d'un lac doit le dominer d'au moins `MIN_FREEBOARD_M`. */
const SHORE_ZONE_M = 150;
export const MIN_FREEBOARD_M = 1;
/**
 * Une route du ciel (`sky`) peut passer au-dessus ou au-dessous d'une autre route, et d'elle-même (la Spirale), sans
 * l'écart en plan exigé, pourvu qu'elles restent au moins à cette hauteur l'une de l'autre, en m.
 */
export const MIN_CLEARANCE_M = 30;

/**
 * Liste les défauts du réseau ; vide s'il est jouable. Les tests l'exigent vide, et le rendu s'y fie. Un ascenseur
 * n'est pas une route : ni longueur minimale, ni pente, ni écart, ni angle ; il compte seulement pour les culs-de-sac.
 */
export function validateNetwork(net: RoadNetwork): string[] {
  const issues: string[] = [];
  const edges = [...net.edges.values()].filter((e) => !e.isLift);
  const separation = (e: Edge) => e.def.minSeparationM ?? MIN_SEPARATION_M;

  for (const e of edges) {
    if (e.lengthM < MIN_EDGE_M) issues.push(`${e.id} : ${e.lengthM.toFixed(0)} m, moins de ${MIN_EDGE_M} m`);
    const maxGrade = e.def.maxGradePct ?? MAX_GRADE_PCT;
    let worst = 0;
    for (let s = 0; s <= e.lengthM; s += 5) worst = Math.max(worst, Math.abs(e.gradePctAt(s)));
    if (worst > maxGrade) issues.push(`${e.id} : pente maximale ${worst.toFixed(1)} % (plafond ${maxGrade} %)`);
  }

  for (const n of net.nodes.values()) {
    const degree = net.incident(n.id).length;
    if (degree < 2 && !n.turnaround) issues.push(`${n.id} : cul-de-sac (${degree} route)`);
    const around = net.incident(n.id).filter((e) => !e.isLift);
    const headings = around.map((e) => (e.from.id === n.id ? e.headingAt(0) : e.headingAt(e.lengthM) + Math.PI));
    for (let i = 0; i < headings.length; i++) {
      for (let j = i + 1; j < headings.length; j++) {
        let d = Math.abs(headings[i]! - headings[j]!) % (2 * Math.PI);
        if (d > Math.PI) d = 2 * Math.PI - d;
        const deg = (d * 180) / Math.PI;
        if (deg < MIN_JUNCTION_ANGLE_DEG) {
          issues.push(`${n.id} : ${around[i]!.id} et ${around[j]!.id} partent à ${deg.toFixed(0)}° l'une de l'autre`);
        }
      }
    }
  }

  const samples = edges.map((e) => e.sample(10));
  // Boîte de chaque route : deux routes dont les boîtes sont plus éloignées que l'écart exigé n'ont pas à être comparées
  // point à point (avec l'Alpe et ses 14 km, ce serait des millions de distances pour rien).
  const boxes = samples.map((pts) => ({
    minX: Math.min(...pts.map((p) => p.x)),
    maxX: Math.max(...pts.map((p) => p.x)),
    minZ: Math.min(...pts.map((p) => p.z)),
    maxZ: Math.max(...pts.map((p) => p.z)),
  }));
  const boxGap = (a: (typeof boxes)[number], b: (typeof boxes)[number]) =>
    Math.hypot(Math.max(a.minX - b.maxX, 0, b.minX - a.maxX), Math.max(a.minZ - b.maxZ, 0, b.minZ - a.maxZ));
  for (let i = 0; i < edges.length; i++) {
    for (let j = i; j < edges.length; j++) {
      const a = edges[i]!;
      const b = edges[j]!;
      // Au-dessus d'une route du ciel ou au-dessous, seuls comptent les points trop proches en hauteur.
      const stacked = a.def.surface === 'sky' || b.def.surface === 'sky';
      const apart = (p: { altitude: number }, q: { altitude: number }) => stacked && Math.abs(p.altitude - q.altitude) >= MIN_CLEARANCE_M;
      if (i === j) {
        let min2 = Infinity;
        for (const p of samples[i]!) {
          for (const q of samples[i]!) {
            const d2 = (p.x - q.x) * (p.x - q.x) + (p.z - q.z) * (p.z - q.z);
            if (d2 < min2 && Math.abs(p.s - q.s) > 300 && !apart(p, q)) min2 = d2;
          }
        }
        const min = Math.sqrt(min2);
        if (min < separation(a)) issues.push(`${a.id} : elle se rapproche d'elle-même à ${min.toFixed(0)} m`);
        continue;
      }
      if (boxGap(boxes[i]!, boxes[j]!) >= Math.max(separation(a), separation(b))) continue;
      const shared = [a.from.id, a.to.id].filter((id) => id === b.from.id || id === b.to.id);
      const zone = (e: Edge, s: number) => {
        let near = Infinity;
        for (const id of shared) {
          if (e.from.id === id) near = Math.min(near, s);
          if (e.to.id === id) near = Math.min(near, e.lengthM - s);
        }
        return near;
      };
      let min2 = Infinity;
      for (const p of samples[i]!) {
        if (shared.length && zone(a, p.s) < JUNCTION_ZONE_M) continue;
        for (const q of samples[j]!) {
          const d2 = (p.x - q.x) * (p.x - q.x) + (p.z - q.z) * (p.z - q.z);
          if (d2 >= min2 || (shared.length && zone(b, q.s) < JUNCTION_ZONE_M) || apart(p, q)) continue;
          min2 = d2;
        }
      }
      const min = Math.sqrt(min2);
      const apartM = Math.min(separation(a), separation(b));
      const need = shared.length ? Math.min(MIN_SIBLING_SEPARATION_M, apartM) : apartM;
      if (min < need) issues.push(`${a.id} et ${b.id} : ${min.toFixed(0)} m d'écart, moins de ${need} m`);
    }
  }

  // Lacs : aucune route dans l'eau ni au ras de la rive, et la chaussée au-dessus de la surface.
  for (const w of net.water) {
    if (w.shore.length < 3) issues.push(`${w.id} : contour de moins de trois points`);
    edges.forEach((e, i) => {
      let nearest = Infinity;
      let lowest = Infinity;
      for (const p of samples[i]!) {
        const d = shoreDistance(w.shore, p.x, p.z);
        nearest = Math.min(nearest, d);
        if (d < SHORE_ZONE_M) lowest = Math.min(lowest, p.altitude - w.level);
      }
      // Une rivière passe sous un pont : la route la franchit, seul compte qu'elle reste au-dessus de l'eau.
      if (nearest < MIN_SHORE_M && w.kind !== 'river') issues.push(`${e.id} : à ${nearest.toFixed(0)} m de la rive de ${w.id}, moins de ${MIN_SHORE_M} m`);
      if (lowest < MIN_FREEBOARD_M) issues.push(`${e.id} : ${lowest.toFixed(1)} m au-dessus de ${w.id}, moins de ${MIN_FREEBOARD_M} m`);
    });
  }
  return issues;
}
