import { GarageDirector, type GarageFrame } from '../domain/garage/director';
import type { FitGesture } from '../domain/garage/fit';
import type { GarageItem, SpotId } from '../domain/garage/layout';
import type { DepartureStage } from './garage-departure';

/** Ce que la scène doit savoir faire : montrer ce qui est installé et jouer une image du metteur en scène. */
export interface GarageScreen {
  setItems(items: Record<GarageItem, boolean>): void;
  show(frame: GarageFrame, dtS: number): void;
  /** Un mouvement se finit sans que le personnage bouge (fondu d'un geste, porte, affiche). */
  readonly settling: boolean;
  /** Au repos : dans combien de ms il bougera de lui-même (un coup d'œil), ou `undefined` s'il reste immobile. */
  readonly idleWakeMs: number | undefined;
  /** Rendu logiciel (pas de vrai GPU) : on n'anime pas, dès le départ. */
  readonly slow?: boolean;
  /** L'appareil peine : la scène allège son rendu (définition, ombres). */
  economize?(): void;
}

export interface GarageStageDeps {
  /** Demander l'image suivante (`requestAnimationFrame`) ; le temps en ms vient avec. */
  requestFrame(cb: (nowMs: number) => void): number;
  cancelFrame(id: number): void;
  /** Minuterie (`setTimeout`) : au repos, on ne dessine plus jusqu'au prochain mouvement. */
  setTimer(cb: () => void, ms: number): unknown;
  clearTimer(id: unknown): void;
  /** Mouvements réduits : rien ne marche, les appareils apparaissent, le tableau s'écrit d'un coup. */
  reducedMotion: boolean;
  /** Après chaque image dessinée (les boutons posés sur la scène suivent). */
  afterFrame?(): void;
}

/** Une image plus lente que ça (s), plusieurs fois de suite : l'appareil ne suit pas, on cesse d'animer. */
const SLOW_FRAME_S = 0.2;
const SLOW_FRAMES = 6;

const NONE: Record<GarageItem, boolean> = { trainer: false, hr: false, footpod: false, treadmill: false };

/**
 * Le garage de l'accueil, côté application (docs/design/accueil-garage.md) : il tient le metteur en scène, lui transmet
 * les demandes (appareil à aller chercher, séance à écrire, montée sur le vélo), décide de ce qui est installé (un
 * appareil qu'on va chercher n'apparaît qu'une fois rapporté) et cadence les images : chaque image tant que quelque chose
 * bouge ; au repos aucune, jusqu'au prochain coup d'œil du personnage ; aucune quand l'accueil est caché.
 */
export class GarageStage implements DepartureStage {
  private readonly director = new GarageDirector();
  private screen: GarageScreen | undefined;
  private owned: Record<GarageItem, boolean> = { ...NONE };
  private readonly fetching = new Set<GarageItem>();
  private boardSet = false;
  private active = false;
  /** Un écran recouvre la scène (la carte des parcours) : on ne la dessine pas. */
  private covered = false;
  private frameId: number | undefined;
  private lastMs: number | undefined;
  private lastFrame: GarageFrame | undefined;
  /** Promesses du départ en attente : `ready` (il attend à la porte) et `gone` (il est sorti). */
  private ready: (() => void) | undefined;
  private left: (() => void) | undefined;
  private timer: unknown;
  private resting = false;
  /** L'appareil peine (images trop lentes) : comme en mouvements réduits, tout se fait d'un coup. */
  private degraded = false;
  private slowFrames = 0;

  constructor(private readonly deps: GarageStageDeps) {}

  /** La scène est prête (chargée à part) : elle reçoit l'état et l'animation démarre si l'accueil est affiché. */
  attach(screen: GarageScreen): void {
    this.screen = screen;
    if (screen.slow) this.degraded = true;
    screen.setItems(this.visible());
    this.wake();
  }

  /** La scène est libérée (pendant la sortie) : plus rien ne la retient ni ne la dessine. */
  detach(): void {
    this.sleep();
    this.screen = undefined;
    this.fetching.clear();
  }

  /** La scène a changé sans que le personnage bouge (la porte du garage) : on redessine. */
  redraw(): void {
    this.wake();
  }

  /** L'accueil est affiché (et la page visible) : on dessine ; sinon, rien. */
  setActive(active: boolean): void {
    this.active = active;
    if (active) this.wake();
    else this.sleep();
  }

  /** Un écran recouvre la scène, ou la découvre : rien n'est dessiné dessous, et le garage reste comme il était. */
  setCovered(covered: boolean): void {
    this.covered = covered;
    if (covered) this.stopFrames();
    else this.wake();
  }

  /** Les appareils que le coureur possède (connectés ou connus). */
  setOwned(owned: Record<GarageItem, boolean>): void {
    this.owned = { ...owned };
    this.screen?.setItems(this.visible());
    this.wake();
  }

  /** « Ajouter » : il va au vélo ou aux chaussures (`at`) ; `result` (la recherche Bluetooth) dit s'il l'installe. */
  fetch(item: GarageItem, at: 'bike' | 'shoes', result: Promise<boolean>): void {
    if (this.still) {
      void result.then(() => this.wake());
      return;
    }
    this.fetching.add(item);
    this.screen?.setItems(this.visible());
    this.director.fetch(item, at);
    void result
      .catch(() => false)
      .then((ok) => {
        this.director.fetchResult(item, ok);
        this.wake();
      });
    this.wake();
  }

  /** La séance au tableau (`key` : son identifiant, vide pour la sortie libre). La première s'y trouve déjà écrite. */
  write(key: string): void {
    if (!this.boardSet || this.still) {
      this.boardSet = true;
      this.director.setBoard(key);
    } else this.director.write(key);
    this.wake();
  }

  /** Un objet touché : il va le voir (`stay` : il reste devant jusqu'à `leave`). */
  visit(spot: SpotId, stay = true): void {
    if (this.still) return;
    this.director.visit(spot, stay);
    this.wake();
  }

  /** On a fini avec l'objet : il retourne s'adosser. */
  leave(): void {
    this.director.leave();
    this.wake();
  }

  /** Le vestiaire : il s'avance au milieu du garage (d'un coup sans animation) et y pose jusqu'à `leave`. */
  dress(): void {
    this.director.dress(this.still);
    this.wake();
  }

  /** Sa fiche : il reste où il est et se redresse, jusqu'à `unpose`. */
  pose(): void {
    this.director.pose();
    this.wake();
  }

  unpose(): void {
    this.director.unpose();
    this.wake();
  }

  /** Au vestiaire, le geste d'une pièce essayée ; aucun sans animation. */
  fit(gesture: FitGesture): void {
    if (this.still) return;
    this.director.fit(gesture);
    this.wake();
  }

  /** Au vestiaire, se tourner vers la caméra ou le vélo. */
  turnTo(toward: 'camera' | 'bike'): void {
    this.director.turnTo(toward, this.still);
    this.wake();
  }


  /** Le départ vers la route se joue (scène branchée, accueil affiché, mouvements permis). */
  get animated(): boolean {
    return !!this.screen && this.active && !this.still;
  }

  /** Départ vers la route : se tient quand il attend à la porte (aussitôt sans animation). */
  depart(sport: 'bike' | 'run'): Promise<void> {
    if (!this.animated) return Promise.resolve();
    return new Promise((done) => {
      this.ready = done;
      this.director.depart(sport);
      this.wake();
    });
  }

  /** Il part : se tient quand il est sorti (`gone`), aussitôt sans animation. */
  go(): Promise<void> {
    if (!this.animated) return Promise.resolve();
    return new Promise((done) => {
      this.left = done;
      this.director.go();
      this.wake();
    });
  }

  /** « Annuler » le départ : le vélo revient, il retourne au mur. */
  cancelDepart(): void {
    this.director.cancelDepart();
    this.release();
    this.wake();
  }

  /** Une scène est branchée (aucune pendant la sortie). */
  get attached(): boolean {
    return !!this.screen;
  }

  /** La dernière image jouée (où est le personnage). */
  get frame(): GarageFrame | undefined {
    return this.lastFrame;
  }

  /** Sans animation : mouvements réduits demandés, ou appareil trop lent. */
  private get still(): boolean {
    return this.deps.reducedMotion || this.degraded;
  }

  private visible(): Record<GarageItem, boolean> {
    const out = { ...this.owned };
    for (const item of this.fetching) out[item] = false;
    return out;
  }

  /** Une demande (ou l'accueil qui s'affiche) : on reprend à la prochaine image, sans compter le temps de repos. */
  private wake(): void {
    if (!this.active || this.covered || !this.screen || this.frameId !== undefined) return;
    this.clearTimer();
    this.resting = false;
    this.lastMs = undefined;
    this.frameId = this.deps.requestFrame((t) => this.tick(t));
  }

  private clearTimer(): void {
    if (this.timer !== undefined) this.deps.clearTimer(this.timer);
    this.timer = undefined;
  }

  /** Plus d'image en attente ni de réveil prévu. */
  private stopFrames(): void {
    this.clearTimer();
    if (this.frameId !== undefined) this.deps.cancelFrame(this.frameId);
    this.frameId = undefined;
  }

  private sleep(): void {
    this.stopFrames();
    // Partir n'attend pas une scène cachée ; au retour, le garage est rangé.
    this.release();
    this.director.backHome();
  }

  /** Les promesses du départ se tiennent (annulé, ou scène cachée). */
  private release(): void {
    this.ready?.();
    this.ready = undefined;
    this.left?.();
    this.left = undefined;
  }

  private tick(nowMs: number): void {
    this.frameId = undefined;
    if (!this.active || !this.screen) return;
    const elapsedS = this.lastMs === undefined ? 0 : (nowMs - this.lastMs) / 1000;
    // Au réveil d'un repos, tout le temps passé compte (le personnage n'a pas bougé) ; sinon, pas de saut au-delà de 0,1 s.
    if (!this.resting && this.lastMs !== undefined) {
      this.slowFrames = elapsedS > SLOW_FRAME_S ? this.slowFrames + 1 : 0;
      if (this.slowFrames >= SLOW_FRAMES && !this.degraded) {
        this.degraded = true;
        this.screen.economize?.();
      }
    }
    // Trop lent : ce qui était en cours se termine d'un coup (les fondus aussi, d'où une seconde entière).
    const dtS = this.degraded ? 1 : this.resting ? elapsedS : Math.min(0.1, elapsedS);
    this.resting = false;
    this.lastMs = nowMs;
    let f = this.director.update(dtS);
    const events = [...f.events];
    for (let k = 0; this.degraded && f.busy && k < 60; k++) {
      f = this.director.update(0.5);
      events.push(...f.events);
    }
    for (const e of events) {
      if (e.kind === 'installed') {
        this.fetching.delete(e.item);
        this.screen.setItems(this.visible());
      } else if (e.kind === 'ready') {
        this.ready?.();
        this.ready = undefined;
      } else {
        this.left?.();
        this.left = undefined;
      }
    }
    // Recherche ratée : il revient les mains vides, l'appareil reste absent.
    if (!f.busy && this.fetching.size) {
      this.fetching.clear();
      this.screen.setItems(this.visible());
    }
    this.lastFrame = f;
    this.screen.show(f, dtS);
    this.deps.afterFrame?.();
    // Au vestiaire, il respire et bouge sans cesse : une image par rafraîchissement, et seulement là.
    const posing = !this.still && (f.act === 'model' || f.act === 'fit');
    if (this.director.busy || this.screen.settling || posing) {
      this.frameId = this.deps.requestFrame((t) => this.tick(t));
      return;
    }
    // Rien ne bouge : plus d'image jusqu'au prochain coup d'œil (ou jusqu'à une demande).
    const ms = this.screen.idleWakeMs;
    if (ms === undefined || this.still) return;
    this.timer = this.deps.setTimer(() => {
      this.timer = undefined;
      if (!this.active || this.frameId !== undefined) return;
      this.resting = true;
      this.frameId = this.deps.requestFrame((t) => this.tick(t));
    }, ms);
  }
}
