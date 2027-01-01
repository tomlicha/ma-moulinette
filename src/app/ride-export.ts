import { tr } from '../shared/i18n/tr';
import { geoAt } from '../domain/course/geo';
import { activityDescription, type RiddenRoute } from '../domain/course/activity-description';
import type { SavedRide } from '../domain/progress/last-ride';
import type { RideSnapshot } from '../domain/sim/ride';
import type { RunSnapshot } from '../domain/run/run';
import { RideRecorder, type RecordedSport, type Recording } from '../infra/export/recorder';
import { browserStravaPort, type StravaPort } from '../infra/export/strava/port';
import type { StravaStatus } from '../infra/export/strava/client';
import { LOG_PLATFORMS, LOG_PLATFORM_LABEL, type LogPlatformId } from '../domain/workout/log-platforms';
import type { SensorHub } from '../infra/sensors/hub';
import type { ConnectionState } from '../infra/sensors/types';
import { TypedEmitter } from '../shared/util/typed-emitter';

/**
 * Où en est Strava pour cet appareil :
 * - `none` : pas de relais (build statique) ou relais non configuré, rien à proposer ;
 * - `locked` : le relais attend la clé du propriétaire ;
 * - `login` : il faut se connecter à Strava (fenêtre ouverte dans le geste de l'utilisateur) ;
 * - `ready` : connecté, l'envoi peut partir sans geste.
 */
export type StravaReadiness = 'none' | 'locked' | 'login' | 'ready';

export type StravaOutcome =
  | {
      ok: true;
      activityUrl?: string;
      processing?: boolean;
      name: string;
      /** La sortie n'est partie que vers des carnets (Strava absent ou non relié) : `activityUrl` est alors celle du carnet. */
      withoutStrava?: boolean;
      duplicate?: boolean;
      /** Le résultat de chaque carnet (intervals.icu, Nolio) servi en même temps. */
      platforms?: PlatformResult[];
    }
  | {
      ok: false;
      message: string;
      /** La sortie est gardée en mémoire : un nouvel essai a un sens. */
      kept: boolean;
      /** Le nouvel essai passera par la connexion à Strava (accès révoqué, rafraîchissement refusé). */
      login: boolean;
    };

/**
 * Où en est un carnet (intervals.icu, Nolio) pour ce compte :
 * - `none` : pas de serveur, pas de compte Ma Moulinette, ou application non configurée : rien à proposer ;
 * - `login` : le carnet n'est pas relié (le bouton mène à la fenêtre de connexion) ;
 * - `ready` : relié, l'envoi peut partir.
 */
export type PlatformReadiness = 'none' | 'login' | 'ready';

export type PlatformOutcome =
  | { ok: true; name: string; activityUrl?: string; duplicate?: boolean }
  | { ok: false; message: string; /** La sortie est gardée en mémoire : un nouvel essai a un sens. */ kept: boolean };

export type PlatformResult = { id: LogPlatformId; outcome: PlatformOutcome };

/** Ce que l'export demande à un carnet : le vrai passe par le serveur de l'application, un faux suffit aux tests. */
export interface PlatformPort {
  status(): Promise<{ configured: boolean; connected: boolean }>;
  upload(fit: Uint8Array, meta: { name: string; externalId: string }): Promise<{ created: boolean; activityUrl?: string }>;
}

/** Ce que l'export demande au navigateur (fenêtres, fichier) : un faux suffit aux tests. */
export interface ExportPlatform {
  /** Demande la clé d'accès du propriétaire ; `null` ou vide si le coureur renonce. */
  askOwnerKey(current: string): string | null;
  /** Ouvre la fenêtre de connexion à Strava. À appeler dans le geste de l'utilisateur ; `null` si le navigateur la bloque. */
  openLoginWindow(): Window | null;
  /** Donne le fichier au coureur. */
  saveFile(name: string, bytes: Uint8Array): void;
}

/** Où en est l'export, de quoi dessiner les boutons. */
export interface ExportStatus {
  /** Secondes enregistrées depuis le dernier export. */
  samples: number;
  /** L'enregistrement est en pause (trainer perdu). */
  paused: boolean;
  /** Secondes de la sortie figée, si elle l'est. */
  frozenSamples: number | undefined;
  /** Une sortie encodée attend d'arriver chez Strava (nouvel essai possible). */
  kept: boolean;
  stravaConfigured: boolean;
  /** Chaque carnet : prêt ou non, et si une sortie encodée attend d'y arriver (nouvel essai possible). */
  platforms: Record<LogPlatformId, { readiness: PlatformReadiness; kept: boolean }>;
  /** Un export ou un envoi est en cours. */
  busy: boolean;
}

/**
 * Après une sortie figée (fin de séance, arrêt), un arrêt puis ces secondes pédalées d'affilée font juger le cycliste
 * reparti : le récapitulatif se ferme, et l'export reprend toute la sortie s'il n'est pas déjà parti.
 */
export const RESUME_S = 5;

/**
 * Après une sortie figée que le cycliste a prolongée (« Continuer », reprise), ces secondes sans pédaler la font juger
 * finie : le récapitulatif revient avec toute la sortie. Assez long pour ne pas prendre une gorgée d'eau pour la fin.
 */
export const IDLE_END_S = 120;

/** Sortie encodée, gardée en mémoire tant qu'elle n'est pas arrivée chez Strava (réessai possible sans rien perdre). */
interface Exported {
  bytes: Uint8Array;
  startMs: number;
  samples: number;
  /** Nom de l'activité chez Strava : « Ma Moulinette - » puis la séance suivie, ou la route à défaut. */
  name: string;
  /** Description de l'activité chez Strava : la route roulée et le lien vers le site. */
  description: string;
  /** Course à pied : Strava doit l'entendre dire à l'envoi, pas seulement dans le fichier. Absent : vélo. */
  sport?: 'run';
  /** Où la sortie est déjà arrivée : elle reste en mémoire tant qu'une destination l'attend, sans jamais repartir deux fois. */
  sent: Partial<Record<Destination, true>>;
  /** La sortie du cycliste dont ce fichier vient (voir `endOuting`). */
  outing: number;
}

export interface FitEncoder {
  encodeActivity(rec: Recording): Uint8Array;
  fitFileName(startMs: number): string;
}

export interface RideExportDeps {
  hub: Pick<SensorHub, 'on'>;
  /** La route de la sortie virtuelle en ce moment : son nom sert à l'activité quand aucune séance n'a été menée. */
  route: () => RiddenRoute;
  log: (message: string) => void;
  platform: ExportPlatform;
  strava?: StravaPort;
  /** Les carnets ; un carnet absent n'est jamais proposé (les tests qui ne s'en servent pas). */
  platforms?: Partial<Record<LogPlatformId, PlatformPort>>;
  /** Le SDK FIT pèse environ 380 Ko : chargé seulement à l'export. */
  loadEncoder?: () => Promise<FitEncoder>;
  clock?: () => number;
}

type Destination = 'strava' | LogPlatformId;

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Le résultat de Strava (s'il est servi) et celui des carnets, réunis en un seul pour le récapitulatif. */
function combine(strava: StravaOutcome | undefined, platforms: PlatformResult[]): StravaOutcome {
  const say = (list: PlatformResult[]) =>
    list.map(({ id, outcome }) => tr('{name} : {message}', { name: LOG_PLATFORM_LABEL[id], message: outcome.ok ? tr('envoyée') : outcome.message })).join(' · ');
  const retry = platforms.some(({ outcome }) => !outcome.ok && outcome.kept);
  if (!strava) {
    if (!platforms.length) return { ok: false, message: tr('aucune destination prête'), kept: false, login: false };
    const failed = platforms.filter((p) => !p.outcome.ok);
    if (failed.length) return { ok: false, message: say(platforms), kept: retry, login: false };
    const outcomes = platforms.map((p) => p.outcome as Extract<PlatformOutcome, { ok: true }>);
    const single = outcomes.length === 1 ? outcomes[0] : undefined;
    return {
      ok: true,
      name: outcomes[0]!.name,
      withoutStrava: true,
      platforms,
      ...(single?.activityUrl ? { activityUrl: single.activityUrl } : {}),
      ...(outcomes.every((o) => o.duplicate) ? { duplicate: true } : {}),
    };
  }
  if (!platforms.length) return strava;
  if (strava.ok) return { ...strava, platforms };
  return { ...strava, message: `${strava.message} · ${say(platforms)}`, kept: strava.kept || retry };
}

/**
 * L'export de la sortie : enregistrement à 1 Hz, sortie figée à la fin d'une séance ou à l'arrêt, fichier FIT, envoi à Strava.
 * Chaque sortie terminée est aussi publiée (`recorded`) pour la sauvegarde de la dernière sortie (app/last-ride-backup.ts),
 * qui peut la synchroniser ou la télécharger plus tard par les mêmes chemins.
 *
 * Une seule responsabilité : garder la sortie et la remettre au coureur (fichier ou Strava). Il ne dessine rien :
 * il publie `changed` (de quoi redessiner les boutons), `resumed` (le cycliste est reparti après la sortie figée,
 * à dire avant que la sortie figée soit abandonnée) et `idle` (la sortie prolongée semble finie, elle vient d'être figée).
 */
export class RideExport extends TypedEmitter<{ changed: []; resumed: []; idle: []; recorded: [rec: Recording, names: { name: string; description: string }, outing: number] }> {
  private readonly recorder = new RideRecorder();
  private exported?: Exported;
  /**
   * Sortie figée à la fin du dernier palier ou à l'arrêt de la sortie, exportée à la place de l'enregistrement tant
   * que le cycliste n'est pas reparti.
   */
  private frozen?: Recording;
  /** Instant de la dernière sortie figée, d'où l'on guette la reprise ; il survit à l'envoi de la sortie figée. */
  private watchFrom?: number;
  /** La sortie prolongée attend sa fin : posé quand une sortie figée est abandonnée sans être partie. */
  private awaitingEnd = false;
  private idleSince?: number;
  /** Une partie de cette sortie est déjà arrivée à destination : ce qui suit ne part pas sans un geste. */
  private delivered = false;
  private outing = 0;
  private stravaStatus?: StravaStatus;
  private readonly platformStatus: Partial<Record<LogPlatformId, { configured: boolean; connected: boolean }>> = {};
  /** Séance démarrée depuis le dernier export ; sans elle, la sortie porte le nom de la route. */
  private workoutName?: string;
  /** La route réellement roulée : le cycliste peut en choisir une autre à l'accueil avant d'envoyer la sortie. */
  private ridden?: RiddenRoute;
  private busy = false;
  /** Raisons de mettre l'enregistrement en pause : trainer perdu, séance en pause automatique (0 W). */
  private trainerLost = false;
  private workoutIdle = false;
  private readonly port: StravaPort;
  private readonly clock: () => number;

  constructor(private readonly deps: RideExportDeps) {
    super();
    this.port = deps.strava ?? browserStravaPort;
    this.clock = deps.clock ?? (() => Date.now());
  }

  /** Commence à enregistrer les mesures, à un pas d'une seconde, et demande à Strava où on en est. */
  start(): void {
    void this.refreshStrava();
    for (const id of LOG_PLATFORMS) void this.refreshPlatform(id);
    this.deps.hub.on('measurement', (m) => {
      // En course, seul le cardio vient du hub : la puissance et la cadence d'un trainer resté branché ne sont pas celles du coureur.
      const run = this.recorder.sport === 'run';
      this.recorder.update(run ? { heartRateBpm: m.heartRateBpm } : { powerW: m.powerW, cadenceRpm: m.cadenceRpm, heartRateBpm: m.heartRateBpm }, this.clock());
    });
    setInterval(() => this.tick(), 1000);
  }

  /** Le pas d'une seconde (public pour les tests). */
  tick(): void {
    this.recorder.tick(this.clock());
    if (this.watchFrom !== undefined && this.recorder.resumedAfter(this.watchFrom, RESUME_S)) {
      this.watchFrom = undefined;
      // D'abord le récapitulatif : s'il avait un envoi programmé, il part avec la sortie figée, qu'il prend tout de suite.
      this.emit('resumed');
      if (this.frozen) {
        this.deps.log('pédalage repris : l’export couvrira toute la sortie');
        this.unfreeze();
      }
    }
    this.watchEnd();
    this.emit('changed');
  }

  /** La sortie prolongée : sans pédaler pendant `IDLE_END_S`, elle est figée à son dernier mouvement. */
  private watchEnd(): void {
    const now = this.clock();
    if (!this.awaitingEnd || this.pedaling()) {
      this.idleSince = undefined;
      return;
    }
    this.idleSince ??= now;
    if (now - this.idleSince < IDLE_END_S * 1000) return;
    this.freeze('plus de pédalage', true);
    if (this.frozen) this.emit('idle');
  }

  private unfreeze(): void {
    this.frozen = undefined;
    this.awaitingEnd = true;
    this.idleSince = undefined;
  }

  /** Le cycliste pédale (ou court) en ce moment : rien ne part tout seul tant que c'est le cas. */
  pedaling(): boolean {
    return this.recorder.pedaling(this.clock());
  }

  /** La sortie en cours prolonge une sortie déjà envoyée : l'envoyer ferait un second fichier, à ne faire que sur un geste. */
  followUp(): boolean {
    return this.delivered;
  }

  /** Le cycliste a quitté la sortie : ce qu'il a roulé est publié, et la prochaine n'est la suite de rien. */
  endOuting(): void {
    const rec = this.current();
    if (rec) this.record(rec);
    this.newOuting();
  }

  private newOuting(): void {
    this.outing++;
    this.delivered = false;
  }

  status(): ExportStatus {
    return {
      samples: this.recorder.sampleCount,
      paused: this.recorder.state === 'paused',
      frozenSamples: this.frozen?.samples.length,
      kept: this.exported !== undefined && !this.exported.sent.strava,
      stravaConfigured: !!this.stravaStatus?.configured,
      platforms: Object.fromEntries(
        LOG_PLATFORMS.map((id) => [id, { readiness: this.platform(id), kept: this.exported !== undefined && !this.exported.sent[id] }]),
      ) as ExportStatus['platforms'],
      busy: this.busy,
    };
  }

  /**
   * Le sport de ce qu'on va enregistrer : à appeler au départ d'une sortie ou d'une course. Un changement de sport
   * n'efface rien : une sortie terminée et non envoyée reste à exporter telle quelle.
   */
  setSport(sport: RecordedSport): void {
    if (this.recorder.sport === sport) return;
    this.recorder.sport = sport;
    this.applyPause();
  }

  /**
   * À chaque pas de la course : vitesse, distance, altitude, pas par minute et énergie. La puissance n'est notée que si
   * un capteur la mesure (Stryd) : une estimation n'a pas sa place dans un fichier d'activité. `at` : sa place dans le monde.
   */
  onRun(s: RunSnapshot, at: { x: number; z: number }, measuredPowerW?: number): void {
    const { name, emoji } = this.deps.route();
    this.ridden = { name, emoji };
    this.recorder.update(
      {
        speedMs: s.speedKmh / 3.6,
        distanceM: s.distanceM,
        altitudeM: s.altitudeM,
        cadenceSpm: s.cadenceSpm,
        energyKcal: s.energyKcal,
        ...geoAt(at.x, at.z),
        ...(measuredPowerW !== undefined ? { powerW: measuredPowerW } : {}),
      },
      this.clock(),
    );
  }

  /** À appeler à chaque snapshot de la sortie virtuelle, avec la place du cycliste dans le monde (`Journey.pointAt`). */
  onRide(s: RideSnapshot, at: { x: number; z: number }): void {
    const { name, emoji } = this.deps.route();
    this.ridden = { name, emoji };
    this.recorder.update({ speedMs: s.speedKmh / 3.6, distanceM: s.distanceM, altitudeM: s.altitudeM, ...geoAt(at.x, at.z) }, this.clock());
  }

  /** Le trajet vient d'être déplacé (départ d'un groupe) : le saut d'altitude ne compte pas comme une montée. */
  onRelocated(): void {
    this.recorder.relocated();
  }

  /** À appeler à chaque changement d'état du trainer : l'enregistrement se met en pause hors connexion. */
  onTrainerState(s: ConnectionState): void {
    this.trainerLost = s !== 'connected';
    this.applyPause();
  }

  /** La séance se met en pause toute seule (cycliste à l'arrêt) ou repart : l'enregistrement suit, sans secondes à 0 W. */
  onWorkoutAutoPause(paused: boolean): void {
    this.workoutIdle = paused;
    this.applyPause();
    this.emit('changed');
  }

  private applyPause(): void {
    // Une course ne dépend pas du trainer : son absence ne la met pas en pause.
    const trainerMatters = this.recorder.sport === 'bike';
    if ((trainerMatters && this.trainerLost) || this.workoutIdle) this.recorder.pause(this.clock());
    else this.recorder.resume(this.clock());
  }

  /** Consigne et palier de la séance en cours, à chaque pas de la séance : notés dans l'enregistrement pour le récapitulatif. */
  onWorkoutState(targetW: number | undefined, stepIndex: number): void {
    this.recorder.update({ targetW, stepIndex }, this.clock());
  }

  /** Séance menée jusqu'au bout du dernier palier : la sortie est figée à cet instant pour l'export. */
  onWorkoutFinished(): void {
    this.freeze('séance terminée');
  }

  /** Sortie arrêtée à la main : figée à cet instant, comme une séance terminée. */
  onRideStopped(): void {
    this.freeze(this.recorder.sport === 'run' ? 'course arrêtée' : 'sortie arrêtée');
  }

  /** Nouvelle séance : l'instantané de la précédente ne vaut plus ; son nom devient celui de la sortie. */
  onWorkoutStarted(name: string): void {
    this.workoutName = name;
    this.workoutIdle = false;
    this.frozen = undefined;
    this.watchFrom = undefined;
    this.awaitingEnd = false;
    this.newOuting(); // une nouvelle séance est une nouvelle activité
    this.emit('changed');
  }

  /** `out` est arrivée : ce qui suit la prolonge, sauf si le cycliste est déjà passé à autre chose (envoi parti en quittant). */
  private noteDelivered(out: Exported): void {
    if (out.outing === this.outing) this.delivered = true;
  }

  /** Sortie que l'export prendrait maintenant : la sortie figée, sinon l'enregistrement en cours. */
  current(): Recording | undefined {
    return this.frozen ?? this.recorder.snapshot(this.clock());
  }

  /**
   * La sortie que l'export prendrait maintenant, encodée en FIT, sans rien en consommer : l'envoi à Strava et le fichier
   * restent possibles ensuite. Sert au renvoi d'une séance planifiée à sa plateforme (app/plan-return.ts).
   */
  async encodeCurrent(): Promise<{ bytes: Uint8Array; startMs: number; fileName: string } | undefined> {
    // La sortie est prise avant tout `await` : une reprise du pédalage pendant le chargement du SDK ne doit pas la changer.
    const rec = this.current();
    if (!rec?.samples.length) return undefined;
    const { encodeActivity, fitFileName } = await this.encoder();
    return { bytes: encodeActivity(rec), startMs: rec.startMs, fileName: fitFileName(rec.startMs) };
  }

  /** Le cycliste choisit de continuer : la sortie figée (si elle n'est pas déjà partie) cède la place à toute la sortie. */
  releaseFrozen(): void {
    if (!this.frozen) return;
    this.unfreeze();
    this.deps.log('le cycliste continue : l’export couvrira toute la sortie');
    this.emit('changed');
  }

  /** Nom proposé pour l'activité Strava. */
  defaultName(): string {
    return `Ma Moulinette - ${this.workoutName ?? this.route().name}`;
  }

  private route(): RiddenRoute {
    return this.ridden ?? this.deps.route();
  }

  /** Distance de la sortie que la suivante prolongera, en m ; 0 sans elle (rien d'enregistré, ou déjà envoyée ou téléchargée). */
  carriedM(): number {
    return this.current()?.samples.reduce((m, s) => s.distanceM ?? m, 0) ?? 0;
  }

  /** Où en est Strava pour cet appareil (voir `StravaReadiness`). */
  strava(): StravaReadiness {
    const s = this.stravaStatus;
    return !s?.configured ? 'none' : s.locked ? 'locked' : s.connected ? 'ready' : 'login';
  }

  /** Où en est un carnet pour ce compte (voir `PlatformReadiness`). */
  platform(id: LogPlatformId): PlatformReadiness {
    const s = this.platformStatus[id];
    return !s?.configured ? 'none' : s.connected ? 'ready' : 'login';
  }

  /**
   * Publie une sortie terminée avec le nom sous lequel elle partirait. Synchrone : la route et la séance sont celles de
   * l'instant. Ce qu'on en garde se décide à l'arrivée (app/last-ride-backup.ts), chargée à part.
   */
  private record(rec: Recording, name?: string): void {
    this.emit('recorded', rec, { name: name || this.defaultName(), description: activityDescription(this.route()) }, this.outing);
  }

  /** Télécharge une sortie sauvegardée sous son nom daté. */
  async downloadSaved(ride: SavedRide): Promise<void> {
    const { fitFileName } = await this.encoder();
    this.deps.platform.saveFile(fitFileName(ride.startMs), ride.fit);
  }

  /** Une sortie sauvegardée, prête à partir : elle ne touche ni à l'enregistrement ni à la sortie gardée en mémoire. */
  private fromSaved({ fit, startMs, timerS, name, description, sport }: SavedRide): Exported {
    return { bytes: fit, startMs, samples: Math.round(timerS), name, description, ...(sport ? { sport } : {}), sent: {}, outing: -1 };
  }

  async downloadFit(): Promise<void> {
    const { log } = this.deps;
    this.busy = true;
    try {
      const out = await this.prepare(undefined, 'strava');
      if (!out) {
        log('export FIT : rien à exporter');
        return;
      }
      const { fitFileName } = await this.encoder();
      this.deps.platform.saveFile(fitFileName(out.startMs), out.bytes);
      log(`export FIT : ${out.samples} échantillons, ${Math.round(out.bytes.length / 1024)} Ko`);
    } catch (e) {
      log(`export FIT impossible : ${errMsg(e)}`);
    } finally {
      this.busy = false;
      this.emit('changed');
    }
  }

  /**
   * Envoie la sortie à Strava sous le nom donné. À appeler dans le geste de l'utilisateur si `strava()` n'est pas
   * `ready` : la fenêtre de connexion doit s'ouvrir avant tout `await`.
   */
  sendToStrava(name?: string): Promise<StravaOutcome> {
    return this.stravaSend(() => this.prepare(name, 'strava'));
  }

  /** Renvoie à Strava une sortie sauvegardée. Comme `sendToStrava`, à appeler dans le geste si `strava()` n'est pas `ready`. */
  sendSavedToStrava(ride: SavedRide): Promise<StravaOutcome> {
    const out = this.fromSaved(ride);
    return this.stravaSend(async () => out);
  }

  private async stravaSend(take: () => Promise<Exported | undefined>): Promise<StravaOutcome> {
    const { log, platform } = this.deps;
    const strava = this.port;
    const fail = (message: string, kept: boolean): StravaOutcome => {
      log(`Strava : ${message}`);
      return { ok: false, message, kept, login: !!this.stravaStatus?.configured && !this.stravaStatus.connected };
    };
    // La fenêtre de connexion doit s'ouvrir dans le geste utilisateur, avant tout `await`, sinon elle est bloquée.
    if (this.stravaStatus?.locked) {
      // Site public : le relais Strava n'obéit qu'au propriétaire, qui saisit sa clé une seule fois par appareil.
      const key = platform.askOwnerKey(strava.ownerKey());
      if (!key) return { ok: false, message: tr('clé d’accès non saisie'), kept: true, login: false };
      strava.setOwnerKey(key.trim());
      await this.refreshStrava();
      if (this.stravaStatus?.locked) {
        strava.setOwnerKey('');
        return fail(tr('clé d’accès refusée'), true);
      }
    }
    const needsLogin = this.stravaStatus?.configured && !this.stravaStatus.connected;
    // Coquille native : pas de fenêtre, une session d'authentification système.
    const native = strava.isNative();
    const popup = needsLogin && !native ? platform.openLoginWindow() : null;
    this.busy = true;
    this.emit('changed');
    try {
      if (popup) popup.location.href = await strava.loginUrl();
      const out = await take();
      if (!out) return fail(tr('rien à envoyer'), false);
      if (needsLogin && native) {
        await strava.nativeLogin();
        await this.refreshStrava();
        if (!this.stravaStatus?.connected) return fail(tr('connexion non terminée, la sortie est gardée en mémoire pour un nouvel essai'), true);
        log(`Strava : connecté${this.stravaStatus.athlete ? ` (${this.stravaStatus.athlete})` : ''}`);
      } else if (needsLogin) {
        if (!popup) return fail(tr('fenêtre de connexion bloquée par le navigateur, autoriser les fenêtres puis réessayer'), true);
        // Le succès se lit dans le statut du relais, pas dans le message de la fenêtre : Strava peut couper `window.opener`.
        await strava.waitForLogin(popup);
        await this.refreshStrava();
        if (!this.stravaStatus?.connected) return fail(tr('connexion non terminée, la sortie est gardée en mémoire pour un nouvel essai'), true);
        log(`Strava : connecté${this.stravaStatus.athlete ? ` (${this.stravaStatus.athlete})` : ''}`);
      }

      log('Strava : envoi en cours…');
      const result = await strava.send(out.bytes, { name: out.name, description: out.description, externalId: `mamoulinette-${out.startMs}`, ...(out.sport ? { sport: out.sport } : {}) });
      if (result.ok) {
        out.sent.strava = true;
        this.noteDelivered(out);
        log(
          result.processing
            ? tr('Strava : fichier reçu, traitement en cours chez Strava')
            : tr('Strava : activité créée {url}', { url: result.activityUrl ?? '' }),
        );
        return { ok: true, name: out.name, ...(result.activityUrl ? { activityUrl: result.activityUrl } : {}), ...(result.processing ? { processing: true } : {}) };
      }
      if (result.reason === 'not_connected') await this.refreshStrava(); // le prochain clic rouvrira la connexion
      const duplicate = result.reason === 'rejected' && /duplicate/i.test(result.message);
      if (result.reason === 'rejected') out.sent.strava = true; // Strava a statué : inutile de renvoyer le même fichier
      if (duplicate) this.noteDelivered(out);
      return fail(`${duplicate ? tr('déjà envoyée') : tr('échec')} (${result.message})`, result.reason !== 'rejected');
    } catch (e) {
      popup?.close();
      return fail(tr('échec ({error}), la sortie est gardée en mémoire', { error: errMsg(e) }), true);
    } finally {
      this.busy = false;
      this.emit('changed');
    }
  }

  /**
   * Fin de sortie : envoie la sortie à Strava et aux carnets, chacun s'il est prêt, sous le nom donné. Strava d'abord : sa
   * fenêtre de connexion doit s'ouvrir dans le geste du cycliste, avant tout `await`. Un échec de l'un n'empêche pas l'autre,
   * et chacun ne reçoit la sortie qu'une fois (un nouvel essai ne renvoie que ce qui manque).
   */
  async sendEverywhere(name?: string): Promise<StravaOutcome> {
    const viaStrava = this.strava() !== 'none';
    const targets = LOG_PLATFORMS.filter((id) => this.platform(id) === 'ready');
    // Nouvel essai : la sortie gardée n'est déjà plus à envoyer là où elle est arrivée (sauf si une autre sortie la remplace).
    const delivered = (dest: Destination) => !this.frozen && this.recorder.sampleCount === 0 && !!this.exported?.sent[dest];
    const sentName = () => this.exported?.name ?? name ?? this.defaultName();
    const strava: StravaOutcome | undefined = viaStrava
      ? delivered('strava') ? { ok: true, name: sentName() } : await this.sendToStrava(name)
      : undefined;
    const platforms: PlatformResult[] = [];
    for (const id of targets) {
      platforms.push({ id, outcome: delivered(id) ? { ok: true, name: sentName() } : await this.sendToPlatform(id, name) });
    }
    return combine(strava, platforms);
  }

  /**
   * Envoie la sortie à un carnet sous le nom donné. Le serveur écarte les doublons (même `externalId`) : un second envoi
   * du même fichier répond « déjà reçue », pas une erreur.
   */
  sendToPlatform(id: LogPlatformId, name?: string): Promise<PlatformOutcome> {
    return this.platformSend(id, () => this.prepare(name, id));
  }

  /** Renvoie à un carnet une sortie sauvegardée. */
  sendSavedToPlatform(id: LogPlatformId, ride: SavedRide): Promise<PlatformOutcome> {
    const out = this.fromSaved(ride);
    return this.platformSend(id, async () => out);
  }

  private async platformSend(id: LogPlatformId, take: () => Promise<Exported | undefined>): Promise<PlatformOutcome> {
    const { log } = this.deps;
    const port = this.deps.platforms?.[id];
    const label = LOG_PLATFORM_LABEL[id];
    const fail = (message: string, kept: boolean): PlatformOutcome => {
      log(`${label} : ${message}`);
      return { ok: false, message, kept };
    };
    if (!port) return fail(tr('non disponible'), false);
    this.busy = true;
    this.emit('changed');
    try {
      const out = await take();
      if (!out) return fail(tr('rien à envoyer'), false);
      log(`${label} : envoi en cours…`);
      const result = await port.upload(out.bytes, { name: out.name, externalId: `mamoulinette-${out.startMs}` });
      out.sent[id] = true;
      this.noteDelivered(out);
      log(result.created ? tr('{label} : sortie reçue {n}', { label, n: result.activityUrl ?? '' }).trim() : tr('{label} : sortie déjà reçue', { label }));
      return { ok: true, name: out.name, ...(result.activityUrl ? { activityUrl: result.activityUrl } : {}), ...(result.created ? {} : { duplicate: true }) };
    } catch (e) {
      // Accès refusé : le prochain essai passera par la fenêtre de connexion.
      void this.refreshPlatform(id);
      return fail(tr('échec ({error}), la sortie est gardée en mémoire', { error: errMsg(e) }), true);
    } finally {
      this.busy = false;
      this.emit('changed');
    }
  }

  /** À rappeler quand un carnet est relié ou délié depuis la fenêtre du menu. */
  refreshPlatform(id: LogPlatformId): Promise<void> {
    const port = this.deps.platforms?.[id];
    if (!port) return Promise.resolve();
    return port
      .status()
      .then((s) => void (this.platformStatus[id] = s))
      .catch(() => void delete this.platformStatus[id]) // pas de serveur ou pas de compte : le bouton reste caché
      .finally(() => this.emit('changed'));
  }

  private refreshStrava(): Promise<void> {
    return this.port
      .status()
      .then((s) => void (this.stravaStatus = s))
      .catch(() => void (this.stravaStatus = undefined)); // pas de relais (build statique) : le bouton Strava reste caché
  }

  private encoder(): Promise<FitEncoder> {
    return this.deps.loadEncoder ? this.deps.loadEncoder() : import('../infra/export/fit-activity');
  }

  /**
   * Fige la sortie en cours en fichier FIT ; sans sortie en cours, reprend la dernière non envoyée. Juste après une
   * séance terminée ou une sortie arrêtée, la sortie s'arrête à cet instant : les secondes d'après sont écartées.
   */
  private async prepare(name: string | undefined, dest: Destination): Promise<Exported | undefined> {
    // La sortie figée est prise avant tout `await` : une reprise du pédalage pendant le chargement ne doit pas l'abandonner.
    const pending = this.frozen;
    this.frozen = undefined;
    this.awaitingEnd = false;
    const outing = this.outing;
    // Le SDK FIT est chargé avant `finish`, qui vide l'enregistrement.
    const { encodeActivity } = await this.encoder();
    const rec = pending ?? this.recorder.finish(this.clock());
    if (pending) this.recorder.reset();
    if (!rec) {
      if (this.exported && name) this.exported.name = name;
      return this.exported && !this.exported.sent[dest] ? this.exported : undefined;
    }
    this.record(rec, name);
    this.exported = {
      bytes: encodeActivity(rec),
      startMs: rec.startMs,
      samples: rec.samples.length,
      name: name || this.defaultName(),
      description: activityDescription(this.route()),
      ...(rec.sport === 'run' ? { sport: 'run' as const } : {}),
      sent: {},
      outing,
    };
    this.workoutName = undefined;
    return this.exported;
  }

  private freeze(why: string, trimIdle = false): void {
    const now = this.clock();
    this.recorder.tick(now); // la dernière seconde, si le tick à 1 Hz ne l'a pas encore prise
    this.awaitingEnd = false;
    this.frozen = this.recorder.snapshot(now, { trimIdle });
    if (!this.frozen) return;
    this.record(this.frozen);
    this.watchFrom = this.frozen.endMs;
    const effort = this.recorder.sport === 'run' ? 'course' : 'pédalage';
    this.deps.log(`${why} : l’export s’arrêtera ici (${this.frozen.samples.length} s), sauf si tu repars (arrêt puis ${RESUME_S} s de ${effort})`);
    this.emit('changed');
  }
}
