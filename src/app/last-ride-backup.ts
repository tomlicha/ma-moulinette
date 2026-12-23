import { LAST_RIDE_MIN_S, supersedes, type LastRideMeta, type SavedRide } from '../domain/progress/last-ride';
import type { Recording } from '../infra/export/recorder';
import type { LastRideApi } from '../infra/net/last-ride';
import { toBase64 } from '../shared/util/base64';
import type { KeyValueStore } from '../shared/util/key-value-store';
import { TypedEmitter } from '../shared/util/typed-emitter';

/** Qui est là : un compte confirmé, personne, ou on ne sait pas (serveur injoignable). */
export type BackupAccount = { kind: 'signed-in'; id: string } | { kind: 'signed-out' } | { kind: 'unknown' };

export interface LastRideBackupDeps {
  api: LastRideApi;
  store: KeyValueStore;
  log: (message: string) => void;
  /** Le SDK FIT, chargé seulement quand une sortie est à garder. */
  loadEncoder?: () => Promise<{ encodeActivity(rec: Recording): Uint8Array }>;
}

interface Pending {
  owner: string;
  ride: SavedRide;
}

const OWNER = 'mamoulinette.lastride.owner';
const PENDING = 'mamoulinette.lastride.pending';

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
/**
 * La durée pédalée (ou courue) : le chrono moins l'attente à l'arrêt. On retranche l'attente plutôt que de compter les
 * échantillons : un onglet masqué ou une machine lente sautent des secondes, qui restent roulées.
 */
function riddenSeconds({ samples, pauses, timerS }: Recording): number {
  let idleMs = 0;
  samples.forEach((s, i) => {
    if ((s.powerW ?? 0) > 0 || (s.cadenceRpm ?? 0) > 0 || (s.cadenceSpm ?? 0) > 0) return;
    const until = samples[i + 1]?.t ?? s.t + 1000;
    // Une pause est déjà hors du chrono : elle ne se retranche pas une seconde fois.
    const paused = pauses.reduce((sum, p) => sum + Math.max(0, Math.min(p.toMs, until) - Math.max(p.fromMs, s.t)), 0);
    idleMs += until - s.t - paused;
  });
  return Math.round(timerS - idleMs / 1000);
}
const metaOf = ({ fit: _fit, ...meta }: SavedRide): LastRideMeta => meta;

/**
 * La sauvegarde de la dernière sortie vue de l'appareil : la sortie terminée y attend que le compte l'ait reçue, et la
 * plus récente des deux (attente ou compte) est celle qu'on rend au coureur. Sans compte, rien n'est gardé ni envoyé.
 */
export class LastRideBackup extends TypedEmitter<{ changed: [] }> {
  private account: BackupAccount['kind'] = 'unknown';
  private owner: string | undefined;
  /** Le stockage a bien gardé le compte : on peut s'y fier pour voir qu'un autre onglet en a changé. */
  private ownerStored = false;
  private pending: Pending | undefined;
  private remote: LastRideMeta | undefined;
  private offered: { outing: number; startMs: number; riddenS: number } | undefined;
  private sending: Promise<void> | undefined;
  /** La dernière sortie encodée (départ et secondes pédalées) : publiée de nouveau sans avoir roulé, elle n'est pas reprise. */
  private taken: string | undefined;
  /** La sortie et le compte où chaque enregistrement a été vu la première fois : un reste publié plus tard les garde. */
  private readonly seen = new Map<number, { outing: number; owner: string | undefined }>();

  constructor(private readonly deps: LastRideBackupDeps) {
    super();
    this.owner = this.read(OWNER) ?? undefined;
    this.ownerStored = this.owner !== undefined;
    this.pending = this.readPending();
  }

  /** À chaque état du compte. Connecté : relit ce que le compte garde, puis envoie ce qui attend. */
  async setAccount(account: BackupAccount): Promise<void> {
    this.account = account.kind;
    if (account.kind === 'signed-out') {
      this.owner = undefined;
      this.remote = undefined;
      this.offered = undefined;
      this.taken = undefined;
      this.remove(OWNER);
    }
    if (account.kind !== 'signed-in') {
      this.emit('changed');
      return;
    }
    if (this.owner !== account.id) {
      this.remote = undefined;
      this.offered = undefined;
      this.taken = undefined;
    }
    this.owner = account.id;
    this.ownerStored = this.write(OWNER, account.id);
    if (this.pending && this.pending.owner !== account.id) this.clearPending();
    this.emit('changed');
    await this.refresh();
    await this.flush();
  }

  /** Une sortie publiée par l'export : encodée en FIT si elle est à garder, puis proposée. */
  async record(rec: Recording, names: { name: string; description: string }, outing: number): Promise<void> {
    const first = this.seen.get(rec.startMs) ?? { outing, owner: this.owner };
    this.seen.set(rec.startMs, first);
    // Ce qui a été roulé sur un compte ne part pas sous un autre.
    if (!this.owner || (first.owner && first.owner !== this.owner)) return;
    const riddenS = riddenSeconds(rec);
    const key = `${rec.startMs}-${riddenS}`;
    if (riddenS < LAST_RIDE_MIN_S || key === this.taken) return;
    this.taken = key;
    const { startMs, endMs, timerS, sport } = rec;
    let fit: Uint8Array;
    try {
      const { encodeActivity } = await (this.deps.loadEncoder?.() ?? import('../infra/export/fit-activity'));
      fit = encodeActivity(rec);
    } catch (e) {
      this.taken = undefined;
      this.deps.log(`dernière sortie : encodage impossible (${errMsg(e)})`);
      return;
    }
    await this.offer({ startMs, endMs, timerS, ...names, ...(sport === 'run' ? { sport } : {}), fit }, first.outing, riddenS);
  }

  /** Une sortie terminée. `outing` : la sortie du cycliste dont elle vient (app/ride-export.ts) ; `riddenS` : le temps pédalé. */
  async offer(ride: SavedRide, outing: number, riddenS = ride.timerS): Promise<void> {
    if (ride.timerS < LAST_RIDE_MIN_S || !this.owner) return;
    const last = this.offered;
    // Un retour au calme après l'envoi donne un second fichier, plus court : il ne remplace pas la sortie elle-même.
    if (last && last.outing === outing && last.startMs !== ride.startMs && riddenS < last.riddenS) return;
    this.offered = { outing, startMs: ride.startMs, riddenS };
    if (this.pending?.owner === this.owner && !supersedes(ride, this.pending.ride)) return;
    this.pending = { owner: this.owner, ride };
    const { fit, ...meta } = ride;
    if (!this.write(PENDING, JSON.stringify({ owner: this.owner, ride: { ...meta, fit: toBase64(fit) } }))) {
      this.deps.log('dernière sortie : stockage de l’appareil plein, gardée en mémoire seulement');
    }
    this.emit('changed');
    await this.flush();
  }

  /** Envoie ce qui attend, un envoi à la fois. */
  flush(): Promise<void> {
    this.sending ??= this.drain().finally(() => (this.sending = undefined));
    return this.sending;
  }

  /** La sortie qu'on peut rendre au coureur, ou rien. */
  latest(): LastRideMeta | undefined {
    if (this.account === 'signed-out') return undefined;
    const waiting = this.waiting();
    if (waiting && supersedes(waiting.ride, this.remote)) return metaOf(waiting.ride);
    return this.remote;
  }

  /** La même, avec son fichier. */
  async load(): Promise<SavedRide | undefined> {
    if (this.account === 'signed-in') await this.refresh();
    const meta = this.latest();
    if (!meta) return undefined;
    const waiting = this.waiting();
    if (waiting && waiting.ride.startMs === meta.startMs && waiting.ride.endMs === meta.endMs) return waiting.ride;
    const fit = await this.deps.api.fit();
    return fit && { ...meta, fit };
  }

  private waiting(): Pending | undefined {
    return this.pending && this.pending.owner === this.owner ? this.pending : undefined;
  }

  private async refresh(): Promise<void> {
    const owner = this.owner;
    try {
      const remote = await this.deps.api.meta();
      if (this.owner !== owner) return;
      this.remote = remote;
      this.emit('changed');
    } catch (e) {
      this.deps.log(`dernière sortie : compte injoignable (${errMsg(e)})`);
    }
  }

  private async drain(): Promise<void> {
    // Seulement vers un compte confirmé depuis le lancement, et que les autres onglets n'ont pas quitté.
    for (let next = this.waiting(); next && this.account === 'signed-in'; next = this.waiting()) {
      if (this.ownerStored && this.read(OWNER) !== next.owner) return;
      let answer: 'done' | 'refused';
      try {
        answer = await this.deps.api.save(next.ride);
      } catch (e) {
        this.deps.log(`dernière sortie : envoi impossible (${errMsg(e)}), gardée pour un nouvel essai`);
        return;
      }
      if (answer === 'refused') this.deps.log('dernière sortie : refusée par le serveur');
      else if (this.owner === next.owner && supersedes(next.ride, this.remote)) this.remote = metaOf(next.ride);
      // Une sortie proposée pendant l'envoi attend encore : elle part au tour suivant.
      if (this.pending === next) this.clearPending();
      this.emit('changed');
    }
  }

  private readPending(): Pending | undefined {
    try {
      const raw = JSON.parse(this.read(PENDING) ?? 'null') as { owner?: unknown; ride?: Omit<SavedRide, 'fit'> & { fit: string } } | null;
      if (!raw || typeof raw.owner !== 'string' || typeof raw.ride?.fit !== 'string' || typeof raw.ride.startMs !== 'number') return undefined;
      return { owner: raw.owner, ride: { ...raw.ride, fit: Uint8Array.from(atob(raw.ride.fit), (c) => c.charCodeAt(0)) } };
    } catch {
      return undefined;
    }
  }

  private clearPending(): void {
    this.pending = undefined;
    this.remove(PENDING);
  }

  private read(key: string): string | null {
    try {
      return this.deps.store.getItem(key);
    } catch {
      return null;
    }
  }

  private write(key: string, value: string): boolean {
    try {
      this.deps.store.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }

  private remove(key: string): void {
    try {
      this.deps.store.removeItem(key);
    } catch {
      // stockage indisponible : rien à retirer
    }
  }
}
