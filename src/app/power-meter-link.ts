import { LegBalance, sampleFrom, type MeterSide } from '../domain/balance/balance';
import type { DeviceRegistry, KnownDevice } from '../infra/sensors/device-registry';
import { PowerMeter, type MeterLocation } from '../infra/sensors/power-meter';
import { TRAINER_FRESH_MS, type SensorHub } from '../infra/sensors/hub';
import type { ConnectionState, Measurement } from '../infra/sensors/types';
import type { KeyValueStore } from '../shared/util/key-value-store';
import type { LogLevel } from '../shared/util/log';
import { TypedEmitter } from '../shared/util/typed-emitter';
import type { RunDevice } from './device-manager';

/** Un capteur de puissance, Bluetooth (`PowerMeter`) ou simulé. */
export interface PowerMeterDevice extends RunDevice {
  readonly location?: MeterLocation;
  /** Il accepte la mise à zéro par Bluetooth. */
  readonly canZero?: boolean;
  /** Met le capteur à zéro, pédales au repos ; rend le décalage qu'il a mesuré, s'il le dit. */
  zero(): Promise<number | undefined>;
}

export interface PowerMeterLinkDeps {
  /** Les mesures du trainer. */
  hub: Pick<SensorHub, 'on'>;
  registry: Pick<DeviceRegistry, 'get' | 'remember' | 'forget'>;
  prefs: KeyValueStore;
  log: (message: string, level?: LogLevel) => void;
  now?: () => number;
  createSensor?: () => PowerMeterDevice;
}

export type SideSetting = 'auto' | MeterSide;

export interface Zeroing {
  step: 'none' | 'invite' | 'running' | 'done' | 'failed';
  offset?: number;
  message?: string;
}

export interface BalanceReading {
  /** Part de la jambe gauche, en % ; absente tant que rien de sûr n'est à dire. */
  leftPct?: number;
}

/** Fenêtre et mesures nécessaires : la comparaison au trainer demande plus de recul que la valeur d'un capteur double. */
const COMPARED = { windowMs: 30_000, min: 10 };
const MEASURED = { windowMs: 10_000, min: 3 };
const KEY = 'mamoulinette.powerMeterSide';
const SIDES: readonly SideSetting[] = ['auto', 'left', 'right', 'both'];

const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Le capteur de puissance branché en plus du home trainer : celui qui est là (ou attendu), son côté, sa mise à zéro, et
 * l'équilibre gauche/droite qui s'en déduit (domain/balance). Chargé à part, comme le capteur de cadence.
 */
export class PowerMeterLink extends TypedEmitter<{
  changed: [];
  /** Une mesure du capteur, en W. */
  reading: [watts: number | undefined];
}> {
  state: ConnectionState = 'disconnected';
  watts?: number;
  sideSetting: SideSetting;
  private device?: PowerMeterDevice;
  private silence?: ReturnType<typeof setTimeout>;
  private trainer?: { w: number; t: number };
  private hasMeterBalance = false;
  private readonly compared = new LegBalance(COMPARED.windowMs, COMPARED.min);
  private readonly measured = new LegBalance(MEASURED.windowMs, MEASURED.min);
  private zeroState: Zeroing = { step: 'none' };
  private readonly now: () => number;

  constructor(private readonly deps: PowerMeterLinkDeps) {
    super();
    this.now = deps.now ?? (() => performance.now());
    const saved = deps.prefs.getItem(KEY) as SideSetting | null;
    this.sideSetting = saved && SIDES.includes(saved) ? saved : 'auto';
    deps.hub.on('measurement', (m) => {
      if (m.powerW !== undefined) this.trainer = { w: m.powerW, t: m.t };
    });
  }

  get name(): string | undefined {
    return this.device?.name;
  }

  get waiting(): boolean {
    return !!this.device?.waitingForDevice;
  }

  get known(): KnownDevice | undefined {
    return this.deps.registry.get('power');
  }

  get pedaling(): boolean {
    return (this.watts ?? 0) > 0;
  }

  get canZero(): boolean {
    return this.state === 'connected' && !!this.device?.canZero;
  }

  /** Ce que le capteur mesure : le choix du coureur, sinon ce que le capteur en dit. */
  get side(): MeterSide | undefined {
    if (this.sideSetting !== 'auto') return this.sideSetting;
    if (this.hasMeterBalance) return 'both';
    const at = this.device?.location;
    return at === 'left' || at === 'right' ? at : undefined;
  }

  setSide(side: SideSetting): void {
    this.sideSetting = side;
    this.deps.prefs.setItem(KEY, side);
    this.clearSamples();
    this.emit('changed');
  }

  reading(): BalanceReading | undefined {
    if (this.state !== 'connected') return undefined;
    const side = this.side;
    return { leftPct: side && (side === 'both' ? this.measured : this.compared).leftPct(this.now()) };
  }

  zeroing(): Zeroing {
    return this.zeroState;
  }

  /** Le zéro, demandé par le coureur : manivelle en bas, rien sur les pédales. */
  async zero(): Promise<void> {
    const device = this.device;
    if (!device || !this.canZero || this.zeroState.step === 'running') return;
    this.setZero({ step: 'running' });
    try {
      const offset = await device.zero();
      if (this.device !== device) return;
      this.clearSamples();
      this.deps.log(`capteur de puissance mis à zéro${offset === undefined ? '' : ` (décalage ${offset})`}`);
      this.setZero({ step: 'done', ...(offset === undefined ? {} : { offset }) });
    } catch (e) {
      if (this.device !== device) return;
      this.deps.log(`zéro du capteur de puissance refusé : ${reason(e)}`);
      this.setZero({ step: 'failed', message: reason(e) });
    }
  }

  /** « Plus tard », et la fermeture du compte rendu. */
  dismissZero(): void {
    this.setZero({ step: 'none' });
  }

  async connect(nameHint?: string): Promise<void> {
    try {
      await this.use(this.newSensor()).connect(nameHint);
    } catch (e) {
      this.failed(e);
    }
  }

  /** Branche un capteur déjà construit (le simulé du développement). */
  attach(device: PowerMeterDevice): void {
    this.use(device).connect().catch((e) => this.failed(e));
  }

  /** Le capteur connu, retrouvé au lancement : on l'attend tant qu'il dort. */
  recall(found: BluetoothDevice): void {
    void this.use(this.newSensor()).connectDevice?.(found, true);
  }

  disconnect(): void {
    void this.device?.disconnect();
  }

  forget(): void {
    const known = this.known;
    if (!known) return;
    this.disconnect();
    this.deps.registry.forget('power');
    this.sideSetting = 'auto';
    this.deps.prefs.removeItem(KEY);
    this.deps.log(`appareil oublié : ${known.name}`);
    this.emit('changed');
  }

  private measure(m: Measurement): void {
    if (m.powerW === undefined) return;
    this.watts = m.powerW;
    if (m.leftPct !== undefined && !this.hasMeterBalance) {
      this.hasMeterBalance = true;
      this.emit('changed');
    }
    // Le coureur pédale : ce n'est plus le moment du zéro, ni de son compte rendu.
    if (m.powerW > 0 && this.zeroState.step !== 'none' && this.zeroState.step !== 'running') this.setZero({ step: 'none' });
    const side = this.side;
    if (side) {
      const trainerW = this.trainer && m.t - this.trainer.t <= TRAINER_FRESH_MS ? this.trainer.w : undefined;
      const sample = sampleFrom({ side, meterW: m.powerW, trainerW, meterLeftPct: m.leftPct });
      if (sample) (side === 'both' ? this.measured : this.compared).add(m.t, sample);
    }
    this.emit('reading', m.powerW);
  }

  private setZero(state: Zeroing): void {
    this.zeroState = state;
    this.emit('changed');
  }

  private clearSamples(): void {
    this.compared.clear();
    this.measured.clear();
  }

  private newSensor(): PowerMeterDevice {
    return this.deps.createSensor?.() ?? new PowerMeter();
  }

  private failed(e: unknown): void {
    this.deps.log(`échec capteur de puissance : ${reason(e)}`);
  }

  /** Le nouveau capteur : l'ancien est lâché, ses mesures et son état viennent jusqu'ici. */
  private use(device: PowerMeterDevice): PowerMeterDevice {
    const { registry, log } = this.deps;
    const previous = this.device;
    if (previous && previous !== device) void previous.disconnect();
    this.device = device;
    this.watts = undefined;
    this.hasMeterBalance = false;
    this.zeroState = { step: 'none' };
    this.clearSamples();
    clearTimeout(this.silence);
    device.on('log', log);
    device.on('measurement', (m) => {
      if (this.device !== device) return;
      this.measure(m);
      clearTimeout(this.silence);
      this.silence = setTimeout(() => {
        this.watts = undefined;
        this.emit('reading', undefined);
      }, TRAINER_FRESH_MS);
    });
    device.on('state', (state, detail) => {
      if (this.device !== device) return;
      const before = this.state;
      this.state = state;
      if (state !== 'connected') {
        clearTimeout(this.silence);
        this.watts = undefined;
        this.zeroState = { step: 'none' };
        this.clearSamples();
      } else if (before !== 'connected' && device.canZero) {
        this.zeroState = { step: 'invite' };
      }
      log(`capteur de puissance : ${state}${detail ? ` (${detail})` : ''}`);
      if (state === 'connected' && device.deviceId) registry.remember('power', { id: device.deviceId, name: device.name });
      this.emit('changed');
    });
    return device;
  }
}
