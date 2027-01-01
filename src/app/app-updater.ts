import { TypedEmitter } from '../shared/util/typed-emitter';
import type { UpdatePort } from '../infra/offline/service-worker-port';

/** `none` : à jour ; `ready` : une version attend, le bouton se montre ; `applying` : le changement est en cours. */
export type UpdateState = 'none' | 'ready' | 'applying';

/** Entre deux recherches de nouvelle version : les retours sur l'onglet ne mitraillent pas le serveur. */
const MIN_CHECK_GAP_MS = 10 * 60_000;
/** Après une recherche, quand relire l'inscription : le temps qu'une version annoncée par aucun évènement finisse de s'installer. */
const LOOK_AGAIN_MS = [5_000, 30_000, 60_000, 120_000];
/** Attente de la prise de relais de la nouvelle version avant de tout purger. */
const TAKEOVER_WAIT_MS = 3000;

/**
 * Le changement de version de l'application. Une page ouverte reste servie par son ancien service worker, même après F5 :
 * la nouvelle version attend la fermeture de tous les onglets, ce qui n'arrive presque jamais sur une application installée.
 * Cette classe cherche les nouvelles versions, dit quand une attend (`change`), et `apply()` la fait passer : le worker en
 * attente s'active, la page se recharge. S'il ne répond pas à temps, tout est purgé (worker et caches) avant le rechargement :
 * le bouton aboutit même quand l'activation douce échoue.
 */
export class AppUpdater extends TypedEmitter<{ change: [UpdateState] }> {
  private current: UpdateState = 'none';
  private lastCheck = Number.NEGATIVE_INFINITY;
  private reloaded = false;

  constructor(
    private readonly deps: {
      port: UpdatePort;
      reload: () => void;
      now: () => number;
      /** Exécute `fn` dans `ms` millisecondes. */
      later: (fn: () => void, ms: number) => void;
    },
  ) {
    super();
  }

  get state(): UpdateState {
    return this.current;
  }

  /** Écoute le service worker et lance une première recherche. */
  start(): void {
    this.deps.port.onWaiting(() => {
      if (this.current === 'none') this.set('ready');
    });
    this.deps.port.onTakeover(() => {
      if (this.current === 'applying') this.reloadOnce();
    });
    void this.check();
  }

  /** Cherche une nouvelle version, au plus une fois toutes les 10 minutes. Sans réseau, rien ne se passe. */
  async check(): Promise<void> {
    const t = this.deps.now();
    if (t - this.lastCheck < MIN_CHECK_GAP_MS) return;
    this.lastCheck = t;
    try {
      await this.deps.port.check();
    } catch {
      // hors ligne ou serveur injoignable : la prochaine occasion réessaiera
    }
    // Même sans réseau : une version a pu s'installer avant la coupure.
    for (const ms of LOOK_AGAIN_MS) this.deps.later(() => void this.look(), ms);
    await this.look();
  }

  private async look(): Promise<void> {
    try {
      await this.deps.port.look();
    } catch {
      // inscription illisible : la prochaine relecture réessaiera
    }
  }

  /** Passe à la nouvelle version : l'active et recharge ; faute de réponse, purge tout puis recharge. Sans effet hors `ready`. */
  apply(): void {
    if (this.current !== 'ready') return;
    this.set('applying');
    this.deps.port.activate();
    this.deps.later(() => void this.force(), TAKEOVER_WAIT_MS);
  }

  private async force(): Promise<void> {
    if (this.reloaded) return;
    try {
      await this.deps.port.purge();
    } catch {
      // purge impossible : on recharge quand même, c'est tout ce qu'on peut faire
    }
    this.reloadOnce();
  }

  private reloadOnce(): void {
    if (this.reloaded) return;
    this.reloaded = true;
    this.deps.reload();
  }

  private set(state: UpdateState): void {
    this.current = state;
    this.emit('change', state);
  }
}
