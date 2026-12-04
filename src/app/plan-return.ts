import type { WorkoutSource } from '../domain/workout/library';
import { isLogPlatform } from '../domain/workout/log-platforms';
import { planReturnTarget } from '../domain/workout/plan-return';
import type { ActivityProvider, ActivityUpload } from '../infra/net/activity-upload';
import { TypedEmitter } from '../shared/util/typed-emitter';

/** La sortie encodée en FIT, prise à la fin de la séance. */
export interface EncodedRide {
  bytes: Uint8Array;
  startMs: number;
  fileName: string;
}

/**
 * Où en est le renvoi de la sortie à la plateforme de la séance :
 * - `none` : la séance ne vient pas d'une plateforme (ou rien à renvoyer) ;
 * - `offer` : séance arrêtée avant la fin, le renvoi attend un geste ;
 * - `sending`, `sent` (`attached` : posée sur la séance planifiée elle-même), `error` (nouvel essai possible).
 */
export type PlanReturnState =
  | { kind: 'none' }
  | { kind: 'offer' | 'sending'; provider: ActivityProvider }
  | { kind: 'sent'; provider: ActivityProvider; attached: boolean }
  | { kind: 'error'; provider: ActivityProvider; message: string };

export interface PlanReturnDeps {
  send(provider: ActivityProvider, upload: ActivityUpload): Promise<{ attached: boolean }>;
  /** La sortie à renvoyer, en FIT : la sortie figée à la fin de la séance, sinon l'enregistrement en cours. */
  encode(): Promise<EncodedRide | undefined>;
  log(message: string): void;
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Le renvoi d'une séance planifiée à sa plateforme (TrainingPeaks, Final Surge) une fois roulée. Une séance menée au bout
 * part seule ; arrêtée avant la fin, elle attend un geste (le récapitulatif propose l'envoi). Une même séance n'est renvoyée
 * qu'une fois par départ. Il ne dessine rien : il publie `state`, que le récapitulatif affiche.
 */
export class PlanReturn extends TypedEmitter<{ state: [state: PlanReturnState] }> {
  private planned?: WorkoutSource & { provider: ActivityProvider };
  private file?: EncodedRide;
  private current: PlanReturnState = { kind: 'none' };

  constructor(private readonly deps: PlanReturnDeps) {
    super();
  }

  get state(): PlanReturnState {
    return this.current;
  }

  /** Une séance démarre : on retient d'où elle vient (rien pour une séance de l'éditeur ou un modèle livré). */
  track(source: WorkoutSource | undefined): void {
    // Une séance venue d'intervals.icu ou de Nolio y revient par le récapitulatif, pas par le renvoi : sinon la sortie y partirait deux fois.
    this.planned = source && !isLogPlatform(source.provider) ? { ...source, provider: source.provider as ActivityProvider } : undefined;
    this.file = undefined;
    this.set({ kind: 'none' });
  }

  /**
   * La sortie de la séance est finie (menée au bout, ou arrêtée) : la sortie est prise tout de suite, avant qu'un autre
   * export ne la consomme ; elle part seule si la séance a été menée au bout, sinon on la propose.
   */
  async finish(completed: boolean): Promise<void> {
    const planned = this.planned;
    if (!planned || this.current.kind === 'sending' || this.current.kind === 'sent') return;
    try {
      this.file = await this.deps.encode();
    } catch (e) {
      this.deps.log(`renvoi de la séance : sortie illisible (${errMsg(e)})`);
      this.file = undefined;
    }
    if (!this.file) return this.set({ kind: 'none' });
    if (completed) await this.send();
    else this.set({ kind: 'offer', provider: planned.provider });
  }

  /** Envoie la sortie prise à la fin de la séance. Sans effet s'il n'y a rien à envoyer, ou si c'est en cours ou fait. */
  async send(): Promise<void> {
    const planned = this.planned;
    const file = this.file;
    if (!planned || !file || this.current.kind === 'sending' || this.current.kind === 'sent') return;
    const provider = planned.provider;
    this.set({ kind: 'sending', provider });
    try {
      const { attached } = await this.deps.send(provider, { bytes: file.bytes, fileName: file.fileName, ...planReturnTarget(planned, file.startMs) });
      this.deps.log(`${provider} : sortie renvoyée${attached ? ', posée sur la séance planifiée' : ''}`);
      this.set({ kind: 'sent', provider, attached });
    } catch (e) {
      this.deps.log(`${provider} : renvoi de la sortie impossible (${errMsg(e)})`);
      this.set({ kind: 'error', provider, message: errMsg(e) });
    }
  }

  private set(state: PlanReturnState): void {
    this.current = state;
    this.emit('state', state);
  }
}
