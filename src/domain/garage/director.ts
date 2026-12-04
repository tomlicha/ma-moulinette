import { SPOTS, type GarageItem, type SpotId } from './layout';

/**
 * Le metteur en scène du garage de l'accueil (docs/design/accueil-garage.md, « Les gestes du personnage ») : il reçoit des
 * demandes (aller chercher un appareil au placard, écrire une séance au tableau, monter sur le vélo), les enchaîne une à
 * une et dit, à chaque pas de temps, où est le personnage, ce qu'il fait, si la porte du placard est ouverte et ce qui
 * est écrit au tableau. La vue 3D ne fait que jouer ce qu'il rend ; rien ici ne dépend de l'horloge ni de l'écran.
 */

export type GarageAct = 'idle' | 'reach' | 'carry' | 'write';

export type GarageEvent = { kind: 'installed'; item: GarageItem } | { kind: 'mounted' };

export interface GarageFrame {
  x: number;
  z: number;
  /** Cap du personnage : 0 face à la caméra, π vers le mur du fond. */
  yaw: number;
  /** Vitesse de marche, en m/s (0 à l'arrêt) : la vue en tire l'allure et la foulée. */
  speed: number;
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
}

/** Vitesse de marche, en m/s ; vitesse à laquelle il se tourne, en rad/s. */
export const WALK_SPEED = 1.15;
export const TURN_RATE = 6;
/** Durées, en s : ouvrir ou fermer le placard, saisir le carton, poser l'appareil, écrire la séance. */
export const DOOR_S = 0.5;
export const TAKE_S = 0.45;
export const INSTALL_S = 0.35;
export const WRITE_S = 2.4;

type Step =
  | { k: 'walk'; to: SpotId }
  | { k: 'face'; yaw: number }
  | { k: 'door'; open: boolean; t: number }
  | { k: 'await'; item: GarageItem }
  | { k: 'take'; item: GarageItem; t: number }
  | { k: 'install'; item: GarageItem; t: number }
  | { k: 'write'; key: string; t: number }
  | { k: 'mount' };

interface Task {
  kind: 'fetch' | 'write' | 'mount';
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

const home = () => [{ k: 'walk', to: 'home' } as Step, { k: 'face', yaw: SPOTS.home.yaw } as Step];

export class GarageDirector {
  private x = SPOTS.home.x;
  private z = SPOTS.home.z;
  private yaw = SPOTS.home.yaw;
  private speed = 0;
  private door = 0;
  private carrying: GarageItem | null = null;
  private board = { key: '', reveal: 1 };
  private queue: Task[] = [];
  private current: Task | undefined;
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
    this.queue.push({ kind: 'fetch', item, steps: [{ k: 'walk', to: 'locker' }, { k: 'face', yaw: SPOTS.locker.yaw }, { k: 'door', open: true, t: 0 }, { k: 'await', item }] });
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

  /** Monter sur le vélo : il laisse le reste et y va ; l'événement `mounted` dit qu'il y est. */
  mount(): void {
    this.queue = this.queue.filter((t) => t.kind === 'fetch'); // un appareil promis arrive quand même
    this.queue.push({ kind: 'mount', steps: [{ k: 'walk', to: 'bike' }, { k: 'face', yaw: SPOTS.bike.yaw }, { k: 'mount' }] });
  }

  get busy(): boolean {
    return !!this.current || this.queue.length > 0;
  }

  update(dtS: number): GarageFrame {
    this.events = [];
    let left = Math.max(0, dtS);
    this.speed = 0;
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
      const r = this.play(step, left);
      if (r === null) break; // l'étape attend (résultat de la recherche) : rien d'autre ne bouge
      left -= r.used;
      if (r.finished) this.current.steps.shift();
      else break;
    }
    return {
      x: this.x,
      z: this.z,
      yaw: this.yaw,
      speed: this.speed,
      act: this.act(),
      doorOpen: this.door,
      carrying: this.carrying,
      board: { ...this.board },
      events: this.events,
      busy: this.busy,
    };
  }

  private writeSteps(key: string): Step[] {
    return [{ k: 'walk', to: 'board' }, { k: 'face', yaw: SPOTS.board.yaw }, { k: 'write', key, t: 0 }, ...home()];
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
        const to = SPOTS[step.to];
        const dx = to.x - this.x;
        const dz = to.z - this.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 1e-6) return { used: 0, finished: true };
        this.turn(Math.atan2(dx, dz), dt);
        const go = Math.min(dist, WALK_SPEED * dt);
        this.x += (dx / dist) * go;
        this.z += (dz / dist) * go;
        this.speed = WALK_SPEED;
        if (go >= dist - 1e-9) {
          this.x = to.x;
          this.z = to.z;
          return { used: go / WALK_SPEED, finished: true };
        }
        return { used: dt, finished: false };
      }
      case 'face': {
        const d = Math.abs(angleTo(this.yaw, step.yaw));
        this.turn(step.yaw, dt);
        return { used: Math.min(dt, d / TURN_RATE), finished: this.yaw === step.yaw };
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
          ? [step, { k: 'take', item: step.item, t: 0 }, { k: 'door', open: false, t: 0 }, ...home(), { k: 'install', item: step.item, t: 0 }]
          : [step, { k: 'door', open: false, t: 0 }, ...home()];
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
