export type Sport = 'bike' | 'run';

/**
 * `asking` : on attend l'accord d'un ami ; `walking` : il va à la porte ; `waiting` : à la porte, il attend le monde ;
 * `leaving` : il sort ; `white` : l'écran Sortie prend le relais ; `road` : pied à terre au départ du parcours, il attend le
 * premier coup de pédale.
 */
export type DeparturePhase = 'idle' | 'asking' | 'walking' | 'waiting' | 'leaving' | 'white' | 'road';

/** Ce que dit la barre « Rouler » pendant le départ. `going` : « Départ… » sans « Annuler ». */
export type WaitLine =
  | { kind: 'none' }
  | { kind: 'starting' }
  | { kind: 'world' }
  | { kind: 'friend'; name: string }
  | { kind: 'going' }
  | { kind: 'notice'; text: string };

/** Le garage animé, côté départ (`GarageStage`). */
export interface DepartureStage {
  readonly animated: boolean;
  /** Décroche le vélo (ou rien, en course), va à la porte, l'ouvre, enjambe ; se tient quand il y est. */
  depart(sport: Sport): Promise<void>;
  /** Il part ; se tient quand, arrêté au départ, la caméra passe l'ouverture. */
  go(): Promise<void>;
  /** Vélo remis sur le trainer d'un coup, porte refermée, retour au mur. */
  cancelDepart(): void;
}

/**
 * La porte du garage ouverte sur la route dessinée dessous (docs/superpowers/specs/2026-12-08-porte-sur-le-monde-design.md).
 */
export interface PortalDeps {
  /** Le départ commence : porte baissée (même levée pour les amis), dehors générique caché. */
  hold(): void;
  /** Les deux scènes ensemble, porte fermée, `PORTAL_PROBE_MS` : vrai si l'appareil les tient. */
  probe(): Promise<boolean>;
  /** La route sous le garage, l'ancrage figé (derrière l'ami s'il y en a un), la porte qui se lève. */
  open(): void;
  /** Retour au garage seul : porte et dehors comme avant, route cachée qui ne dessine plus. */
  close(): void;
}

/** Durée de la sonde, et ce que l'appareil doit tenir : la part d'images de plus de 50 ms (mesure du 8/12). */
export const PORTAL_PROBE_MS = 500;
export const PORTAL_SLOW_FRAME_MS = 50;
export const PORTAL_MAX_SLOW_SHARE = 0.03;

export interface DepartureDeps {
  /** Une sortie ou une course tourne déjà. */
  riding(): boolean;
  /** L'écran Sortie tel qu'il est, sans trajet. */
  resumeRide(): void;
  setTimer(cb: () => void, ms: number): unknown;
  clearTimer(id: unknown): void;
  sport(): Sport;
  hurryWorld(): void;
  calmWorld(): void;
  /** Monde construit, compilé, préchauffé (`RideViewLoader.whenPrepared`) ; rejette s'il est indisponible. */
  worldReady(): Promise<unknown>;
  watchFirstStroke(sport: Sport, cb: () => void): () => void;
  /** `undefined` ou `animated` faux : chemin sans trajet. */
  stage(): DepartureStage | undefined;
  white: { fadeIn(ms: number): Promise<void>; fadeOut(ms: number): Promise<void> };
  showLine(line: WaitLine): void;
  /** Écran Sortie, le coureur arrêté au départ du parcours, caméra posée. */
  showRoad(): void;
  /**
   * L'écran Sortie vient d'être demandé : son départ automatique, resté armé, ne doit pas partir au premier coup de pédale
   * (il lancerait la séance chargée) ; c'est le relais qui l'attend.
   */
  holdAutoStart(): void;
  /** La sortie démarre : seule, course, ou derrière l'ami ; `workout` la lance avec la séance choisie. */
  startRide(workout?: () => void): void;
  /** La phrase « pour partir » de l'écran Sortie ; `undefined` la retire. */
  showStartPrompt(sport: Sport | undefined): void;
  /** La première image de la route est à l'écran. */
  firstFrame(): Promise<void>;
  /** Demander à rejoindre l'ami `slot` (sa réponse revient par `friendAccepted` / `friendGone`). */
  requestFriend(slot: number, name: string): void;
  /** « Annuler » pendant la demande à un ami, ou après son accord : on retire la demande, on quitte son suivi. */
  cancelFriend(): void;
  /** La porte sur le monde, si la scène l'offre ; `undefined` : départ comme avant (décor générique, blanc). */
  portal?(): PortalDeps | undefined;
}

/** Au-delà, la ligne d'attente dit que le monde se prépare. */
export const SLOW_WORLD_MS = 8000;
/** Montée et descente de la lumière du dehors. */
export const WHITE_IN_MS = 300;
export const WHITE_OUT_MS = 700;
/** La première image de la route n'est jamais attendue plus longtemps dans le blanc. */
export const FIRST_FRAME_MAX_MS = 1500;

/**
 * Du garage à la route, sans changer d'écran (docs/superpowers/specs/2026-12-09-depart-sur-la-route-design.md) : au
 * toucher de « Rouler », la construction du monde se presse et le personnage va à la porte avec son vélo ; dès que le
 * monde est prêt, il sort jusqu'au départ du parcours et l'écran Sortie prend le relais. Là, pied à terre, il attend le
 * premier coup de pédale (ou la première foulée), qui démarre la sortie. Sans trajet (mouvements réduits, appareil qui
 * peine, ancien menu), on attend le monde, puis le fondu par le blanc. « Annuler » tant qu'il n'est pas sorti.
 */
export class GarageDeparture {
  private current: DeparturePhase = 'idle';
  /** Numéro du départ : un résultat arrivé après « Annuler » appartient à un départ abandonné. */
  private generation = 0;
  /** L'ami a accepté : on le suit, à quitter si le départ s'annule. */
  private withFriend = false;
  /** Ce départ vient de « Démarrer la séance » : ce que le coup de pédale lance. */
  private workout: (() => void) | undefined;
  private ready = false;
  private failed = false;
  /** La route n'est plus à attendre (démarrée autrement, ou écran quitté) avant même qu'il y soit. */
  private over = false;
  private slow = false;
  private slowTimer: unknown;
  private unwatch: (() => void) | undefined;
  private stage: DepartureStage | undefined;
  /** La porte sur le monde de ce départ, tant qu'elle tient (sonde réussie ou en cours). */
  private portal: PortalDeps | undefined;

  constructor(private readonly d: DepartureDeps) {}

  get phase(): DeparturePhase {
    return this.current;
  }

  /** « Rouler » ; `workout` : « Démarrer la séance », le même trajet. */
  start(workout?: () => void): void {
    if (this.current !== 'idle') return;
    // Sortie en cours : pas de trajet à refaire, la séance démarre sur la route.
    if (workout && this.d.riding()) {
      this.d.resumeRide();
      return workout();
    }
    this.workout = workout;
    this.begin();
  }

  /** Un ami touché à la porte : la demande part, on attend son accord. Pendant un départ ou une autre demande : rien. */
  askFriend(slot: number, name: string): void {
    if (this.current !== 'idle') return;
    this.generation++;
    this.current = 'asking';
    this.d.showLine({ kind: 'friend', name });
    this.d.requestFriend(slot, name);
  }

  /** L'ami est d'accord ; l'appelant a déjà fixé son monde sur le trajet. */
  friendAccepted(): void {
    if (this.current !== 'asking') return;
    this.workout = undefined;
    this.begin();
    this.withFriend = true;
  }

  /** L'ami refuse, ou quitte la route pendant l'attente : retour au mur, la ligne dit pourquoi. */
  friendGone(text: string): void {
    this.abandon(text, false);
  }

  /** « Annuler », possible tant qu'il n'est pas parti. */
  cancel(notice?: string): void {
    this.abandon(notice, true);
  }

  private begin(): void {
    const gen = ++this.generation;
    this.withFriend = false;
    this.current = 'walking';
    this.ready = this.failed = this.slow = false;
    this.d.hurryWorld();
    this.d.showLine({ kind: 'starting' });
    this.slowTimer = this.d.setTimer(() => {
      this.slowTimer = undefined;
      this.slow = true;
      if (gen === this.generation) this.check();
    }, SLOW_WORLD_MS);
    const stage = this.d.stage();
    this.stage = stage?.animated ? stage : undefined;
    this.portal = this.stage ? this.d.portal?.() : undefined;
    this.portal?.hold();
    this.d.worldReady().then(
      () => {
        if (gen !== this.generation) return;
        const portal = this.portal;
        if (!portal) {
          this.ready = true;
          return this.check();
        }
        // Le monde est prêt : la porte ne se lève sur lui que si l'appareil tient les deux scènes.
        const decided = (ok: boolean) => {
          if (gen !== this.generation) return;
          if (ok) portal.open();
          else this.dropPortal();
          this.ready = true;
          this.check();
        };
        portal.probe().then(decided, () => decided(false));
      },
      () => {
        if (gen !== this.generation) return;
        // Monde indisponible : l'écran Sortie montre l'erreur, comme aujourd'hui ; rien à attendre de plus.
        this.dropPortal();
        this.ready = this.failed = true;
        this.check();
      },
    );
    if (!this.stage) {
      this.current = 'waiting';
      return;
    }
    void this.stage.depart(this.d.sport()).then(() => {
      if (gen !== this.generation || this.current !== 'walking') return;
      this.current = 'waiting';
      this.check();
    });
  }

  private check(): void {
    if (this.current !== 'walking' && this.current !== 'waiting') return;
    // Monde indisponible : pas la peine de finir la marche jusqu'à la porte.
    const canGo = this.current === 'waiting' || this.failed;
    if (canGo && this.ready) return void this.leave().catch(() => {});
    if (this.current === 'waiting') this.d.showLine({ kind: this.slow ? 'world' : 'starting' });
  }

  /** Il sort : par la porte ouverte la route est déjà là ; sinon la lumière du dehors couvre le changement d'écran. */
  private async leave(): Promise<void> {
    this.current = 'leaving';
    this.clearSlow();
    this.d.showLine({ kind: 'going' });
    const through = this.portal !== undefined;
    let there = false;
    this.over = false;
    try {
      if (this.stage && !this.failed) await this.stage.go();
      this.current = 'white';
      if (!through) await this.d.white.fadeIn(WHITE_IN_MS);
      this.d.showRoad();
      this.d.holdAutoStart();
      there = true;
      if (this.failed) this.d.startRide(this.workout);
      if (!through) await this.firstFrameShown();
    } finally {
      // Quoi qu'il arrive en chemin, la lumière revient : jamais d'écran blanc figé.
      if (!through) await this.d.white.fadeOut(WHITE_OUT_MS);
      this.portal = undefined;
      this.stage = undefined;
      this.current = 'idle';
      this.d.showLine({ kind: 'none' });
      if (there && !this.failed && !this.over) this.waitOnRoad();
    }
  }

  private firstFrameShown(): Promise<void> {
    return new Promise<void>((done) => {
      const id = this.d.setTimer(done, FIRST_FRAME_MAX_MS);
      void this.d.firstFrame().then(() => {
        this.d.clearTimer(id);
        done();
      });
    });
  }

  /** Pied à terre au départ : le premier coup de pédale (ou la première foulée) démarre la sortie. */
  private waitOnRoad(): void {
    const gen = ++this.generation;
    const sport = this.d.sport();
    this.current = 'road';
    this.d.showStartPrompt(sport);
    this.unwatch = this.d.watchFirstStroke(sport, () => {
      if (gen !== this.generation || this.current !== 'road') return;
      this.endWait();
      this.d.startRide(this.workout);
    });
  }

  /** La sortie ou la course a démarré autrement (à la main, séance, groupe) : plus rien à attendre. */
  roadOver(): void {
    if (this.current === 'white') {
      this.over = true;
      this.d.showStartPrompt(undefined); // le pied revient sur la pédale tout de suite
    }
    if (this.current === 'road') this.endWait();
  }

  /** L'écran Sortie est quitté pendant l'attente : rien ne démarrera ; l'ami suivi est quitté aussi. */
  leftRoad(): void {
    if (this.current !== 'white' && this.current !== 'road') return;
    this.roadOver();
    if (this.withFriend) this.d.cancelFriend();
    this.withFriend = false;
  }

  private endWait(): void {
    this.generation++;
    this.current = 'idle';
    this.stopWatching();
    this.d.showStartPrompt(undefined);
  }

  /** La porte sur le monde n'a plus lieu (sonde ratée, monde indisponible, Annuler) : garage seul. */
  private dropPortal(): void {
    this.portal?.close();
    this.portal = undefined;
  }

  private abandon(notice: string | undefined, withdraw: boolean): void {
    const was = this.current;
    if (was !== 'asking' && was !== 'walking' && was !== 'waiting') return;
    this.generation++;
    this.current = 'idle';
    this.clearSlow();
    this.stopWatching();
    if (withdraw && (was === 'asking' || this.withFriend)) this.d.cancelFriend();
    this.dropPortal();
    if (was !== 'asking') this.stage?.cancelDepart();
    this.stage = undefined;
    this.d.calmWorld();
    this.d.showLine(notice ? { kind: 'notice', text: notice } : { kind: 'none' });
  }

  private stopWatching(): void {
    this.unwatch?.();
    this.unwatch = undefined;
  }

  private clearSlow(): void {
    if (this.slowTimer !== undefined) this.d.clearTimer(this.slowTimer);
    this.slowTimer = undefined;
  }
}
