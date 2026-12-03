import type { ConnectionState } from '../infra/sensors/types';
import { errMsg } from '../shared/util/errors';
import { TypedEmitter } from '../shared/util/typed-emitter';

/** Une manette de vitesses, telle que le gestionnaire la voit (le Zwift Click aujourd'hui). */
export interface ShiftController {
  readonly name: string;
  readonly deviceId: string | undefined;
  onShift?: (by: 1 | -1) => void;
  onBattery?: (percent: number) => void;
  on(ev: 'state', fn: (state: ConnectionState, detail?: string) => void): unknown;
  on(ev: 'log', fn: (message: string) => void): unknown;
  /** Appareil attendu mais endormi : la reconnexion guette son réveil. */
  readonly waitingForDevice?: boolean;
  connect(): Promise<void>;
  connectDevice(device: BluetoothDevice, keepTrying?: boolean): Promise<void>;
  disconnect(): Promise<void>;
}

export interface ShiftControllersState {
  /** Manettes appairées qui répondent. */
  connected: number;
  /** Une connexion (ou reconnexion) est en cours. */
  connecting: boolean;
  /** Une manette connue est attendue : elle revient seule dès qu'on la réveille. */
  waiting: boolean;
  /** Une manette sur laquelle le coureur compte (retrouvée au lancement, ou perdue) manque, et aucune ne répond. */
  missing: boolean;
  /** Au moins une manette est retenue d'une visite à l'autre. */
  known: boolean;
  /** La pile la plus basse annoncée, en %. */
  battery: number | undefined;
  /** Une manette de plus peut être ajoutée. */
  canAdd: boolean;
  /** Pourquoi le dernier essai a échoué. */
  error: string | undefined;
}

/** La v2 vient en deux manettes, appairées chacune de leur côté. */
export const MAX_CONTROLLERS = 2;

export interface ShiftControllersDeps {
  /** Attend que le pilote de la manette soit là (il est chargé à part), avant le premier `create`. */
  ready?: () => Promise<unknown>;
  create: () => ShiftController;
  shift: (by: 1 | -1) => void;
  /** Une manette vient de se connecter. */
  connected: () => void;
  /** Liaison perdue, la manette tente de revenir. */
  lost?: () => void;
  /** Sélecteur fermé sans choisir. */
  notChosen?: () => void;
  log: (message: string) => void;
  /** Les manettes retenues d'une visite à l'autre (infra/sensors/shifter-registry.ts). */
  memory?: {
    list(): Array<{ id: string; name: string }>;
    remember(shifter: { id: string; name: string }): void;
    forget(): void;
  };
  /** Les appareils déjà autorisés de ces identifiants, sans sélecteur. */
  recall?: (ids: string[]) => Promise<BluetoothDevice[]>;
}

interface Entry {
  device: ShiftController;
  state: ConnectionState;
  battery?: number;
  /** Le coureur compte sur elle : retrouvée au lancement, ou déjà connectée. */
  expected: boolean;
}

/**
 * Les manettes de vitesses appairées : en ajouter, les retirer, les retrouver au lancement, transmettre leurs appuis et
 * dire où elles en sont. Elle ne connaît ni les braquets (VirtualGearbox) ni l'écran (CogView).
 */
export class ShiftControllers extends TypedEmitter<{ changed: [state: ShiftControllersState] }> {
  private entries: Entry[] = [];
  private error: string | undefined;

  constructor(private readonly deps: ShiftControllersDeps) {
    super();
  }

  state(): ShiftControllersState {
    const live = this.entries.filter((e) => e.state === 'connected');
    const away = this.entries.filter((e) => e.state !== 'connected');
    const levels = live.flatMap((e) => (e.battery === undefined ? [] : [e.battery]));
    return {
      connected: live.length,
      connecting: away.some((e) => e.state === 'connecting' && !e.device.waitingForDevice),
      waiting: away.some((e) => e.device.waitingForDevice),
      missing: !live.length && away.some((e) => e.expected),
      known: !!this.deps.memory?.list().length,
      battery: levels.length ? Math.min(...levels) : undefined,
      // Une manette qu'on attend ne prend pas la place : l'ajouter à la main la remplace.
      canAdd: this.entries.filter((e) => e.state === 'connected' || !e.expected).length < MAX_CONTROLLERS,
      error: this.error,
    };
  }

  /** Ouvre le sélecteur Bluetooth pour une manette de plus. */
  async add(): Promise<void> {
    // Déjà chargé, l'attente ne dure qu'une micro-tâche : le sélecteur Bluetooth garde le geste du coureur.
    if (this.deps.ready) await this.deps.ready();
    if (!this.state().canAdd) return;
    // Les manettes attendues sont lâchées avant le sélecteur : choisir l'une d'elles ne doit pas la doubler.
    const released = this.entries.filter((e) => e.expected && e.state !== 'connected');
    this.entries = this.entries.filter((e) => !released.includes(e));
    for (const e of released) void e.device.disconnect();
    const entry = this.enroll(false);
    this.error = undefined;
    this.changed();
    try {
      await entry.device.connect();
    } catch (e) {
      this.error = errMsg(e);
      this.deps.log(`échec de la manette : ${this.error}`);
      this.drop(entry);
      this.changed();
      await entry.device.disconnect();
    }
    // Rien de choisi, ou échec : on se remet à guetter celles qu'on avait lâchées.
    if (released.length && !this.entries.includes(entry)) await this.reconnectKnown();
  }

  /** Retrouve sans sélecteur les manettes retenues, et attend celles qui dorment. */
  async reconnectKnown(): Promise<void> {
    const { memory, recall, log } = this.deps;
    const ids = memory?.list().map((s) => s.id) ?? [];
    if (!recall || !ids.length) return;
    let found: BluetoothDevice[];
    try {
      found = await recall(ids);
      if (found.length && this.deps.ready) await this.deps.ready();
    } catch (e) {
      log(`manette non retrouvée : ${errMsg(e)}`);
      return;
    }
    for (const d of found) {
      if (this.entries.length >= MAX_CONTROLLERS) break;
      if (this.entries.some((e) => e.device.deviceId === d.id)) continue;
      const entry = this.enroll(true);
      void entry.device.connectDevice(d, true).catch((e) => {
        log(`échec de la manette : ${errMsg(e)}`);
        this.drop(entry);
        this.changed();
      });
    }
    this.changed();
  }

  /** Déconnecte les manettes ; elles restent retenues pour la prochaine visite. */
  async disconnectAll(): Promise<void> {
    const entries = this.entries;
    this.entries = [];
    this.error = undefined;
    this.changed();
    await Promise.all(entries.map((e) => e.device.disconnect()));
  }

  /** Déconnecte et oublie les manettes. */
  async forget(): Promise<void> {
    this.deps.memory?.forget();
    await this.disconnectAll();
  }

  /** Une manette neuve, à sa place dans la liste, ses signaux branchés. */
  private enroll(expected: boolean): Entry {
    const device = this.deps.create();
    const entry: Entry = { device, state: 'disconnected', expected };
    this.entries.push(entry);

    device.on('log', this.deps.log);
    device.on('state', (state, detail) => {
      if (!this.entries.includes(entry)) return;
      const before = entry.state;
      entry.state = state;
      if (before === 'connected' && state === 'connecting') this.deps.lost?.();
      if (before === 'connecting' && state === 'disconnected' && detail === 'aucun appareil choisi') this.deps.notChosen?.();
      this.deps.log(`${device.name} : ${state}${detail ? ` (${detail})` : ''}`);
      // Sélecteur fermé ou déconnexion voulue : la place est libre.
      if (state === 'disconnected') this.drop(entry);
      else if (state === 'connected') {
        // La même manette choisie une seconde fois ne compte pas double. La déconnecter couperait aussi la première.
        if (this.entries.some((e) => e !== entry && e.state === 'connected' && e.device.deviceId === device.deviceId)) this.drop(entry);
        else {
          entry.expected = true;
          if (device.deviceId) this.deps.memory?.remember({ id: device.deviceId, name: device.name });
          this.deps.connected();
        }
      }
      this.changed();
    });
    // Une manette écartée reste abonnée à ses trames : ses appuis sont ignorés.
    device.onShift = (by) => {
      if (this.entries.includes(entry)) this.deps.shift(by);
    };
    device.onBattery = (percent) => {
      entry.battery = percent;
      this.changed();
    };
    return entry;
  }

  private drop(entry: Entry) {
    this.entries = this.entries.filter((e) => e !== entry);
  }

  private changed() {
    this.emit('changed', this.state());
  }
}
