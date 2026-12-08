import type { GpuLoss, RideView } from '../render/ride-view';
import { Background } from '../shared/util/background';
import { TypedEmitter } from '../shared/util/typed-emitter';

export interface ViewBuildOptions {
  /** Passer en WebGL2 sans essayer WebGPU (après deux pertes du GPU). */
  forceWebGL: boolean;
  /** File de travail de la construction : l'appelant la transmet telle quelle à la vue. */
  background: Background;
  onProgress: (done: number, step: string) => void;
}

export interface RideViewLoaderDeps {
  /** Construit la vue 3D sur le canevas courant (l'appelant en change quand `retrying` est publié). */
  create: (options: ViewBuildOptions) => Promise<RideView>;
  /** L'écran Sortie est ouvert : le coureur attend la vue, la construction se presse. */
  rideScreenOpen: () => boolean;
  /**
   * Ce que la vue doit dessiner en ce moment (le monde du trajet) : `follow` refait la vue quand il a changé depuis la
   * dernière construction. Sans lui, la vue ne se refait qu'après une perte du GPU.
   */
  subject?: () => unknown;
  /** Pertes du GPU supportées : au-delà, on renonce à la vue. */
  maxLosses?: number;
  makeBackground?: () => Background;
}

/**
 * Construit la vue 3D en tâche de fond et la refait quand le GPU est perdu.
 *
 * Une seule responsabilité : le cycle de vie de la vue (une seule construction à la fois, reprise après perte du GPU,
 * renoncement après trop de pertes). Il ne touche ni au DOM, ni à l'écran de chargement : il publie `progress`, `ready`,
 * `lost`, `retrying` (le canevas doit être remplacé : un canevas garde le contexte qu'il a perdu) et `unavailable`.
 */
export class RideViewLoader extends TypedEmitter<{
  progress: [done: number, step: string];
  ready: [view: RideView];
  lost: [loss: GpuLoss, attempt: number, max: number];
  retrying: [];
  /** La vue se refait pour un autre monde (`rebuild`) : le canevas doit être remplacé, comme après une perte. */
  rebuilding: [];
  unavailable: [error: unknown];
}> {
  private current?: RideView;
  /** Numéro de la construction en cours : une construction dépassée par `rebuild` est jetée à son arrivée. */
  private generation = 0;
  /** Ce que dessine la vue construite ou en construction (`subject`). */
  private builtFor: unknown;
  private background: Background;
  /** `none` : rien de lancé (ou vue perdue, à refaire) ; ensuite une seule construction, jusqu'à la vue ou l'échec. */
  private state: 'none' | 'building' | 'done' = 'none';
  private lossCount = 0;
  private readonly maxLosses: number;
  private readonly makeBackground: () => Background;
  /** On a pressé la construction (`hurry`) sans la calmer depuis : une construction refaite reste pressée. */
  private pressed = false;
  /** L'attente en cours d'une vue prête (`whenPrepared`), partagée. */
  private preparing: Promise<RideView> | undefined;
  /** Pourquoi on a renoncé à la vue (`unavailable`), tant qu'aucune autre construction n'est lancée. */
  private failure: { error: unknown } | undefined;

  constructor(private readonly deps: RideViewLoaderDeps) {
    super();
    this.maxLosses = deps.maxLosses ?? 3;
    this.makeBackground = deps.makeBackground ?? (() => new Background());
    this.background = this.makeBackground();
  }

  /** La vue en place ; `undefined` tant qu'elle se construit, ou si elle est perdue ou indisponible. */
  get view(): RideView | undefined {
    return this.current;
  }

  /** Pertes du GPU déjà subies. */
  get losses(): number {
    return this.lossCount;
  }

  /** Lance la construction (une seule à la fois). */
  start(): void {
    if (this.state !== 'none') return;
    this.state = 'building';
    const generation = this.generation;
    this.build(generation).then(
      () => {
        if (generation === this.generation) this.state = 'done';
      },
      (e: unknown) => {
        if (generation !== this.generation) return; // construction abandonnée pour un autre monde
        this.state = 'done';
        // GPU perdu pendant la construction : même reprise qu'après.
        if (e instanceof Error && e.name === 'GpuLostError') this.handleLost((e as Error & { loss: GpuLoss }).loss);
        else this.giveUp(e);
      },
    );
  }

  /** L'écran Sortie vient de s'ouvrir : la construction se presse, et démarre si le temps mort n'est pas encore venu. */
  hurry(): void {
    this.pressed = true;
    this.background.hurry();
    this.start();
  }

  /** On a quitté la Sortie avant la fin : la construction repasse derrière l'interface. */
  calm(): void {
    this.pressed = false;
    this.background.calm();
  }

  /**
   * Le trajet a peut-être changé de monde (autre parcours, coureur rejoint ailleurs) : refait la vue si ce qu'elle doit
   * dessiner n'est plus ce qu'elle dessine. Sans effet si rien n'a encore été construit : la construction prendra le bon.
   */
  follow(): void {
    if (!this.deps.subject || this.state === 'none' || this.deps.subject() === this.builtFor) return;
    this.rebuild();
  }

  /**
   * Refait la vue : le parcours choisi est dans un autre monde. La vue en place est jetée, une construction en cours
   * abandonnée ; la nouvelle démarre aussitôt (pressée si l'écran Sortie est ouvert). Ne compte pas comme une perte.
   */
  rebuild(): void {
    this.generation++;
    this.background.stop();
    this.current?.dispose();
    this.current = undefined;
    this.emit('rebuilding');
    this.background = this.makeBackground();
    if (this.deps.rideScreenOpen() || this.pressed) this.background.hurry();
    this.state = 'none';
    this.start();
  }

  /**
   * La vue en place une fois prête à montrer sans rien compiler (`RideView.prepared`) : le départ du garage l'attend.
   * Lance la construction si rien n'est lancé. Une vue refaite entre-temps (autre monde, GPU perdu) : on attend la
   * suivante. Rejette quand on renonce à la vue (`unavailable`).
   */
  whenPrepared(): Promise<RideView> {
    if (this.failure && !this.current && this.state === 'done') return Promise.reject(this.failure.error);
    return (this.preparing ??= new Promise<RideView>((resolve, reject) => {
      const offs: (() => void)[] = [];
      const finish = (settle: () => void) => {
        for (const off of offs) off();
        this.preparing = undefined;
        settle();
      };
      const wait = (view: RideView) =>
        view.prepared().then(
          () => this.current === view && finish(() => resolve(view)),
          () => {}, // vue jetée ou perdue : la suivante est attendue (`ready`)
        );
      offs.push(this.on('ready', (view) => void wait(view)));
      offs.push(this.on('unavailable', (e) => finish(() => reject(e))));
      if (this.current) void wait(this.current);
      this.start();
    }));
  }

  private async build(generation: number): Promise<void> {
    this.failure = undefined;
    this.builtFor = this.deps.subject?.();
    const view = await this.deps.create({
      forceWebGL: this.lossCount >= 2,
      background: this.background,
      onProgress: (done, step) => {
        if (generation === this.generation) this.emit('progress', done, step);
      },
    });
    if (generation !== this.generation) {
      view.dispose();
      return;
    }
    this.current = view;
    view.onLost = (loss) => this.handleLost(loss);
    this.emit('ready', view);
  }

  private giveUp(error: unknown): void {
    this.failure = { error };
    this.emit('unavailable', error);
  }

  private handleLost(loss: GpuLoss): void {
    this.lossCount++;
    this.emit('lost', loss, this.lossCount, this.maxLosses);
    this.current?.dispose();
    this.current = undefined;
    if (this.lossCount > this.maxLosses) return this.giveUp(new Error('GPU perdu trop souvent'));
    this.emit('retrying'); // le canevas est remplacé avant la nouvelle construction
    this.background = this.makeBackground();
    if (this.deps.rideScreenOpen() || this.pressed) this.background.hurry();
    this.state = 'none';
    this.start();
  }
}
