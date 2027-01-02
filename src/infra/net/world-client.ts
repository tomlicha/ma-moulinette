/**
 * Connexion du joueur à la salle temps réel : envoie son état, reçoit celui des autres et les rend affichables
 * (piste reconstruite, course lissée). Sans DOM ni Three.js : la vue 3D et le HUD lisent `riders()`.
 */
import { tr } from '../../shared/i18n/tr';
import type { PackZone } from '../../domain/group/effort-zone';
import type { RoadNetwork } from '../../domain/course/network';
import { RemoteTrack } from '../../domain/course/remote-track';
import type { JourneyPoint, NetPosition } from '../../domain/course/track';
import { Interpolator } from './interpolation';
import type { Workout } from '../../domain/workout/model';
import { parseServerMessage, type ClientGroupMessage, type JoinableBy, type ServerGroupMessage } from './group-protocol';
import { networkSignature, PROTOCOL_VERSION, StateCodec } from './protocol';
import { isFigure, type Figure } from '../../shared/figure';
import { DEFAULT_LOOK, type Activity, type Look, type LookSport } from '../../domain/progress/wardrobe/look';
import type { LogLevel } from '../../shared/util/log';
import { CLOSE_NAME_PENDING, CLOSE_OUTDATED, CLOSE_REPLACED, CLOSE_SIGNED_OUT } from '../../shared/protocol/close-codes';
import { PING } from '../../shared/protocol/ping';

export const WORLD_PATH = '/api/world/ws';
/** Cadence d'envoi pendant la sortie, en ms. */
export const SEND_EVERY_MS = 250;
/** À l'arrêt, au plus un état par ce temps, en ms ; la salle garde la place : on ne la redit que si elle change. */
export const IDLE_SEND_EVERY_MS = 2000;
/** Un coureur qui roulait, absent des instantanés depuis ce temps, disparaît, en ms ; à l'arrêt, il reste jusqu'à son départ. */
const FORGET_MS = 5000;
const BACKOFF_MS = [1000, 2000, 4000, 8000, 15000];

export type WorldStatus =
  | 'offline' // pas encore connecté, ou déconnecté volontairement
  | 'connecting'
  | 'online'
  | 'retrying' // connexion perdue, nouvel essai programmé
  | 'replaced' // le même compte s'est connecté ailleurs
  | 'outdated' // l'application n'a pas la même version que le serveur : recharger la page
  | 'signed-out' // pas de session valide : se connecter avec Strava
  | 'name-pending'; // le coureur doit d'abord valider le nom montré aux autres

export interface LocalState {
  pos: NetPosition;
  speedMs: number;
  powerW: number;
  cadenceRpm: number;
  riding: boolean;
}

export interface RemoteRiderView {
  slot: number;
  name: string;
  /** Distance sur sa piste : sert à l'animation, sans rapport avec la distance du joueur local. */
  d: number;
  point: JourneyPoint;
  gradePct: number;
  speedMs: number;
  cadenceRpm: number;
  powerW: number;
  riding: boolean;
  /** Membre de ma séance de groupe : son rang d'arrivée parmi les autres. La vue le place autour de moi. */
  groupRank?: number;
  /** Sa place dans le peloton selon son effort ; absente : dedans. */
  zone?: PackZone;
  /** Écart en travers depuis ma voie, en m : sa place dans le peloton. */
  sideM?: number;
  /** Placé par la vue dans le peloton : il est avec moi, même s'il est derrière. */
  inPack?: true;
  /** Son personnage (homme, femme). */
  figure: Figure;
  /** À vélo ou à pied, sa tenue de ce sport, et ce qu'il fait. */
  sport: LookSport;
  outfit: Look['outfit'];
  activity: Activity;
  /** La couleur du maillot qu'il a choisi ; absente : celle de sa place. */
  jerseyColor?: number;
}

interface Remote {
  slot: number;
  name: string;
  /** Sa dernière position reçue, telle qu'il l'a envoyée. */
  pos?: NetPosition;
  track: RemoteTrack;
  interp: Interpolator;
  powerW: number;
  riding: boolean;
  seenAt: number;
}

type SocketLike = Pick<WebSocket, 'send' | 'close' | 'readyState'> & {
  binaryType: BinaryType;
  onopen: ((ev: Event) => unknown) | null;
  onclose: ((ev: CloseEvent) => unknown) | null;
  onmessage: ((ev: MessageEvent) => unknown) | null;
  onerror: ((ev: Event) => unknown) | null;
};

export interface WorldClientOptions {
  /** Adresse de la salle ; par défaut, celle du site courant. */
  url?: string;
  createSocket?: (url: string) => SocketLike;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (t: unknown) => void;
}

/** L'allure d'un autre coureur telle que la salle la dit : elle l'a déjà contrôlée (`checkLook`, server/room.ts). */
function heardLook(raw: unknown): Look | undefined {
  const { sport, outfit, activity } = (raw ?? {}) as Partial<Look>;
  return (sport === 'bike' || sport === 'run') && outfit && activity ? { sport, outfit, activity } : undefined;
}

/** Ce que le navigateur sait d'une connexion qui vient de tomber : de quoi dire qui l'a coupée (1006 : réseau ou plateforme, 4xxx : la salle). */
export interface WorldCloseInfo {
  code: number;
  reason: string;
  /** Temps passé en ligne avant la coupure, en s ; `undefined` si la salle n'avait jamais répondu. */
  onlineS: number | undefined;
  /** Temps écoulé depuis le dernier message de la salle, en s ; `undefined` si elle n'avait rien dit. */
  silentS: number | undefined;
  /** Délai avant le nouvel essai, en s ; `undefined` si le client n'en refera pas. */
  retryInS: number | undefined;
}

/**
 * La ligne de journal d'une fermeture et son niveau. Seule une coupure subie page visible est une panne : page masquée,
 * le navigateur ou la veille de l'appareil coupent les connexions, et une fermeture voulue par la salle n'en est pas une.
 */
export function closeLine(i: WorldCloseInfo, visibility: DocumentVisibilityState): [msg: string, level: LogLevel] {
  const lost = i.retryInS !== undefined;
  const what = lost ? 'connexion perdue' : 'fermée par la salle';
  const msg = `multijoueur : ${what} (code ${i.code} ${i.reason || '-'}, en ligne ${i.onlineS ?? '-'} s, muette ${i.silentS ?? '-'} s, page ${visibility})`;
  return [msg, lost && visibility === 'visible' ? 'error' : 'info'];
}

export class WorldClient {
  onStatus?: (s: WorldStatus) => void;
  /** Une connexion tombée sans que la page l'ait demandé. */
  onClosed?: (info: WorldCloseInfo) => void;
  /** Arrivées et départs, pour le journal ou une notification. */
  onRoster?: (event: 'join' | 'leave', name: string) => void;
  /** Ce que le serveur dit du suivi : accepté, fini, quelqu'un me suit ou ne me suit plus. */
  onGroup?: (msg: ServerGroupMessage) => void;
  /** L'allure de quelqu'un est arrivée, a changé, ou il est parti. */
  onLook?: () => void;
  /** La couleur du maillot d'une tenue ; posée par la composition, qui charge le catalogue à part. */
  jerseyColorOf?: (outfit: Look['outfit']) => number | undefined;
  /** Un message de la salle vient d'arriver. */
  onHeard?: () => void;
  /** Un message que ce client ne lit pas lui-même (les maillots, composition/jersey-kit.ts). */
  onOther?: (msg: Record<string, unknown>) => void;

  private readonly codec: StateCodec;
  private readonly remotes = new Map<number, Remote>();
  private readonly names = new Map<number, string>();
  /** Les coureurs au personnage féminin ; les autres ont celui d'origine. */
  private readonly women = new Set<number>();
  private figure: Figure = 'm';
  private readonly looks = new Map<number, Look>();
  private look: Look = DEFAULT_LOOK;
  /** La dernière place envoyée, ou à envoyer : on y reste à l'arrêt (voir `StayVisible`). */
  lastPos: NetPosition | undefined;
  /** La place que la salle me sait à l'arrêt ; absente tant que je roule ou que je n'ai rien dit sur cette connexion. */
  parkedSent: NetPosition | undefined;
  /** Quand mon dernier état est parti ; jamais sur une connexion neuve. */
  sentAt = -Infinity;
  private socket: SocketLike | undefined;
  private selfSlot: number | undefined;
  private status_: WorldStatus = 'offline';
  private attempt = 0;
  private retryTimer: unknown;
  private wanted = false;
  private onlineAt: number | undefined;
  private lastMessageAt: number | undefined;
  private lastClose: WorldCloseInfo | undefined;
  private joinable: JoinableBy = 'all';
  private friends: readonly string[] = [];
  private readonly now: () => number;

  constructor(
    readonly network: RoadNetwork,
    private readonly opts: WorldClientOptions = {},
  ) {
    this.codec = new StateCodec(network);
    this.now = opts.now ?? (() => performance.now());
  }

  get status(): WorldStatus {
    return this.status_;
  }

  /** Nombre de coureurs dans la salle, le joueur compris (0 hors connexion). */
  get population(): number {
    return this.status_ === 'online' ? this.names.size : 0;
  }

  /** Qui peut me rejoindre : retenu, renvoyé à chaque connexion. */
  setJoinable(who: JoinableBy): void {
    this.joinable = who;
    this.sendGroup({ type: 'joinable', who });
  }

  /** Mon personnage : retenu, renvoyé à chaque connexion s'il n'est pas celui d'origine. */
  setFigure(figure: Figure): void {
    if (figure === this.figure) return;
    this.figure = figure;
    this.sendGroup({ type: 'figure', figure });
  }

  /** Mon allure : retenue, renvoyée à chaque connexion. */
  setLook(look: Look): void {
    if (JSON.stringify(look) === JSON.stringify(this.look)) return;
    this.look = look;
    this.sendGroup({ type: 'look', ...look });
  }

  /** L'allure du coureur `slot` ; la composition peut la remplacer par une qui pose les maillots des records. */
  lookOf = (slot: number): Look => this.looks.get(slot) ?? DEFAULT_LOOK;

  /** Mes amis (identifiants de compte) : la salle les montre en tête et laisse entrer ceux de « mes amis ». Retenus, renvoyés à chaque connexion. */
  setFriends(ids: readonly string[]): void {
    this.friends = ids;
    this.sendGroup({ type: 'friends', ids: [...ids] });
  }

  /** Rejoindre et suivre le coureur `slot` ; la réponse arrive par `onGroup` (`followStart` ou `followEnd`). */
  follow(slot: number): void {
    this.sendGroup({ type: 'follow', slot });
  }

  /** Arrêter de suivre. */
  unfollow(): void {
    this.sendGroup({ type: 'unfollow' });
  }

  /** Le coureur suivi renvoie un suiveur. */
  refuseFollower(slot: number): void {
    this.sendGroup({ type: 'refuse', slot });
  }

  /** Qui est en ligne (filtré par le nom `q`) et quels groupes existent ; la réponse arrive par `onGroup` (`who`). */
  who(q = ''): void {
    this.sendGroup({ type: 'who', q });
  }

  /** Une mesure de l'horloge commune : `time` revient par `onGroup` avec l'heure du serveur. */
  ping(clientMs: number): void {
    this.sendGroup({ type: 'time', c: clientMs });
  }

  /** Crée une séance de groupe qui démarre dans `startInS` secondes, et la rejoint. La réponse est `groupState`. */
  createGroup(workout: Workout, courseId: string, startInS: number, ref: { ftpW: number; massKg: number }): void {
    this.sendGroup({ type: 'groupCreate', workout, courseId, startInS, ftpW: ref.ftpW, massKg: ref.massKg });
  }

  joinGroup(id: string): void {
    this.sendGroup({ type: 'groupJoin', id });
  }

  leaveGroup(): void {
    this.sendGroup({ type: 'groupLeave' });
  }

  /** Reprendre sa place dans le groupe `id` après une coupure : la salle répond `groupState`, ou `groupClosed` si la place a été rendue. */
  resumeGroup(id: string): void {
    this.sendGroup({ type: 'groupResume', id });
  }

  /** Ouvre (ou rejoint) la salle d'attente d'un rendez-vous ; réponse : `groupState`, ou `groupClosed` avec la raison. */
  openEvent(eventId: string): void {
    this.sendGroup({ type: 'groupOpen', eventId });
  }

  /** Le rendez-vous vient d'être annulé : la salle le vérifie et ferme son groupe. */
  eventCancelled(eventId: string): void {
    this.sendGroup({ type: 'eventCancelled', eventId });
  }

  /** Le créateur du groupe ramène le départ à dans dix secondes. La réponse est `groupTime`, à tout le groupe. */
  startGroupNow(): void {
    this.sendGroup({ type: 'groupStartNow' });
  }

  /** Ma place dans le peloton a changé ; la salle la redit à tout le groupe (`groupZone`). */
  zoneGroup(zone: PackZone): void {
    this.sendGroup({ type: 'groupZone', zone });
  }

  /** En balade : où j'en suis depuis le départ ; la salle le redit aux autres (`groupDistance`). */
  sayDistance(distanceM: number, pedalling: boolean): void {
    this.sendGroup({ type: 'groupDistance', distanceM, pedalling });
  }

  /** Le créateur du groupe choisit l'option `index` au carrefour qui précède la route `leg` du trajet. */
  routeGroup(leg: number, index: number): void {
    this.sendGroup({ type: 'groupRoute', leg, index });
  }

  /** Mon numéro dans la salle ; `undefined` hors connexion. */
  get slot(): number | undefined {
    return this.status_ === 'online' ? this.selfSlot : undefined;
  }

  /** Vrai si le coureur `slot` est dans la salle (suivi possible). */
  has(slot: number): boolean {
    return this.status_ === 'online' && this.names.has(slot);
  }

  /** Un message à la salle, s'il y en a une. */
  sendGroup(msg: ClientGroupMessage): void {
    if (this.status_ === 'online') this.socket?.send(JSON.stringify(msg));
  }

  /** L'état de la connexion, joint aux rapports d'erreur : ce qu'on sait de la salle au moment où quelque chose a mal tourné. */
  diagnostics() {
    return { status: this.status_, attempt: this.attempt, slot: this.selfSlot, lastClose: this.lastClose };
  }

  /** Secondes écoulées depuis `at` ; `undefined` si cela n'est jamais arrivé. */
  private ago(at: number | undefined) {
    return at === undefined ? undefined : Math.round((this.now() - at) / 1000);
  }

  /** Se connecte, et se reconnecte tout seul jusqu'à `disconnect()`. */
  connect(): void {
    this.wanted = true;
    if (!this.socket) this.open();
  }

  disconnect(): void {
    this.wanted = false;
    this.clearRetry();
    this.socket?.close(1000, 'fin');
    this.socket = undefined;
    this.reset();
    this.setStatus('offline');
  }

  /**
   * État du joueur local, à appeler à chaque pas de la sortie : l'envoi se limite tout seul à `SEND_EVERY_MS`
   * (`IDLE_SEND_EVERY_MS` à l'arrêt). `force` envoie tout de suite (arrêt de la sortie).
   */
  update(state: LocalState, force = false): void {
    this.lastPos = state.pos;
    if (this.status_ !== 'online' || !this.socket) return;
    const t = this.now();
    const every = state.riding ? SEND_EVERY_MS : IDLE_SEND_EVERY_MS;
    if (!force && t - this.sentAt < every) return;
    this.sentAt = t;
    this.parkedSent = state.riding ? undefined : state.pos;
    this.socket.send(this.codec.encodeState({ ...state, tMs: Math.round(t) }));
  }

  /** Signe de vie : l'hébergeur y répond sans réveiller la salle. */
  signOfLife(): void {
    if (this.status_ === 'online') this.socket?.send(PING);
  }

  /** La dernière position reçue du coureur `slot` (pour repartir derrière lui), `undefined` s'il est inconnu ou oublié. */
  positionOf(slot: number): NetPosition | undefined {
    return this.remotes.get(slot)?.pos;
  }

  /** Les autres coureurs, à l'instant local `nowMs`, prêts à dessiner. */
  riders(nowMs = this.now()): RemoteRiderView[] {
    const out: RemoteRiderView[] = [];
    for (const r of this.remotes.values()) {
      if (r.riding && nowMs - r.seenAt > FORGET_MS) {
        this.remotes.delete(r.slot);
        continue;
      }
      const s = r.interp.at(nowMs);
      if (!s || r.track.empty) continue;
      const look = this.lookOf(r.slot);
      const jerseyColor = this.jerseyColorOf?.(look.outfit);
      out.push({
        ...look,
        ...(jerseyColor !== undefined && { jerseyColor }),
        slot: r.slot,
        name: r.name,
        d: s.d,
        point: r.track.pointAt(s.d),
        gradePct: r.track.gradeAt(s.d),
        speedMs: s.stale ? 0 : s.speedMs,
        cadenceRpm: s.stale ? 0 : s.cadenceRpm,
        powerW: r.powerW,
        riding: r.riding && !s.stale,
        figure: this.women.has(r.slot) ? 'f' : 'm',
      });
    }
    return out;
  }

  private open() {
    this.clearRetry();
    this.setStatus(this.attempt ? 'retrying' : 'connecting');
    const q = new URLSearchParams({ v: String(PROTOCOL_VERSION), sig: String(networkSignature(this.network)) });
    const base = this.opts.url ?? `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}${WORLD_PATH}`;
    const socket = (this.opts.createSocket ?? ((u) => new WebSocket(u) as SocketLike))(
      `${base}${base.includes('?') ? '&' : '?'}${q}`,
    );
    socket.binaryType = 'arraybuffer';
    this.socket = socket;
    socket.onmessage = (ev) => this.onMessage(ev.data as string | ArrayBuffer);
    socket.onclose = (ev) => this.onClose(socket, ev.code, ev.reason ?? '');
    socket.onerror = () => {}; // suivi d'une fermeture, traitée là
  }

  private onMessage(data: string | ArrayBuffer) {
    this.lastMessageAt = this.now();
    if (typeof data === 'string') this.onText(data);
    else this.onSnapshot(data);
    this.onHeard?.();
  }

  private onSnapshot(data: ArrayBuffer) {
    const entries = this.codec.decodeSnapshot(data);
    if (!entries) return;
    const t = this.now();
    for (const { slot, state } of entries) {
      if (slot === this.selfSlot) continue;
      let r = this.remotes.get(slot);
      if (!r) {
        r = {
          slot,
          name: this.names.get(slot) ?? tr('Coureur|vélo'),
          track: new RemoteTrack(this.network),
          interp: new Interpolator(),
          powerW: 0,
          riding: false,
          seenAt: t,
        };
        this.remotes.set(slot, r);
      }
      r.pos = state.pos;
      const obs = r.track.observe(state.pos);
      if (!obs) continue;
      // Replacé, ou reparti après un long arrêt (page endormie) : l'ancien écart d'horloge n'a plus de sens non plus.
      if (obs.reset || (state.riding && !r.riding)) r.interp = new Interpolator();
      r.interp.push(t, { t: state.tMs, d: obs.d, speedMs: state.riding ? state.speedMs : 0, cadenceRpm: state.cadenceRpm });
      r.powerW = state.powerW;
      r.riding = state.riding;
      r.seenAt = t;
    }
  }

  private onText(text: string) {
    let msg: { type?: string; slot?: number; name?: string; figure?: unknown; members?: { slot: number; name: string; figure?: unknown; look?: unknown }[] };
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'welcome' && typeof msg.slot === 'number') {
      this.reset();
      this.selfSlot = msg.slot;
      for (const m of msg.members ?? []) {
        this.names.set(m.slot, m.name);
        if (m.figure === 'f') this.women.add(m.slot);
        const look = heardLook(m.look);
        if (look) this.looks.set(m.slot, look);
      }
      this.attempt = 0;
      this.sentAt = -Infinity;
      this.parkedSent = undefined;
      this.onlineAt = this.now();
      this.setStatus('online');
      if (this.joinable !== 'all') this.sendGroup({ type: 'joinable', who: this.joinable });
      if (this.friends.length) this.sendGroup({ type: 'friends', ids: [...this.friends] });
      if (this.figure !== 'm') this.sendGroup({ type: 'figure', figure: this.figure });
      if (this.look !== DEFAULT_LOOK) this.sendGroup({ type: 'look', ...this.look });
      this.onLook?.();
    } else if (msg.type === 'look' && typeof msg.slot === 'number') {
      const look = heardLook(msg);
      if (!look) return;
      this.looks.set(msg.slot, look);
      this.onLook?.();
    } else if (msg.type === 'figure' && typeof msg.slot === 'number' && isFigure(msg.figure)) {
      if (msg.figure === 'f') this.women.add(msg.slot);
      else this.women.delete(msg.slot);
    } else if (msg.type === 'join' && typeof msg.slot === 'number' && typeof msg.name === 'string') {
      this.names.set(msg.slot, msg.name);
      const r = this.remotes.get(msg.slot);
      if (r) r.name = msg.name;
      this.onRoster?.('join', msg.name);
    } else if (msg.type === 'leave' && typeof msg.slot === 'number') {
      const name = this.names.get(msg.slot);
      this.names.delete(msg.slot);
      this.women.delete(msg.slot);
      this.looks.delete(msg.slot);
      this.remotes.delete(msg.slot);
      this.onLook?.();
      if (name) this.onRoster?.('leave', name);
    } else {
      const group = parseServerMessage(msg as Record<string, unknown>);
      if (group) this.onGroup?.(group);
      else this.onOther?.(msg as Record<string, unknown>);
    }
  }

  private onClose(socket: SocketLike, code: number, reason: string) {
    if (socket !== this.socket) return; // ancienne connexion
    const onlineS = this.ago(this.onlineAt);
    const silentS = this.ago(this.lastMessageAt);
    this.socket = this.onlineAt = this.lastMessageAt = undefined;
    this.reset();
    const final = (
      { [CLOSE_OUTDATED]: 'outdated', [CLOSE_REPLACED]: 'replaced', [CLOSE_SIGNED_OUT]: 'signed-out', [CLOSE_NAME_PENDING]: 'name-pending' } as Record<number, WorldStatus>
    )[code];
    const delay = BACKOFF_MS[Math.min(this.attempt, BACKOFF_MS.length - 1)]!;
    this.lastClose = { code, reason, onlineS, silentS, retryInS: !final && this.wanted ? delay / 1000 : undefined };
    this.onClosed?.(this.lastClose);
    if (final) return this.setStatus(final);
    if (!this.wanted) return this.setStatus('offline');
    this.attempt++;
    this.setStatus('retrying');
    this.retryTimer = (this.opts.setTimer ?? setTimeout)(() => this.open(), delay);
  }

  private reset() {
    this.remotes.clear();
    this.names.clear();
    this.women.clear();
    this.looks.clear();
    this.selfSlot = undefined;
  }

  private clearRetry() {
    if (this.retryTimer !== undefined) (this.opts.clearTimer ?? ((t) => clearTimeout(t as number)))(this.retryTimer);
    this.retryTimer = undefined;
  }

  private setStatus(s: WorldStatus) {
    if (s === this.status_) return;
    this.status_ = s;
    this.onStatus?.(s);
  }
}
