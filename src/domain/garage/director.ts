import { SPOTS, type GarageItem, type SpotId } from './layout';
import { routeTo, type Point } from './route';

/**
 * Le metteur en scène du garage de l'accueil (docs/design/accueil-garage.md, « Les gestes du personnage ») : il reçoit des
 * demandes (aller voir un objet, aller chercher un appareil au placard, écrire une séance au tableau, monter sur le vélo), les enchaîne une à
 * une et dit, à chaque pas de temps, où est le personnage, ce qu'il fait, si la porte du placard est ouverte et ce qui
 * est écrit au tableau. La vue 3D ne fait que jouer ce qu'il rend ; rien ici ne dépend de l'horloge ni de l'écran.
 */

export type GarageAct = 'idle' | 'reach' | 'carry' | 'write' | 'unhook' | 'push' | 'straddle' | 'wait' | 'ride';

/** `ready` : il attend à la porte, pied à terre ; `gone` : il a passé `OUT_Z`, la caméra est dehors. */
export type GarageEvent = { kind: 'installed'; item: GarageItem } | { kind: 'mounted' } | { kind: 'ready' } | { kind: 'gone' };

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
  /** Ouverture des portes du placard, de 0 à 1. */
  doorOpen: number;
  /** Le carton dans les bras, s'il en porte un. */
  carrying: GarageItem | null;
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
/** Durées, en s : ouvrir ou fermer le placard, saisir le carton, poser l'appareil, écrire la séance. */
export const DOOR_S = 0.5;
export const TAKE_S = 0.45;
export const INSTALL_S = 0.35;
export const WRITE_S = 2.4;
/** Départ vers la route : décrocher le vélo, l'enjamber (s) ; accélération en partant (m/s²) ; trot jusqu'à la porte en course à pied (m/s). */
export const UNHOOK_S = 0.4;
export const STRADDLE_S = 0.6;
export const RIDE_ACCEL = 1.2;
export const TROT_SPEED = 1.8;
/** Le vélo poussé, à sa droite, en m ; il est sorti (`gone`) passé ce z ; la caméra rejoint la poursuite en ce temps (s). */
export const BIKE_SIDE_M = 0.32;
export const OUT_Z = -3.4;
export const CHASE_S = 1.2;

/** Une destination, ou `back` : là où il retourne après un geste (devant l'objet qu'on regarde, sinon au mur). */
type Target = SpotId | 'back';

type Step =
  | { k: 'walk'; to: Target; path?: Point[] }
  | { k: 'face'; to: Target }
  | { k: 'door'; open: boolean; t: number }
  | { k: 'await'; item: GarageItem }
  | { k: 'take'; item: GarageItem; t: number }
  | { k: 'install'; item: GarageItem; t: number }
  | { k: 'write'; key: string; t: number }
  | { k: 'mount' };

interface Task {
  kind: 'fetch' | 'write' | 'mount' | 'visit';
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
  private carrying: GarageItem | null = null;
  private board = { key: '', reveal: 1 };
  private queue: Task[] = [];
  private current: Task | undefined;
  /** L'objet devant lequel il reste tant qu'on s'en sert. */
  private staying: SpotId | undefined;
  private readonly results = new Map<GarageItem, boolean>();
  private events: GarageEvent[] = [];

  /** Ce qui est au tableau au départ, déjà écrit (pas de geste). */
  setBoard(key: string): void {
    this.board = { key, reveal: 1 };
  }

  /** Aller chercher un appareil au placard ; il l'attend porte ouverte jusqu'à `fetchResult`. */
  fetch(item: GarageItem): void {
    if (this.current?.item === item || this.queue.some((t) => t.item === item)) return;
    this.results.delete(item);
    this.queue.push({ kind: 'fetch', item, steps: [...goTo('locker'), { k: 'door', open: true, t: 0 }, { k: 'await', item }] });
  }

  /** L'appareil a été trouvé (`ok`) ou la recherche a échoué : il revient avec, ou les mains vides. */
  fetchResult(item: GarageItem, ok: boolean): void {
    this.results.set(item, ok);
  }

  /** Écrire au tableau ce que désigne `key` ; une écriture qui n'a pas commencé prend la dernière demande. */
  write(key: string): void {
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

  /** On a fini avec l'objet : il retourne s'adosser au mur. */
  leave(): void {
    if (this.staying === undefined) return;
    this.staying = undefined;
    this.dropVisits();
    this.queue.push({ kind: 'visit', steps: goTo('back') });
  }

  /** Monter sur le vélo : il laisse le reste et y va ; l'événement `mounted` dit qu'il y est. */
  mount(): void {
    this.staying = undefined;
    this.dropVisits();
    this.queue = this.queue.filter((t) => t.kind === 'fetch'); // un appareil promis arrive quand même
    this.queue.push({ kind: 'mount', steps: [...goTo('bike'), { k: 'mount' }] });
  }

  /**
   * Départ vers la route. Vélo : il va au vélo, le décroche, le pousse jusqu'à la porte (`exit`), l'enjambe et attend pied à
   * terre (`ready`, plus `busy`). Course : il trottine jusqu'à la porte et attend debout. La porte se lève dès le départ.
   */
  depart(_sport: 'bike' | 'run'): void {
    throw new Error('à faire');
  }

  /** Il part, seulement s'il attend à la porte : il sort tout droit en accélérant, `gone` passé `OUT_Z`. */
  go(): void {
    throw new Error('à faire');
  }

  /** « Annuler » : le vélo revient sur le trainer d'un coup, la porte se referme, il retourne au mur. */
  cancelDepart(): void {
    throw new Error('à faire');
  }

  /** Il attend à la porte, prêt à partir. */
  get waiting(): boolean {
    return false;
  }

  get busy(): boolean {
    return !!this.current || this.queue.length > 0;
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
      carrying: this.carrying,
      board: { ...this.board },
      events: this.events,
      busy: this.busy,
      atHome: this.x === SPOTS.home.x && this.z === SPOTS.home.z,
      bike: { on: 'trainer' },
      exitDoor: false,
      chase: 0,
      waitS: 0,
    };
  }

  private writeSteps(key: string): Step[] {
    return [...goTo('board'), { k: 'write', key, t: 0 }, ...goTo('back')];
  }

  private dropVisits(): void {
    this.queue = this.queue.filter((t) => t.kind !== 'visit');
    if (this.current?.kind === 'visit') this.current = undefined;
  }

  private spot(to: Target) {
    return SPOTS[to === 'back' ? (this.staying ?? 'home') : to];
  }

  private act(): GarageAct {
    const s = this.current?.steps[0];
    if (s?.k === 'write') return 'write';
    if (s?.k === 'take') return 'reach';
    if (this.carrying) return 'carry';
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
          this.turn(heading, slice);
          const align = Math.max(0, (Math.cos(angleTo(this.yaw, heading)) - PIVOT_COS) / (1 - PIVOT_COS));
          const brake = step.path.length === 1 ? Math.sqrt(ARRIVE_SPEED ** 2 + 2 * BRAKE * dist) : WALK_SPEED;
          this.pace = Math.min(this.pace + ACCEL * slice, WALK_SPEED * align, brake);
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
        this.turn(yaw, dt);
        return { used: Math.min(dt, d / TURN_RATE), finished: this.yaw === yaw };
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
        this.current!.steps = ok
          ? [step, { k: 'take', item: step.item, t: 0 }, { k: 'door', open: false, t: 0 }, ...goTo('back'), { k: 'install', item: step.item, t: 0 }]
          : [step, { k: 'door', open: false, t: 0 }, ...goTo('back')];
        return { used: 0, finished: true };
      }
      case 'take':
      case 'install': {
        const total = step.k === 'take' ? TAKE_S : INSTALL_S;
        const used = Math.min(dt, total - step.t);
        step.t += used;
        const finished = step.t >= total;
        if (finished && step.k === 'take') this.carrying = step.item;
        if (finished && step.k === 'install') {
          this.carrying = null;
          this.events.push({ kind: 'installed', item: step.item });
        }
        return { used, finished };
      }
      case 'write': {
        if (step.t === 0) this.board = { key: step.key, reveal: 0 };
        const used = Math.min(dt, WRITE_S - step.t);
        step.t += used;
        this.board.reveal = Math.min(1, step.t / WRITE_S);
        return { used, finished: step.t >= WRITE_S };
      }
      case 'mount':
        this.events.push({ kind: 'mounted' });
        return { used: 0, finished: true };
    }
  }

  private turn(target: number, dt: number) {
    const d = angleTo(this.yaw, target);
    const step = Math.sign(d) * Math.min(Math.abs(d), TURN_RATE * dt);
    this.yaw = this.yaw + step;
    if (Math.abs(angleTo(this.yaw, target)) < 1e-3) this.yaw = target;
  }
}
