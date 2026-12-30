/**
 * Salle temps réel : les coureurs d'un même monde. Le serveur ne simule rien : chacun calcule sa propre position,
 * la salle vérifie que l'état reçu est plausible, garde le dernier de chaque coureur et renvoie à tous un instantané
 * 4 fois par seconde. Logique pure, sans dépendance à Cloudflare : le Durable Object (`worker/world-room.ts`) ne fait
 * que brancher les WebSocket dessus.
 *
 * Messages texte (JSON), serveur → client :
 *   { type: 'welcome', slot, members: [{ slot, name, figure?, look? }] }   à la connexion ; `slot` est le numéro du nouveau venu ;
 *                                                           `figure: 'f'` pour un personnage féminin, absent sinon
 *   { type: 'join', slot, name }                            un coureur arrive
 *   { type: 'figure', slot, figure }                        un coureur a changé de personnage
 *   { type: 'look', slot, sport, outfit, activity }         un coureur a changé de sport, de tenue ou d'activité
 *   { type: 'leave', slot }                                  un coureur part
 *   { type: 'jerseys', slots: { numéro: 'polka' | 'green' } }  qui porte un maillot de record (à l'arrivée, puis à chaque changement)
 *
 * Quand personne ne roule, rien ne part à intervalle : une place à l'arrêt est dite une fois (à tous, puis à chaque
 * arrivant) et gardée avec la connexion, pour que l'objet puisse s'endormir.
 */
import type { PackZone } from '../domain/group/effort-zone';
import { CLOSE_NAME_PENDING, CLOSE_OUTDATED, CLOSE_REPLACED, CLOSE_SIGNED_OUT, CLOSE_SILENT } from '../shared/protocol/close-codes';
import type { RoadNetwork } from '../domain/course/network';
import type { NetPosition } from '../domain/course/track';
import { INTEREST_K, INTEREST_RANGE_M, MSG_SNAPSHOT, SNAPSHOT_MAX, StateCodec, STATE_BYTES } from '../infra/net/protocol';
import { parseClientMessage, type ClientGroupMessage, type FollowEndReason, type GroupMember, type JoinableBy, type OnlineRider, type ServerGroupMessage } from '../infra/net/group-protocol';
import { FollowBook } from './follow-book';
import { MAX_FRIENDS } from '../shared/protocol/friends';
import { AWAY_GRACE_MS, Groups, type GroupSnapshot, type GroupStore } from './groups';
import type { ReadRoomEvent, RoomEventResult } from './events';
import type { Figure } from '../shared/figure';
import type { Look } from '../domain/progress/wardrobe/look';
import type { JerseyKind } from '../domain/segments/jerseys';

/** Cadence des instantanés, en ms. */
export const TICK_MS = 250;
/** Une connexion sans signe de vie depuis ce temps est retirée, en ms : large, un onglet caché ralentit ses minuteries. */
export const SILENT_MS = 5 * 60_000;
/** Écart entre deux recherches des connexions muettes pendant qu'on roule, en ms. */
const SWEEP_MS = 10_000;
/** Un état en route plus vieux n'est plus relayé, en ms : le coureur ne donne plus de nouvelles. */
export const STATE_TTL_MS = 10_000;
/** Écart minimal entre deux états acceptés d'un même coureur, en ms : au-delà de 10 Hz, le surplus est ignoré. */
const MIN_INTERVAL_MS = 90;
/**
 * Envoie à un coureur, sans jamais laisser l'échec d'un envoi atteindre les autres. Un navigateur parti (iPhone verrouillé,
 * onglet fermé) laisse une WebSocket close que la salle ne sait pas encore : `send` y lève, et l'exception, remontée jusqu'au
 * Durable Object, y remettait tout à zéro et coupait aussi les coureurs bien connectés. Le départ de celui-là arrive par
 * l'événement de fermeture.
 */
function deliver(conn: Connection, data: string | ArrayBuffer): void {
  try {
    conn.send(data);
  } catch {
    // Connexion déjà fermée.
  }
}

/** Écart minimal entre deux « qui est en ligne » d'un même coureur, en ms : la réponse coûte un parcours de la salle. */
const MIN_WHO_INTERVAL_MS = 1000;
/** Coureurs montrés par une réponse « qui est en ligne ». */
export const WHO_MAX = 30;
/** Vitesse au-delà de laquelle un état est rejeté, en m/s (126 km/h : une descente de col, pas plus). */
export const MAX_SPEED_MS = 35;

export { CLOSE_NAME_PENDING, CLOSE_OUTDATED, CLOSE_REPLACED, CLOSE_SIGNED_OUT };

const ENTRY_BYTES = 2 + STATE_BYTES - 1;
/** Côté d'une case de l'index spatial, en m : de quoi trouver les voisins sans parcourir toute la salle. */
const CELL_M = 150;
/** La salle relit les maillots au plus souvent tous les `JERSEY_MIN_MS`, et d'elle-même tous les `JERSEY_REFRESH_MS` tant qu'on roule. */
export const JERSEY_MIN_MS = 5_000;
export const JERSEY_REFRESH_MS = 60_000;
/** Écart posé entre deux mondes dans l'index spatial, en m : bien plus que le rayon d'intérêt et que tout monde. */
const WORLD_SPACING_M = 1_000_000;

export interface RoomOptions {
  /** Qui porte un maillot de record, par compte (la base). Sans elle, la salle n'en dit rien. */
  jerseys?: () => Promise<Map<string, JerseyKind>>;
  /** Voisins envoyés à chacun au-delà de `interestK + 1` coureurs. `Infinity` : tout le monde voit tout le monde. */
  interestK?: number;
  /** Rayon de voisinage, en m. */
  rangeM?: number;
  /** Où ranger les groupes pour qu'ils survivent à un redémarrage du Durable Object (voir `restoreGroups`). */
  groupStore?: GroupStore;
  /** Où ranger les listes d'amis envoyées par les coureurs, pour qu'elles survivent à un redémarrage (voir `restoreFriends`). */
  friendStore?: FriendListStore;
  /**
   * `userId` est-il parmi les amis de `ofUserId` (ceux que celui-ci a ajoutés) ? Sert au réglage « Qui peut me rejoindre : mes
   * amis ». Par défaut, les listes envoyées par les coureurs (`friends`) ; une autre règle ne sert qu'aux tests.
   */
  areFriends?: (userId: string, ofUserId: string) => boolean;
  /** Lit un rendez-vous du calendrier en base ; sans lui, leurs salles restent fermées. */
  events?: ReadRoomEvent;
  /** Reçoit le travail qui lit la base, pour que l'hôte l'attende (`waitUntil`). */
  defer?: (work: Promise<void>) => void;
}

/** Où la salle range la liste d'amis de chaque coureur connecté (le stockage du Durable Object). */
export interface FriendListStore {
  save(userId: string, ids: readonly string[]): void;
  remove(userId: string): void;
}

export interface Connection {
  send(data: string | ArrayBuffer): void;
  close(code: number, reason: string): void;
  /** Le dernier signe de vie vu par l'hôte sans réveiller la salle, en ms ; `undefined` s'il n'en sait rien. */
  heardAt?(): number | undefined;
  /** Garde le coureur avec la connexion, pour le retrouver au réveil de la salle (voir `Room.restore`). */
  save?(member: Member): void;
}

export interface Member {
  slot: number;
  userId: string;
  name: string;
  /** Qui peut le rejoindre ; absent : tout le monde. */
  joinable?: JoinableBy;
  /** Son personnage ; absent : celui d'origine (`m`). */
  figure?: Figure;
  /** Son allure (sport, tenue, activité) ; absente tant qu'il ne l'a pas dite. */
  look?: Look;
  /** Les 18 octets de son état à l'arrêt ; absents tant qu'il roule ou n'a rien dit. */
  parked?: Uint8Array;
  /** Sa place dans le peloton de sa séance de groupe ; absente : dedans. */
  zone?: PackZone;
}

interface Live extends Member {
  conn: Connection;
  /** Qui peut le rejoindre. Par défaut tout le monde, tant que la liste d'amis n'existe pas (docs/design/groupe.md). */
  joinable: JoinableBy;
  /** Son personnage a changé depuis le dernier instantané : à annoncer au prochain (`tick`), une fois. */
  figureDirty?: boolean;
  /** De même pour son allure. */
  lookDirty?: boolean;
  /** Le dernier état accepté roulait. */
  riding?: boolean;
  /** Arrêt ou départ à dire au prochain instantané, même à ceux qui sont hors de portée. */
  announce?: boolean;
  /** Dernière demande « qui est en ligne », en ms : on n'en traite pas plus d'une par `MIN_WHO_INTERVAL_MS`. */
  lastWhoAt?: number;
  /** Une salle de rendez-vous est en cours de lecture pour lui : on n'en lit pas deux à la fois. */
  opening?: boolean;
  /** Les 18 octets d'état du dernier message accepté, prêts à relayer. */
  body?: Uint8Array;
  at: number;
  /** Position dans le monde du dernier état accepté, en m (index spatial). */
  x: number;
  z: number;
}

interface Near {
  m: Live;
  d2: number;
}

/** Minuscules sans accents : « Léa » se trouve en tapant « lea ». */
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export class Room {
  private readonly members = new Map<number, Live>();
  private readonly codec: StateCodec;
  /**
   * Prochain numéro à essayer. Les numéros ne sont pas réattribués aussitôt libérés : la fermeture tardive d'une
   * ancienne connexion ne doit pas faire partir le coureur qui aurait repris son numéro.
   */
  private nextSlot = 1;
  /** Messages rejetés (mal formés ou invraisemblables) : à surveiller. */
  rejected = 0;
  private sweptAt = -Infinity;
  private readonly interestK: number;
  private readonly rangeM: number;
  private readonly follows = new FollowBook();
  private readonly groups: Groups;
  private readonly areFriends: (userId: string, ofUserId: string) => boolean;
  /** Les amis de chaque compte connecté (ceux qu'il a ajoutés), tels qu'il les a envoyés : il est le seul à en décider. */
  private readonly friendsOf = new Map<string, Set<string>>();
  private readonly friendStore: FriendListStore | undefined;
  private readonly events: ReadRoomEvent | undefined;
  private readonly defer: (work: Promise<void>) => void;
  private readonly readJerseys: RoomOptions['jerseys'];
  /** Qui porte quoi, par compte ; inconnu tant que la base n'a pas répondu (salle neuve ou réveillée) : on n'en dit rien. */
  private holders: Map<string, JerseyKind> | undefined;
  /** La dernière carte des maillots dite à tous ; la première lue part toujours, même vide. */
  private jerseysSaid: string | undefined;
  private jerseysReadAt = -Infinity;
  /** Une relecture est demandée, ou en cours. */
  private jerseysAsked = false;
  private jerseysReading = false;

  constructor(
    private readonly network: RoadNetwork,
    private readonly now: () => number = () => Date.now(),
    opts: RoomOptions = {},
  ) {
    this.codec = new StateCodec(network);
    this.interestK = opts.interestK ?? INTEREST_K;
    this.rangeM = opts.rangeM ?? INTEREST_RANGE_M;
    this.friendStore = opts.friendStore;
    this.areFriends = opts.areFriends ?? ((userId, ofUserId) => this.friendsOf.get(ofUserId)?.has(userId) ?? false);
    this.groups = new Groups(opts.groupStore);
    this.events = opts.events;
    this.defer = opts.defer ?? ((work) => void work);
    this.readJerseys = opts.jerseys;
  }

  get size(): number {
    return this.members.size;
  }

  /** Vrai si un coureur roule : tant que c'est le cas, il faut des instantanés. */
  get active(): boolean {
    const t = this.now();
    for (const m of this.members.values()) if (m.riding && t - m.at < STATE_TTL_MS) return true;
    return false;
  }

  /**
   * Fait entrer un coureur et renvoie son numéro. Un compte déjà présent (autre onglet, autre appareil) est remplacé :
   * l'ancienne connexion est fermée.
   */
  join(user: { id: string; name: string }, conn: Connection): number {
    for (const m of [...this.members.values()]) {
      if (m.userId === user.id) {
        this.leave(m.slot, true);
        m.conn.close(CLOSE_REPLACED, 'connecté ailleurs');
      }
    }
    this.sweep();
    const slot = this.freeSlot();
    this.members.set(slot, { slot, userId: user.id, name: user.name, conn, joinable: 'all', at: 0, x: 0, z: 0 });
    const members = [...this.members.values()].map(({ slot, name, figure, look }) => ({ slot, name, ...(figure === 'f' && { figure }), ...(look && { look }) }));
    deliver(conn, JSON.stringify({ type: 'welcome', slot, members }));
    // Ceux qui sont à l'arrêt ne reviendront pas dans les instantanés : leur place, une fois, à l'arrivant.
    const parked = [...this.members.values()].filter((m) => m.body && !m.riding);
    for (let i = 0; i < parked.length; i += SNAPSHOT_MAX) deliver(conn, this.encode(parked.slice(i, i + SNAPSHOT_MAX)));
    this.broadcast(JSON.stringify({ type: 'join', slot, name: user.name }), slot);
    this.tellJerseys(conn);
    this.sayJerseys();
    this.refreshJerseys();
    return slot;
  }

  /** Reprend un coureur déjà connecté, sans rien annoncer : réveil du Durable Object après une mise en veille. */
  restore(member: Member, conn: Connection): void {
    const live: Live = { ...member, conn, joinable: member.joinable ?? 'all', at: 0, x: 0, z: 0 };
    const state = member.parked && this.codec.decodeBody(member.parked);
    if (state && this.network.edges.has(state.pos.edgeId)) {
      live.body = member.parked;
      live.riding = false;
      this.place(live, state.pos);
    }
    this.members.set(member.slot, live);
    this.nextSlot = Math.max(this.nextSlot, member.slot + 1);
  }

  /**
   * Reprend les groupes rangés avant un redémarrage (à appeler après `restore` des coureurs : un coureur dont la connexion
   * n'a pas survécu est retiré de son groupe).
   */
  restoreGroups(snapshots: readonly GroupSnapshot[], next: number): void {
    this.groups.restore(snapshots, next, (slot) => this.members.has(slot));
  }

  /** Reprend les listes d'amis rangées avant un redémarrage (celles des comptes encore connectés). */
  restoreFriends(entries: readonly (readonly [string, readonly string[]])[]): void {
    const online = new Set([...this.members.values()].map((m) => m.userId));
    for (const [userId, ids] of entries) {
      if (online.has(userId)) this.friendsOf.set(userId, new Set(ids));
      else this.friendStore?.remove(userId);
    }
  }

  /**
   * Un coureur part. `keepPlace` : sa connexion est tombée sans qu'il l'ait voulu (réseau, iPhone qui s'endort, page rechargée) ;
   * il garde alors sa place dans son groupe `AWAY_GRACE_MS`, le temps de revenir (`groupResume`).
   */
  leave(slot: number, keepPlace = false): void {
    const gone = this.members.get(slot);
    if (!this.members.delete(slot)) return;
    // La liste d'amis part avec la dernière connexion du compte : à sa reconnexion, la page la renvoie.
    if (gone && ![...this.members.values()].some((m) => m.userId === gone.userId) && this.friendsOf.delete(gone.userId)) this.friendStore?.remove(gone.userId);
    const { wasFollowing, followers } = this.follows.drop(slot);
    if (!(keepPlace && gone && this.groups.suspend(slot, gone.userId, this.now() + AWAY_GRACE_MS))) this.leaveGroup(slot);
    this.broadcast(JSON.stringify({ type: 'leave', slot }));
    this.sayJerseys(); // son maillot part avec lui : son numéro peut servir à un autre
    if (!this.holders) this.refreshJerseys(); // au réveil, un départ ne fait tourner aucun instantané : relire ici
    if (wasFollowing !== undefined) this.tell(wasFollowing, { type: 'unfollowedBy', slot });
    for (const f of followers) this.tell(f, { type: 'followEnd', reason: 'left' });
  }

  /** Message reçu d'un coureur : un état binaire, ou un petit ordre de suivi en texte. */
  receive(slot: number, data: string | ArrayBuffer): void {
    const m = this.members.get(slot);
    if (!m) return;
    if (typeof data === 'string') return this.receiveText(m, data);
    const t = this.now();
    const state = this.codec.decodeState(data);
    // Le surplus est ignoré, sauf l'arrêt : il n'est dit qu'une fois.
    if (m.body && t - m.at < MIN_INTERVAL_MS && !(m.riding && state?.riding === false)) return;
    const edge = state && this.network.edges.get(state.pos.edgeId);
    if (!state || !edge || state.speedMs > MAX_SPEED_MS || state.pos.s > edge.lengthM + 1) {
      this.rejected++;
      return;
    }
    m.body = new Uint8Array(StateCodec.bodyOf(data)); // copie : le tampon reçu peut être réutilisé
    m.at = t;
    const was = m.riding;
    m.riding = state.riding;
    this.place(m, state.pos);
    if (!state.riding || was === false) {
      m.announce = true;
      this.save(m);
    }
  }

  /** Où le coureur se trouve pour l'index spatial. */
  private place(m: Live, pos: NetPosition): void {
    const edge = this.network.edges.get(pos.edgeId)!;
    const p = edge.pointAt(pos.s);
    // Chaque monde a ses coordonnées : on les écarte d'un monde à l'autre, pour que la gestion d'intérêt ne prenne pas
    // pour voisins deux coureurs de mondes différents.
    m.x = p.x + WORLD_SPACING_M * Math.max(0, this.network.worlds.indexOf(this.network.worldOfEdge(edge.id) ?? this.network));
    m.z = p.z;
  }

  private receiveText(m: Live, text: string): void {
    const msg = parseClientMessage(text);
    if (!msg) {
      this.rejected++;
      return;
    }
    this.handle(m, msg);
  }

  private handle(m: Live, msg: ClientGroupMessage): void {
    switch (msg.type) {
      case 'joinable':
        m.joinable = msg.who;
        return this.save(m);
      case 'figure':
        if ((m.figure ?? 'm') === msg.figure) return;
        m.figure = msg.figure;
        this.save(m);
        // Annoncé au prochain instantané : une rafale de changements ne fait partir qu'un message, le dernier.
        m.figureDirty = true;
        return;
      case 'jerseysChanged':
        this.tellJerseys(m.conn);
        this.jerseysAsked = true;
        return this.refreshJerseys();
      case 'look': {
        const { type: _, ...look } = msg;
        if (JSON.stringify(look) === JSON.stringify(m.look)) return;
        m.look = look;
        this.save(m);
        m.lookDirty = true;
        // Un coureur à pied ne se suit pas à vélo.
        if (look.sport === 'run') {
          for (const f of this.follows.followersOf(m.slot)) {
            this.follows.unfollow(f);
            this.tell(f, { type: 'followEnd', reason: 'unavailable' });
            this.tell(m.slot, { type: 'unfollowedBy', slot: f });
          }
        }
        return;
      }
      case 'follow':
        return this.startFollow(m, msg.slot);
      case 'unfollow': {
        const leader = this.follows.unfollow(m.slot);
        if (leader !== undefined) this.tell(leader, { type: 'unfollowedBy', slot: m.slot });
        return;
      }
      case 'who':
        return this.who(m, msg.q);
      case 'time':
        this.tell(m.slot, { type: 'time', c: msg.c, s: this.now() });
        return;
      case 'friends': {
        // Ses propres amis : il est seul à en décider, et ils ne servent qu'à lui (ordre de la liste, qui peut le rejoindre).
        const ids = msg.ids.filter((id) => id !== m.userId).slice(0, MAX_FRIENDS);
        this.friendsOf.set(m.userId, new Set(ids));
        this.friendStore?.save(m.userId, ids);
        return;
      }
      case 'groupCreate': {
        this.releaseAway(m.userId);
        const created = this.groups.create({ slot: m.slot, name: m.name }, msg.workout, msg.courseId, msg.startInS, this.now(), { ftpW: msg.ftpW, massKg: msg.massKg });
        this.afterJoin(m, created, undefined);
        if (created.ok) this.invite(m, created.group);
        return;
      }
      case 'groupStartNow': {
        const moved = this.groups.startNow(m.slot, this.now());
        if (!moved) return;
        for (const member of this.groups.members(moved.id)) this.tell(member.slot, { type: 'groupTime', id: moved.id, t0: moved.t0 });
        return;
      }
      case 'groupJoin':
        this.releaseAway(m.userId);
        return this.afterJoin(m, this.groups.join({ slot: m.slot, name: m.name, uid: m.userId }, msg.id), msg.id);
      case 'groupOpen':
        return this.defer(this.openEvent(m, msg.eventId));
      case 'eventCancelled':
        return this.defer(this.closeCancelled(m, msg.eventId));
      case 'groupResume':
        return this.afterJoin(m, this.groups.resume(m.userId, msg.id, m.slot, m.name), msg.id);
      case 'groupLeave':
        return this.leaveGroup(m.slot);
      case 'groupZone': {
        const id = this.groups.groupOf(m.slot);
        if (id === undefined || (m.zone ?? 'pack') === msg.zone) return;
        m.zone = msg.zone;
        this.save(m);
        for (const member of this.groups.members(id)) this.tell(member.slot, { type: 'groupZone', slot: m.slot, zone: msg.zone });
        return;
      }
      case 'groupDistance': {
        // Rien n'est rangé : chacun la redit chaque seconde.
        const id = this.groups.groupOf(m.slot);
        if (id === undefined || !this.groups.isFreeRide(m.slot)) return;
        for (const member of this.groups.members(id)) {
          if (member.slot !== m.slot) this.tell(member.slot, { type: 'groupDistance', slot: m.slot, distanceM: msg.distanceM, pedalling: msg.pedalling });
        }
        return;
      }
      case 'groupRoute': {
        // Le créateur du groupe choisit la route : tous les membres, lui compris, l'appliquent à son retour.
        const id = this.groups.route(m.slot, msg.leg, msg.index);
        if (id === undefined) return;
        for (const member of this.groups.members(id)) this.tell(member.slot, { type: 'groupRoute', leg: msg.leg, index: msg.index });
        return;
      }
      case 'refuse':
        // Seul le coureur suivi peut renvoyer son suiveur.
        if (this.follows.leader(msg.slot) !== m.slot) return;
        this.follows.unfollow(msg.slot);
        this.tell(msg.slot, { type: 'followEnd', reason: 'refused' });
        this.tell(m.slot, { type: 'unfollowedBy', slot: msg.slot });
        return;
    }
  }

  /** Garde ce que le coureur a réglé avec sa connexion, pour le retrouver au réveil de la salle. */
  private save(m: Live): void {
    m.conn.save?.({
      slot: m.slot,
      userId: m.userId,
      name: m.name,
      joinable: m.joinable,
      ...(m.figure && { figure: m.figure }),
      ...(m.look && { look: m.look }),
      ...(m.body && !m.riding && { parked: m.body }),
      ...(m.zone && { zone: m.zone }),
    });
  }

  private jerseySlots(): Record<number, JerseyKind> {
    const slots: Record<number, JerseyKind> = {};
    for (const m of this.members.values()) {
      const kind = this.holders?.get(m.userId);
      if (kind) slots[m.slot] = kind;
    }
    return slots;
  }

  /** La carte connue, à un seul (un arrivant, une page qui la redemande). */
  private tellJerseys(conn: Connection): void {
    if (this.holders) deliver(conn, JSON.stringify({ type: 'jerseys', slots: this.jerseySlots() }));
  }

  /** La carte, à tous, si elle a changé. */
  private sayJerseys(): void {
    if (!this.holders) return;
    const slots = this.jerseySlots();
    const said = JSON.stringify(slots);
    if (said === this.jerseysSaid) return;
    this.jerseysSaid = said;
    this.broadcast(JSON.stringify({ type: 'jerseys', slots }));
  }

  private refreshJerseys(): void {
    if (!this.readJerseys || this.jerseysReading || this.now() - this.jerseysReadAt < JERSEY_MIN_MS) return;
    this.jerseysReadAt = this.now();
    this.jerseysAsked = false;
    this.jerseysReading = true;
    this.defer(
      this.readJerseys()
        .then((holders) => {
          this.holders = holders;
          this.sayJerseys();
        })
        .catch(() => {}) // base indisponible : les maillots connus restent
        .finally(() => void (this.jerseysReading = false)),
    );
  }

  /** Le coureur `f` veut rejoindre et suivre `targetSlot` : accepté s'il roule et si son réglage le permet. */
  private startFollow(f: Live, targetSlot: number): void {
    const target = this.members.get(targetSlot);
    const state = target?.body ? this.codec.decodeBody(target.body) : undefined;
    const fresh = target !== undefined && this.now() - target.at < STATE_TTL_MS;
    if (!target || target === f || !state || !state.riding || target.look?.sport === 'run' || !fresh) return this.refuseFollow(f, 'unavailable');
    if (target.joinable === 'none' || (target.joinable === 'friends' && !this.areFriends(f.userId, target.userId))) {
      return this.refuseFollow(f, 'denied');
    }
    const before = this.follows.follow(f.slot, target.slot);
    if (before !== undefined && before !== target.slot) this.tell(before, { type: 'unfollowedBy', slot: f.slot });
    this.tell(f.slot, { type: 'followStart', slot: target.slot, name: target.name, pos: state.pos });
    if (before !== target.slot) this.tell(target.slot, { type: 'followedBy', slot: f.slot, name: f.name });
  }

  /** Qui est en ligne et quels groupes existent : les coureurs en sortie d'abord, filtrés par le nom, sans soi ni ceux qui se cachent. */
  private who(m: Live, query: string): void {
    const t = this.now();
    if (m.lastWhoAt !== undefined && t - m.lastWhoAt < MIN_WHO_INTERVAL_MS) return;
    m.lastWhoAt = t;
    this.sweep();
    const q = fold(query.trim());
    const mine = this.friendsOf.get(m.userId);
    const found: OnlineRider[] = [];
    for (const o of this.members.values()) {
      if (o === m || o.joinable === 'none' || (q && !fold(o.name).includes(q))) continue;
      const state = o.body && t - o.at < STATE_TTL_MS ? this.codec.decodeBody(o.body) : undefined;
      const open = o.joinable === 'all' || (o.joinable === 'friends' && this.areFriends(m.userId, o.userId));
      const riding = !!state?.riding && o.look?.sport !== 'run'; // « en sortie » : de quoi le rejoindre à vélo
      found.push({ slot: o.slot, name: o.name, riding, uid: o.userId, friend: mine?.has(o.userId) ?? false, open, ...(o.look && { activity: o.look.activity }) });
    }
    // Mes amis d'abord, puis ceux qui roulent, puis par nom.
    found.sort((a, b) => Number(b.friend) - Number(a.friend) || Number(b.riding) - Number(a.riding) || a.name.localeCompare(b.name, 'fr'));
    this.expireGroups();
    this.tell(m.slot, { type: 'who', riders: found.slice(0, WHO_MAX), groups: this.groups.summaries(m.userId), total: found.length });
  }

  /** La salle d'attente d'un rendez-vous : la séance, l'heure et l'allure viennent de la base, jamais du coureur. */
  private async openEvent(m: Live, eventId: string): Promise<void> {
    if (m.opening) return;
    m.opening = true;
    const read = await this.readEvent(eventId, m.userId);
    m.opening = false;
    if (this.members.get(m.slot) !== m) return; // parti pendant la lecture
    if (!read.ok) return this.tell(m.slot, { type: 'groupClosed', id: 'none', reason: read.reason });
    this.releaseAway(m.userId);
    const who = { slot: m.slot, name: m.name, uid: m.userId };
    this.afterJoin(m, this.groups.openEvent(who, read.event, read.event.creatorId === m.userId, this.now()), undefined);
  }

  /** Annulé alors que sa salle est ouverte : la base le confirme, ceux qui attendent l'apprennent. */
  private async closeCancelled(m: Live, eventId: string): Promise<void> {
    const read = await this.readEvent(eventId, m.userId);
    if (read.ok || read.reason !== 'cancelled') return;
    const closed = this.groups.closeEvent(eventId);
    for (const slot of closed?.members ?? []) this.tell(slot, { type: 'groupClosed', id: closed!.id, reason: 'cancelled' });
  }

  private readEvent(eventId: string, userId: string): Promise<RoomEventResult> {
    const unknown: RoomEventResult = { ok: false, reason: 'unknown' };
    return this.events ? this.events(eventId, userId).catch(() => unknown) : Promise.resolve(unknown);
  }

  /** Ce qui suit une création ou une arrivée dans un groupe : l'état au nouveau venu, la liste des membres à tous les autres. */
  private afterJoin(m: Live, joined: ReturnType<Groups['join']>, requestedId: string | undefined): void {
    if (!joined.ok) {
      this.tell(m.slot, { type: 'groupClosed', id: requestedId ?? 'none', reason: joined.reason });
      return;
    }
    const { group, left } = joined;
    this.forgetZone(m.slot);
    if (left !== undefined) this.announceMembers(left);
    this.tell(m.slot, { type: 'groupState', group: { ...group, members: this.withUids(group.members) } });
    this.announceMembers(group.id, m.slot);
  }

  /** Les coureurs connectés qui ont ajouté le créateur en ami, et ne sont dans aucun groupe, apprennent qu'une séance s'ouvre. */
  private invite(creator: Live, group: { id: string; workout: { name: string; freeRide?: true }; t0: number }): void {
    for (const o of this.members.values()) {
      if (o.userId === creator.userId || !this.areFriends(creator.userId, o.userId) || this.groups.groupOf(o.slot) !== undefined) continue;
      this.tell(o.slot, { type: 'groupInvite', id: group.id, name: creator.name, workoutName: group.workout.name, t0: group.t0, ...(group.workout.freeRide && { freeRide: true as const }) });
    }
  }

  private announceMembers(id: string, except?: number): void {
    const members = this.withUids(this.groups.members(id));
    const leader = this.groups.leader(id);
    if (leader === undefined) return;
    for (const g of members) if (g.slot !== except) this.tell(g.slot, { type: 'groupMembers', id, leader, members });
  }

  /** Les membres d'un groupe avec l'identifiant de leur compte, ceux qui sont encore dans la salle. */
  private withUids(members: GroupMember[]): GroupMember[] {
    return members.map((g) => {
      const { userId: uid, zone } = this.members.get(g.slot) ?? {};
      return uid ? { ...g, uid, ...(zone && { zone }) } : g;
    });
  }

  /** En quittant ou en rejoignant un groupe, on y repart dedans. */
  private forgetZone(slot: number): void {
    const m = this.members.get(slot);
    if (!m?.zone) return;
    delete m.zone;
    this.save(m);
  }

  /** Ce compte prend un autre groupe : la place qu'il gardait dans l'ancien est rendue tout de suite. */
  private releaseAway(userId: string): void {
    for (const left of this.groups.release(userId)) if (left.members) this.announceMembers(left.id);
  }

  private leaveGroup(slot: number): void {
    this.forgetZone(slot);
    const left = this.groups.leave(slot);
    if (left?.members) this.announceMembers(left.id);
  }

  /** Les groupes dont la séance est finie depuis longtemps se ferment ; leurs membres l'apprennent. */
  private expireGroups(): void {
    for (const left of this.groups.expireAway(this.now())) if (left.members) this.announceMembers(left.id);
    for (const g of this.groups.expire(this.now())) for (const slot of g.members) this.tell(slot, { type: 'groupClosed', id: g.id, reason: 'over' });
  }

  private refuseFollow(f: Live, reason: FollowEndReason): void {
    const before = this.follows.unfollow(f.slot);
    if (before !== undefined) this.tell(before, { type: 'unfollowedBy', slot: f.slot });
    this.tell(f.slot, { type: 'followEnd', reason });
  }

  private tell(slot: number, msg: ServerGroupMessage): void {
    const m = this.members.get(slot);
    if (m) deliver(m.conn, JSON.stringify(msg));
  }

  /**
   * Envoie les instantanés. Petite salle : le même à tous, leur propre état compris. Grande salle : à chacun ses voisins
   * les plus proches, lui exclu (voir `INTEREST_K`).
   */
  tick(): void {
    if (this.jerseysAsked || this.now() - this.jerseysReadAt >= JERSEY_REFRESH_MS) this.refreshJerseys();
    for (const m of this.members.values()) {
      if (!m.figureDirty) continue;
      m.figureDirty = false;
      this.broadcast(JSON.stringify({ type: 'figure', slot: m.slot, figure: m.figure ?? 'm' }), m.slot);
    }
    for (const m of this.members.values()) {
      if (!m.lookDirty) continue;
      m.lookDirty = false;
      this.broadcast(JSON.stringify({ type: 'look', slot: m.slot, ...m.look }), m.slot);
    }
    this.expireGroups();
    const t = this.now();
    if (t - this.sweptAt >= SWEEP_MS) this.sweep();
    const fresh = [...this.members.values()].filter((m) => m.body && (!m.riding || t - m.at < STATE_TTL_MS));
    const riding = fresh.some((m) => m.riding);
    const crowded = fresh.length > this.interestK + 1;
    const said = fresh.filter((m) => m.announce);
    for (const m of said) m.announce = false;
    // Une petite salle en mouvement le dit déjà à tous avec son instantané.
    if (said.length && (crowded || !riding)) this.tickAll(said);
    if (!riding) return;
    if (!crowded) return this.tickAll(fresh);
    this.tickInterest(fresh);
  }

  /** Retire les connexions muettes (page disparue sans fermer) : sans envoi régulier, rien d'autre ne les révélerait. */
  private sweep(): void {
    const t = this.now();
    this.sweptAt = t;
    for (const m of [...this.members.values()]) {
      const heard = m.conn.heardAt?.();
      if (heard === undefined || t - Math.max(heard, m.at) < SILENT_MS) continue;
      this.leave(m.slot, true);
      m.conn.close(CLOSE_SILENT, 'sans nouvelles');
    }
  }

  private tickAll(fresh: Live[]): void {
    for (let i = 0; i < fresh.length; i += SNAPSHOT_MAX) this.broadcast(this.encode(fresh.slice(i, i + SNAPSHOT_MAX)));
  }

  private encode(part: readonly Live[]): ArrayBuffer {
    const buf = new Uint8Array(2 + part.length * ENTRY_BYTES);
    const view = new DataView(buf.buffer);
    buf[0] = MSG_SNAPSHOT;
    buf[1] = part.length;
    part.forEach((m, k) => {
      view.setUint16(2 + k * ENTRY_BYTES, m.slot, true);
      buf.set(m.body!, 4 + k * ENTRY_BYTES);
    });
    return buf.buffer;
  }

  /**
   * Index en cases de `CELL_M` ; pour chaque destinataire, on élargit les anneaux de cases jusqu'à avoir `interestK`
   * voisins sûrs (tout point à moins de `r × CELL_M` tient dans les `r` anneaux autour de sa case), dans la limite de
   * `rangeM`, et on garde les `interestK` plus proches.
   */
  private tickInterest(fresh: Live[]): void {
    const grid = new Map<number, Live[]>();
    const key = (cx: number, cz: number) => (cx & 0xffff) * 0x10000 + (cz & 0xffff);
    for (const m of fresh) {
      const k = key(Math.floor(m.x / CELL_M), Math.floor(m.z / CELL_M));
      const cell = grid.get(k);
      if (cell) cell.push(m);
      else grid.set(k, [m]);
    }
    const K = this.interestK;
    const maxRing = Math.ceil(this.rangeM / CELL_M);
    const range2 = this.rangeM * this.rangeM;
    for (const r of fresh) {
      const cx = Math.floor(r.x / CELL_M);
      const cz = Math.floor(r.z / CELL_M);
      const best: Near[] = []; // trié par distance croissante, au plus K
      const consider = (list: Live[] | undefined) => {
        if (!list) return;
        for (const m of list) {
          if (m === r) continue;
          const d2 = (m.x - r.x) ** 2 + (m.z - r.z) ** 2;
          if (d2 > range2 || (best.length >= K && d2 >= best[K - 1]!.d2)) continue;
          let i = Math.min(best.length, K - 1);
          if (best.length < K) best.push({ m, d2 });
          else best[K - 1] = { m, d2 };
          while (i > 0 && best[i - 1]!.d2 > d2) {
            best[i] = best[i - 1]!;
            i--;
          }
          best[i] = { m, d2 };
        }
      };
      for (let ring = 0; ring <= maxRing; ring++) {
        if (ring === 0) consider(grid.get(key(cx, cz)));
        else {
          for (let dx = -ring; dx <= ring; dx++) {
            consider(grid.get(key(cx + dx, cz - ring)));
            consider(grid.get(key(cx + dx, cz + ring)));
          }
          for (let dz = -ring + 1; dz <= ring - 1; dz++) {
            consider(grid.get(key(cx - ring, cz + dz)));
            consider(grid.get(key(cx + ring, cz + dz)));
          }
        }
        // Tous les points à moins de `ring × CELL_M` sont déjà vus : si K voisins sont plus proches, les suivants ne comptent pas.
        if (best.length >= K && best[K - 1]!.d2 <= (ring * CELL_M) ** 2) break;
      }
      if (best.length === 0) continue;
      deliver(r.conn, this.encode(best.map((n) => n.m)));
    }
  }

  private broadcast(data: string | ArrayBuffer, except?: number): void {
    for (const m of this.members.values()) if (m.slot !== except) deliver(m.conn, data);
  }

  private freeSlot(): number {
    for (let i = 0; i < 0xfffe; i++) {
      const s = ((this.nextSlot - 1 + i) % 0xfffe) + 1;
      if (!this.members.has(s) && !this.groups.isReserved(s)) {
        this.nextSlot = s + 1;
        return s;
      }
    }
    throw new Error('salle pleine');
  }
}
