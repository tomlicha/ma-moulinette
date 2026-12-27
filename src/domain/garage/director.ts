import { FIT_S, type FitGesture } from './fit';
import { OBJECTS, SPOTS, type GarageItem, type SpotId } from './layout';
import { passagePose } from './portal';

import { routeTo, type Point } from './route';

/**
 * Le metteur en scène du garage de l'accueil (docs/design/accueil-garage.md, « Les gestes du personnage ») : il reçoit des
 * demandes (aller voir un objet, installer un appareil au vélo ou aux chaussures, écrire une séance au tableau, monter sur le vélo), les enchaîne une à
 * une et dit, à chaque pas de temps, où est le personnage, ce qu'il fait, si la penderie est ouverte et ce qui
 * est écrit au tableau. La vue 3D ne fait que jouer ce qu'il rend ; rien ici ne dépend de l'horloge ni de l'écran.
 */

export type GarageAct = 'idle' | 'tend' | 'model' | 'fit' | 'write' | 'unhook' | 'push' | 'straddle' | 'wait' | 'ride';

/** `ready` : il attend à la porte, pied à terre ; `gone` : arrêté à la place du passage, le pied posé, la caméra passe la porte (portal.ts). */
export type GarageEvent = { kind: 'installed'; item: GarageItem } | { kind: 'ready' } | { kind: 'gone' };

/** Le vélo : sur son trainer, à la main (poussé), ou monté ; hors du trainer, sa place au sol et son cap. */
export type BikePlace = { on: 'trainer' } | { on: 'hand' | 'ridden'; x: number; z: number; yaw: number };

export interface GarageFrame {
  x: number;
  z: number;
  /** Cap du personnage : 0 face à la caméra, π vers le mur du fond. */
  yaw: number;
  /** Vitesse de marche, en m/s (0 à l'arrêt) : la vue en tire l'allure et la foulée. */
  speed: number;
  /** Vitesse à laquelle il tourne, en rad/s : tourné sur place, il piétine. */
  turn: number;
  act: GarageAct;
  /** Ouverture des portes de la penderie, de 0 à 1. */
  doorOpen: number;
  /** Ce qui est écrit au tableau (`key` choisie par l'appelant) et la part déjà tracée, de 0 à 1. */
  board: { key: string; reveal: number };
  /** Ce qui vient d'arriver pendant ce pas de temps. */
  events: GarageEvent[];
  /** Un geste est en cours ou attend son tour. */
  busy: boolean;
  /** Il est à sa place au repos, contre le mur (ailleurs, il reste debout). */
  atHome: boolean;
  /** Où est le vélo (départ vers la route). */
  bike: BikePlace;
  /** La porte du garage doit être levée pour le départ. */
  exitDoor: boolean;
  /** Part de la caméra déjà passée sur la pose de poursuite, de 0 à 1 (il part). */
  chase: number;
  /** Temps passé à attendre pied à terre, en s (gestes de vie de la vue). */
  waitS: number;
  /** L'enjambement du vélo : de 0 (encore à côté) à 1 (assis dessus). */
  mount: number;
  /** Arrivé au départ, il pose le pied à terre : de 0 (sur les pédales) à 1. */
  grounded: number;
  /** Au vestiaire, le geste d'essai en cours et son avancement, de 0 à 1. */
  fit: { gesture: FitGesture; phase: number } | null;
}

/** Vitesse de marche, en m/s ; vitesse à laquelle il se tourne, en rad/s. */
export const WALK_SPEED = 1.15;
export const TURN_RATE = 4.5;
/** Prise d'élan et freinage avant d'arriver, en m/s². */
const ACCEL = 3;
const BRAKE = 2;
/** Allure à laquelle il finit son dernier pas, en m/s. */
const ARRIVE_SPEED = 0.25;
/** Il avance quand le cosinus de l'écart entre son cap et sa route dépasse celui-ci ; en deçà, il pivote. */
const PIVOT_COS = 0.4;
/** Pas de calcul de la marche, en s. */
const WALK_DT = 1 / 60;
/** Durées, en s : ouvrir ou fermer la penderie, poser l'appareil, écrire la séance. */
export const DOOR_S = 0.5;
export const INSTALL_S = 0.35;
export const WRITE_S = 2.4;
/** Départ vers la route : décrocher le vélo, l'enjamber (s) ; accélération en partant (m/s²) ; trot jusqu'à la porte en course à pied (m/s). */
export const UNHOOK_S = 0.4;
export const STRADDLE_S = 1.1;
export const RIDE_ACCEL = 1.2;
/** Arrivé : son freinage (m/s²), puis le temps de poser le pied (s). */
export const RIDE_BRAKE = 1.6;
export const PLANT_S = 0.5;
export const TROT_SPEED = 1.8;
/** Le vélo poussé, à sa droite, en m ; la caméra rejoint la poursuite en ce temps (s). */
export const BIKE_SIDE_M = 0.32;
/** En le tenant, il se place à hauteur du guidon : d'autant en avant du pédalier, en m. */
export const BIKE_AHEAD_M = 0.3;
export const CHASE_S = 1.2;
/** Il est parti : la caméra de poursuite, à CHASE_BACK_M derrière lui, passe la porte. */
const PASSAGE_Z = passagePose().z;

/** Allure à laquelle il pousse le vélo, d'un pas pressé, en m/s. */
const PUSH_SPEED = 2.3;
/** En poussant, il prend son élan (m/s²), freine (m/s²) et pivote (rad/s) plus franchement qu'en marchant : du vélo à la porte en 2,5 s. */
const PUSH_ACCEL = 6;
const PUSH_BRAKE = 4.5;
const PUSH_TURN_RATE = 8;
/** Vitesse que la course à pied ne dépasse pas en partant, en m/s. */
const RUN_OUT_MAX = 3;
/**
 * Le trajet du vélo poussé, du support à la porte : un seul virage à gauche, vers le milieu de l'ouverture. Il se tient à
 * la gauche du vélo, qui passe ainsi à l'extérieur du virage, devant le bureau sans le toucher.
 */
const PUSH_PATH: readonly Point[] = [{ x: 1.62, z: -1.14 }];

/** `PUSH_PATH` mené à côté de la place `exit` et au-delà : en enjambant, il y revient (`mountShift`), le vélo au milieu de la porte. */
const pushPath = (): Point[] => [{ ...PUSH_PATH[0]! }, { x: SPOTS.exit.x - BIKE_SIDE_M, z: SPOTS.exit.z - BIKE_AHEAD_M }];

/**
 * À l'avancement `k` (0 à 1) de l'enjambement, où est encore le personnage par rapport au vélo : à `side` m à sa gauche et
 * `ahead` m en avant du pédalier. Il s'en approche pendant que la jambe passe, puis recule sur la selle.
 */
export const mountShift = (k: number): { side: number; ahead: number } => ({
  side: BIKE_SIDE_M * (1 - smoothstep(0.35, 0.95, k)),
  ahead: BIKE_AHEAD_M * (1 - smoothstep(0, 0.9, k)),
});

const smoothstep = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Une destination, ou `back` : là où il retourne après un geste (devant l'objet qu'on regarde, sinon au mur). */
type Target = SpotId | 'back';

type Step =
  /** `cruise` : son allure de croisière (m/s), `pushing` : il pousse le vélo. */
  | { k: 'walk'; to: Target; path?: Point[]; cruise?: number; pushing?: boolean }
  | { k: 'face'; to: Target; pushing?: boolean }
  | { k: 'door'; open: boolean; t: number }
  | { k: 'await'; item: GarageItem }
  | { k: 'install'; item: GarageItem; t: number }
  | { k: 'write'; key: string; t: number }
  | { k: 'unhook'; t: number }
  | { k: 'straddle'; t: number }
  | { k: 'wait'; t: number; announced: boolean }
  | { k: 'ride'; t: number; v: number }
  | { k: 'plant'; t: number }
  | { k: 'fit'; gesture: FitGesture; t: number };

interface Task {
  kind: 'fetch' | 'write' | 'visit' | 'depart' | 'fit' | 'turn';
  steps: Step[];
  item?: GarageItem;
}

const TAU = Math.PI * 2;
/** Écart d'angle ramené dans ]−π, π]. */
const angleTo = (from: number, to: number) => {
  let d = (to - from) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d <= -Math.PI) d += TAU;
  return d;
};

const goTo = (to: Target): Step[] => [
  { k: 'walk', to },
  { k: 'face', to },
];

export class GarageDirector {
  private x = SPOTS.home.x;
  private z = SPOTS.home.z;
  private yaw = SPOTS.home.yaw;
  private speed = 0;
  /** L'élan de la marche en cours, en m/s : gardé quand il change de cap sans s'arrêter. */
  private pace = 0;
  private door = 0;
  private board = { key: '', reveal: 1 };
  private queue: Task[] = [];
  private current: Task | undefined;
  /** L'objet devant lequel il reste tant qu'on s'en sert. */
  private staying: SpotId | undefined;
  private readonly results = new Map<GarageItem, boolean>();
  private events: GarageEvent[] = [];
  /** Le vélo : sur le trainer, à la main, ou monté ; `side` : l'écart à sa droite, en m. */
  private bikeOn: 'trainer' | 'hand' | 'ridden' = 'trainer';
  private side = 0;
  /** Ce dont il devance le pied du vélo, en m. */
  private ahead = 0;
  private departing = false;
  private mountK = 0;
  private sport: 'bike' | 'run' = 'bike';
  private waitS = 0;
  /** Temps écoulé depuis le départ (`go`), en s ; `gone` : il est sorti. */
  private rideS = 0;
  private gone = false;
  private grounded = 0;
  /** Sa fiche est ouverte : il pose là où il est, sans aller nulle part. */
  private posing = false;
  /** Au vestiaire, son cap : face à la caméra (0), ou tourné vers le vélo. */
  private dressYaw = SPOTS.dressing.yaw;

  /** Ce qui est au tableau au départ, déjà écrit (pas de geste). */
  setBoard(key: string): void {
    this.board = { key, reveal: 1 };
  }

  /** Installer un appareil au vélo ou aux chaussures (`at`) : il y va et s'y penche jusqu'à `fetchResult`. */
  fetch(item: GarageItem, at: 'bike' | 'shoes'): void {
    if (this.current?.item === item || this.queue.some((t) => t.item === item)) return;
    this.results.delete(item);
    this.queue.push({ kind: 'fetch', item, steps: [...goTo(at), { k: 'await', item }] });
  }

  /** L'appareil a été trouvé (`ok`) ou la recherche a échoué : il l'installe sur place, ou se relève ; puis il revient. */
  fetchResult(item: GarageItem, ok: boolean): void {
    this.results.set(item, ok);
  }

  /**
   * Écrire au tableau ce que désigne `key` ; une écriture qui n'a pas commencé prend la dernière demande. Au vestiaire ou
   * sa fiche ouverte (on y change de sport), il ne quitte pas sa place : le tableau est à jour sans geste.
   */
  write(key: string): void {
    if (this.posing || this.staying === 'dressing') {
      this.dropKinds('write');
      this.setBoard(key);
      return;
    }
    const waiting = this.queue.find((t) => t.kind === 'write');
    if (waiting) {
      waiting.steps = this.writeSteps(key);
      return;
    }
    if (this.current?.kind !== 'write' && this.board.key === key) return;
    this.queue.push({ kind: 'write', steps: this.writeSteps(key) });
  }

  /**
   * Un objet touché : il y va, à la place de la visite précédente. `stay` : il reste devant jusqu'à `leave` ; sinon il
   * revient de lui-même. Un geste en cours (appareil, tableau) s'achève d'abord.
   */
  visit(to: SpotId, stay = true): void {
    this.dropVisits();
    this.staying = stay ? to : undefined;
    this.queue.push({ kind: 'visit', steps: stay ? goTo(to) : [...goTo(to), ...goTo('back')] });
  }

  /** On a fini avec l'objet : il retourne s'adosser au mur (en refermant la penderie s'il l'avait laissée ouverte). */
  leave(): void {
    if (this.staying === undefined) return;
    this.staying = undefined;
    this.dropVisits();
    this.dropKinds('fit', 'turn');
    this.dressYaw = SPOTS.dressing.yaw;
    const close: Step[] = this.door > 0 ? [{ k: 'door', open: false, t: (1 - this.door) * DOOR_S }] : [];
    this.queue.push({ kind: 'visit', steps: [...close, ...goTo('back')] });
  }

  /**
   * Le vestiaire : il va à la penderie et se retourne face à la caméra, qui vient l'y cadrer ; il y reste jusqu'à `leave`.
   * `instant` (mouvements réduits) : il y est aussitôt.
   */
  dress(instant = false): void {
    this.dropVisits();
    this.dropKinds('fit', 'turn');
    this.staying = 'dressing';
    this.dressYaw = SPOTS.dressing.yaw;
    if (instant) {
      this.x = SPOTS.dressing.x;
      this.z = SPOTS.dressing.z;
      this.yaw = this.dressYaw;
      this.door = 0;
      return;
    }
    this.queue.push({
      kind: 'visit',
      steps: [...goTo('wardrobe'), { k: 'face', to: 'dressing' }], // il reste devant la penderie, qu'il laisse comme elle est
    });
  }

  /** Sa fiche : sans se déplacer (ou son chemin fini), il se redresse et pose jusqu'à `unpose`. */
  pose(): void {
    this.posing = true;
  }

  unpose(): void {
    this.posing = false;
  }

  /** Au vestiaire, un geste d'essai ; il remplace celui en cours ou en attente. */
  fit(gesture: FitGesture): void {
    if (this.staying !== 'dressing') return;
    this.dropKinds('fit');
    this.queue.push({ kind: 'fit', steps: [{ k: 'fit', gesture, t: 0 }] });
  }

  /** Au vestiaire, se tourner vers la caméra ou vers le vélo ; `instant` : sans pivoter (mouvements réduits). */
  turnTo(toward: 'camera' | 'bike', instant = false): void {
    if (this.staying !== 'dressing') return;
    this.dressYaw = toward === 'camera' ? SPOTS.dressing.yaw : bikeYaw();
    this.dropKinds('turn');
    if (instant && this.x === SPOTS.dressing.x && this.z === SPOTS.dressing.z) this.yaw = this.dressYaw;
    else this.queue.push({ kind: 'turn', steps: [{ k: 'face', to: 'dressing' }] });
  }


  /**
   * Départ vers la route. Vélo : il va au vélo, le décroche, le pousse jusqu'à la porte (`exit`), l'enjambe et attend pied à
   * terre (`ready`, plus `busy`). Course : il trottine jusqu'à la porte et attend debout. La porte se lève dès le départ.
   */
  depart(sport: 'bike' | 'run'): void {
    if (this.departing) return;
    if (this.gone) this.resetOutside();
    this.staying = undefined;
    this.dropVisits();
    this.queue = this.queue.filter((t) => t.kind === 'fetch'); // un appareil promis arrive quand même
    this.departing = true;
    this.sport = sport;
    this.waitS = 0;
    // La penderie ouverte (parti du vestiaire en chemin) se referme d'abord.
    const close: Step[] = this.door > 0 ? [{ k: 'door', open: false, t: (1 - this.door) * DOOR_S }] : [];
    const steps: Step[] = [
      ...close,
      ...(sport === 'bike'
        ? ([
            ...goTo('grab'),
            { k: 'unhook', t: 0 },
            { k: 'walk', to: 'exit', path: pushPath(), cruise: PUSH_SPEED, pushing: true },
            { k: 'face', to: 'exit', pushing: true },
            { k: 'straddle', t: 0 },
            { k: 'wait', t: 0, announced: false },
          ] as Step[])
        : ([{ k: 'walk', to: 'exit', cruise: TROT_SPEED }, { k: 'face', to: 'exit' }, { k: 'wait', t: 0, announced: false }] as Step[])),
    ];
    this.queue.push({ kind: 'depart', steps });
  }

  /** Il part, seulement s'il attend à la porte : il sort tout droit, freine, s'arrête à la place du passage (`passagePose`) et pose le pied : `gone`. */
  go(): void {
    if (!this.waiting || !this.current) return;
    this.current.steps = [
      { k: 'ride', t: 0, v: 0 },
      { k: 'plant', t: 0 },
    ];
    this.waitS = 0;
    this.rideS = 0;
  }

  /** « Annuler » : le vélo revient sur le trainer d'un coup, la porte se referme, il retourne au mur. */
  cancelDepart(): void {
    // Une fois parti, on ne revient plus.
    if (!this.departing || this.rideS > 0 || this.current?.steps[0]?.k === 'ride') return;
    this.departing = false;
    this.bikeOn = 'trainer';
    this.side = 0;
    this.ahead = 0;
    this.mountK = 0;
    this.waitS = 0;
    this.queue = this.queue.filter((t) => t.kind !== 'depart');
    if (this.current?.kind === 'depart') this.current = undefined;
    this.queue.push({ kind: 'visit', steps: goTo('back') });
  }

  /**
   * La scène se cache (sortie lancée, accueil quitté) : quoi qu'il en soit du départ (sorti, attendant, monde indisponible),
   * il est de nouveau au mur, le vélo sur son trainer, la porte baissée, pour le prochain retour à l'accueil.
   */
  backHome(): void {
    // Ce qui restait d'une visite (le retour au mur, la penderie à refermer) ne se joue pas au retour : c'est fait.
    const visiting = this.current?.kind === 'visit' || this.queue.some((t) => t.kind === 'visit');
    if (this.staying === undefined && visiting && !this.departing && !this.gone) {
      this.dropKinds('visit', 'fit', 'turn');
      this.x = SPOTS.home.x;
      this.z = SPOTS.home.z;
      this.yaw = SPOTS.home.yaw;
    }
    this.door = 0;
    if (!this.departing && !this.gone) return;
    this.departing = false;
    this.resetOutside();
    this.waitS = 0;
    this.queue = this.queue.filter((t) => t.kind !== 'depart');
    if (this.current?.kind === 'depart') this.current = undefined;
  }

  /** Il attend à la porte, prêt à partir. */
  get waiting(): boolean {
    const s = this.current?.steps[0];
    return s?.k === 'wait' && s.announced;
  }

  get busy(): boolean {
    return !this.waiting && (!!this.current || this.queue.length > 0);
  }

  update(dtS: number): GarageFrame {
    this.events = [];
    let left = Math.max(0, dtS);
    const yawBefore = this.yaw;
    this.speed = 0;
    let walked = false;
    // Plusieurs étapes peuvent tenir dans un même pas : on avance tant qu'il reste du temps et qu'une étape se termine.
    for (let guard = 0; guard < 32; guard++) {
      if (!this.current) {
        this.current = this.queue.shift();
        if (!this.current) break;
      }
      const step = this.current.steps[0];
      if (!step) {
        this.current = undefined;
        continue;
      }
      if (step.k === 'walk') walked = true;
      const r = this.play(step, left);
      if (r === null) break; // l'étape attend (résultat de la recherche) : rien d'autre ne bouge
      left -= r.used;
      if (r.finished) this.current.steps.shift();
      else break;
    }
    if (!walked && dtS > 0) this.pace = 0;
    return {
      x: this.x,
      z: this.z,
      yaw: this.yaw,
      speed: this.speed,
      turn: dtS > 0 ? angleTo(yawBefore, this.yaw) / dtS : 0,
      act: this.act(),
      doorOpen: this.door,
      board: { ...this.board },
      events: this.events,
      busy: this.busy,
      atHome: this.x === SPOTS.home.x && this.z === SPOTS.home.z,
      bike: this.bikePlace(),
      exitDoor: this.departing,
      chase: this.gone || this.rideS > 0 ? smoothstep(0, CHASE_S, this.rideS) : 0,
      waitS: this.waitS,
      mount: this.mountK,
      grounded: this.grounded,
      fit: this.fitNow(),
    };
  }

  /** Le vélo : à la droite du personnage (droite = (−cos cap, sin cap)), à `side` de lui, son pied `ahead` derrière lui. */
  private bikePlace(): BikePlace {
    if (this.bikeOn === 'trainer') return { on: 'trainer' };
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    return { on: this.bikeOn, x: this.x - cos * this.side - sin * this.ahead, z: this.z + sin * this.side - cos * this.ahead, yaw: this.yaw };
  }

  /** Il était sorti : le voilà de nouveau au mur, le vélo sur son trainer. */
  private resetOutside(): void {
    this.x = SPOTS.home.x;
    this.z = SPOTS.home.z;
    this.yaw = SPOTS.home.yaw;
    this.gone = false;
    this.rideS = 0;
    this.grounded = 0;
    this.bikeOn = 'trainer';
    this.side = 0;
    this.ahead = 0;
    this.mountK = 0;
  }

  private writeSteps(key: string): Step[] {
    return [...goTo('board'), { k: 'write', key, t: 0 }, ...goTo('back')];
  }

  private dropVisits(): void {
    this.dropKinds('visit');
  }

  private dropKinds(...kinds: Task['kind'][]): void {
    this.queue = this.queue.filter((t) => !kinds.includes(t.kind));
    if (this.current && kinds.includes(this.current.kind)) this.current = undefined;
  }

  private spot(to: Target) {
    const id = to === 'back' ? (this.staying ?? 'home') : to;
    return id === 'dressing' ? { ...SPOTS.dressing, yaw: this.dressYaw } : SPOTS[id];
  }

  private fitNow(): GarageFrame['fit'] {
    const s = this.current?.steps[0];
    return s?.k === 'fit' ? { gesture: s.gesture, phase: Math.min(1, s.t / FIT_S) } : null;
  }

  /** Au vestiaire ou sa fiche ouverte, sans rien d'autre à faire : il pose. */
  private get modelling(): boolean {
    if (this.current || this.queue.length > 0) return false;
    return this.posing || (this.staying === 'dressing' && this.x === SPOTS.dressing.x && this.z === SPOTS.dressing.z);
  }

  private act(): GarageAct {
    const s = this.current?.steps[0];
    if (this.gone || s?.k === 'plant') return 'ride';
    if ((s?.k === 'walk' || s?.k === 'face') && s.pushing) return 'push';
    if (s?.k === 'unhook' || s?.k === 'straddle' || s?.k === 'wait' || s?.k === 'ride') return s.k;
    if (s?.k === 'write') return 'write';
    if (s?.k === 'await' || s?.k === 'install') return 'tend';
    if (s?.k === 'fit') return 'fit';
    if (this.modelling) return 'model';
    return 'idle';
  }

  /**
   * Joue `step` pendant au plus `dt` secondes : rend le temps utilisé et si l'étape est terminée, ou `null` si elle attend
   * (le résultat de la recherche Bluetooth).
   */
  private play(step: Step, dt: number): { used: number; finished: boolean } | null {
    switch (step.k) {
      case 'walk': {
        step.path ??= routeTo({ x: this.x, z: this.z }, this.spot(step.to));
        let used = 0;
        while (step.path.length) {
          const to = step.path[0]!;
          const dx = to.x - this.x;
          const dz = to.z - this.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 1e-6) {
            step.path.shift();
            continue;
          }
          const slice = Math.min(WALK_DT, dt - used);
          if (slice <= 0) break;
          const heading = Math.atan2(dx, dz);
          this.turn(heading, slice, step.pushing ? PUSH_TURN_RATE : TURN_RATE);
          const align = Math.max(0, (Math.cos(angleTo(this.yaw, heading)) - PIVOT_COS) / (1 - PIVOT_COS));
          const cruise = step.cruise ?? WALK_SPEED;
          const brake = step.path.length === 1 ? Math.sqrt(ARRIVE_SPEED ** 2 + 2 * (step.pushing ? PUSH_BRAKE : BRAKE) * dist) : cruise;
          this.pace = Math.min(this.pace + (step.pushing ? PUSH_ACCEL : ACCEL) * slice, cruise * align, brake);
          const go = Math.min(dist, this.pace * slice);
          this.x += (dx / dist) * go;
          this.z += (dz / dist) * go;
          this.speed = this.pace;
          used += go < dist ? slice : go / this.pace;
          if (go >= dist - 1e-9) {
            this.x = to.x;
            this.z = to.z;
            step.path.shift();
          }
        }
        if (step.path.length) return { used: dt, finished: false };
        this.pace = 0;
        return { used, finished: true };
      }
      case 'face': {
        const { yaw } = this.spot(step.to);
        const d = Math.abs(angleTo(this.yaw, yaw));
        const rate = step.pushing ? PUSH_TURN_RATE : TURN_RATE;
        this.turn(yaw, dt, rate);
        return { used: Math.min(dt, d / rate), finished: this.yaw === yaw };
      }
      case 'door': {
        const used = Math.min(dt, DOOR_S - step.t);
        step.t += used;
        const k = Math.min(1, step.t / DOOR_S);
        this.door = step.open ? k : 1 - k;
        return { used, finished: step.t >= DOOR_S };
      }
      case 'await': {
        const ok = this.results.get(step.item);
        if (ok === undefined) return null;
        this.results.delete(step.item);
        // La suite dépend du résultat ; l'étape d'attente reste en tête, la boucle l'enlève.
        this.current!.steps = ok ? [step, { k: 'install', item: step.item, t: 0 }, ...goTo('back')] : [step, ...goTo('back')];
        return { used: 0, finished: true };
      }
      case 'install': {
        const used = Math.min(dt, INSTALL_S - step.t);
        step.t += used;
        const finished = step.t >= INSTALL_S;
        if (finished) this.events.push({ kind: 'installed', item: step.item });
        return { used, finished };
      }
      case 'write': {
        if (step.t === 0) this.board = { key: step.key, reveal: 0 };
        const used = Math.min(dt, WRITE_S - step.t);
        step.t += used;
        this.board.reveal = Math.min(1, step.t / WRITE_S);
        return { used, finished: step.t >= WRITE_S };
      }
      case 'unhook': {
        const used = Math.min(dt, UNHOOK_S - step.t);
        step.t += used;
        const finished = step.t >= UNHOOK_S;
        if (finished) {
          this.bikeOn = 'hand';
          this.side = BIKE_SIDE_M;
          this.ahead = BIKE_AHEAD_M;
        }
        return { used, finished };
      }
      case 'straddle': {
        this.bikeOn = 'ridden';
        const used = Math.min(dt, STRADDLE_S - step.t);
        step.t += used;
        // Il vient sur le vélo, qui reste où il est : vers sa droite, et en arrière sur la selle.
        this.mountK = Math.min(1, step.t / STRADDLE_S);
        const to = mountShift(this.mountK);
        const right = this.side - to.side;
        const back = this.ahead - to.ahead;
        this.x -= Math.cos(this.yaw) * right + Math.sin(this.yaw) * back;
        this.z += Math.sin(this.yaw) * right - Math.cos(this.yaw) * back;
        this.side = to.side;
        this.ahead = to.ahead;
        const finished = step.t >= STRADDLE_S;
        if (finished) [this.x, this.z] = [SPOTS.exit.x, SPOTS.exit.z]; // sans le reste des arrondis du recul
        return { used, finished };
      }
      case 'wait': {
        if (!step.announced) {
          step.announced = true;
          this.events.push({ kind: 'ready' });
        }
        step.t += dt;
        this.waitS = step.t;
        return { used: dt, finished: false };
      }
      case 'ride': {
        // Tout droit selon son cap : il accélère, puis freine pour s'arrêter pile à la place du passage ; la caméra rejoint
        // la poursuite en `CHASE_S`.
        const top = this.sport === 'run' ? RUN_OUT_MAX : Infinity;
        const rest = this.z - PASSAGE_Z;
        const v1 = Math.min(top, step.v + RIDE_ACCEL * dt, Math.sqrt(ARRIVE_SPEED ** 2 + 2 * RIDE_BRAKE * rest));
        const dist = Math.min(rest, ((step.v + v1) / 2) * dt);
        const sin = Math.sin(this.yaw);
        this.x += Math.abs(sin) < 1e-9 ? 0 : sin * dist;
        this.z += Math.cos(this.yaw) * dist;
        step.v = v1;
        step.t += dt;
        this.rideS = step.t;
        const arrived = dist >= rest - 1e-9;
        if (arrived) this.z = PASSAGE_Z;
        this.speed = arrived ? 0 : v1;
        return { used: dt, finished: arrived };
      }
      case 'fit': {
        const used = Math.min(dt, FIT_S - step.t);
        step.t += used;
        return { used, finished: step.t >= FIT_S };
      }
      case 'plant': {
        const used = Math.min(dt, PLANT_S - step.t);
        step.t += used;
        this.rideS += used;
        this.grounded = Math.min(1, step.t / PLANT_S);
        const finished = step.t >= PLANT_S;
        if (finished) {
          this.gone = true;
          this.events.push({ kind: 'gone' });
        }
        return { used, finished };
      }
    }
  }

  private turn(target: number, dt: number, rate = TURN_RATE) {
    const d = angleTo(this.yaw, target);
    const step = Math.sign(d) * Math.min(Math.abs(d), rate * dt);
    this.yaw = this.yaw + step;
    if (Math.abs(angleTo(this.yaw, target)) < 1e-3) this.yaw = target;
  }
}

/** Le cap qui regarde le vélo depuis la place du vestiaire. */
function bikeYaw(): number {
  const b = OBJECTS.bike;
  return Math.atan2((b.min[0] + b.max[0]) / 2 - SPOTS.dressing.x, (b.min[2] + b.max[2]) / 2 - SPOTS.dressing.z);
}
