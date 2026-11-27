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
  connect(): Promise<void>;
  disconnect(): Promise<void>;
}

export interface ShiftControllersState {
  /** Manettes appairées qui répondent. */
  connected: number;
  /** Une connexion (ou reconnexion) est en cours. */
  connecting: boolean;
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
  create: () => ShiftController;
  shift: (by: 1 | -1) => void;
  /** Une manette vient de se connecter. */
  connected: () => void;
  /** Liaison perdue, la manette tente de revenir. */
  lost?: () => void;
  /** Sélecteur fermé sans choisir. */
  notChosen?: () => void;
  log: (message: string) => void;
}

interface Entry {
  device: ShiftController;
  state: ConnectionState;
  battery?: number;
}

/**
 * Les manettes de vitesses appairées : en ajouter, les retirer, transmettre leurs appuis et dire où elles en sont.
 * Elle ne connaît ni les braquets (VirtualGearbox) ni l'écran (ClickView).
 */
export class ShiftControllers extends TypedEmitter<{ changed: [state: ShiftControllersState] }> {
  private entries: Entry[] = [];
  private error: string | undefined;

  constructor(private readonly deps: ShiftControllersDeps) {
    super();
  }

  state(): ShiftControllersState {
    const live = this.entries.filter((e) => e.state === 'connected');
    const levels = live.flatMap((e) => (e.battery === undefined ? [] : [e.battery]));
    return {
      connected: live.length,
      connecting: this.entries.some((e) => e.state === 'connecting'),
      battery: levels.length ? Math.min(...levels) : undefined,
      canAdd: this.entries.length < MAX_CONTROLLERS,
      error: this.error,
    };
  }

  /** Ouvre le sélecteur Bluetooth pour une manette de plus. */
  async add(): Promise<void> {
    if (this.entries.length >= MAX_CONTROLLERS) return;
    const device = this.deps.create();
    const entry: Entry = { device, state: 'disconnected' };
    this.entries.push(entry);
    this.error = undefined;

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
        else this.deps.connected();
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

    this.changed();
    try {
      await device.connect();
    } catch (e) {
      this.error = errMsg(e);
      this.deps.log(`échec de la manette : ${this.error}`);
      this.drop(entry);
      this.changed();
      await device.disconnect();
    }
  }

  async disconnectAll(): Promise<void> {
    const entries = this.entries;
    this.entries = [];
    this.error = undefined;
    this.changed();
    await Promise.all(entries.map((e) => e.device.disconnect()));
  }

  private drop(entry: Entry) {
    this.entries = this.entries.filter((e) => e !== entry);
  }

  private changed() {
    this.emit('changed', this.state());
  }
}
