import { CadenceSensor } from '../infra/sensors/cadence-sensor';
import type { DeviceRegistry, KnownDevice } from '../infra/sensors/device-registry';
import { TRAINER_FRESH_MS, type SensorHub } from '../infra/sensors/hub';
import type { LogLevel } from '../shared/util/log';
import type { ConnectionState } from '../infra/sensors/types';
import { TypedEmitter } from '../shared/util/typed-emitter';
import type { RunDevice } from './device-manager';

/** Un capteur de cadence, Bluetooth (`CadenceSensor`) ou simulé. */
export interface CadenceDevice extends RunDevice {
  /** Il ne mesure que la roue : pas de cadence à attendre. */
  readonly speedOnly?: boolean;
}

export interface CadenceLinkDeps {
  hub: Pick<SensorHub, 'attachCadence'>;
  registry: Pick<DeviceRegistry, 'get' | 'remember' | 'forget'>;
  log: (message: string, level?: LogLevel) => void;
  createSensor?: () => CadenceDevice;
}

const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Le capteur de cadence du coureur, facultatif : celui qui est branché (ou attendu), son état, sa dernière mesure, et le
 * souvenir qu'on en garde. Chargé à part, avec son pilote : le lancement ne le paie pas.
 */
export class CadenceLink extends TypedEmitter<{
  changed: [];
  /** Une mesure du capteur, telle qu'il la dit (pas celle du trainer). */
  cadence: [rpm: number | undefined];
}> {
  state: ConnectionState = 'disconnected';
  private device?: CadenceDevice;
  private lastRpm?: number;
  private silence?: ReturnType<typeof setTimeout>;
  /** Dit au hub qu'une mesure est arrivée. */
  private readonly announce: (t: number) => void;

  constructor(private readonly deps: CadenceLinkDeps) {
    super();
    this.announce = deps.hub.attachCadence(() => this.rpm);
  }

  get name(): string | undefined {
    return this.device?.name;
  }

  get waiting(): boolean {
    return !!this.device?.waitingForDevice;
  }

  get speedOnly(): boolean {
    return this.state === 'connected' && !!this.device?.speedOnly;
  }

  /** Sa dernière mesure, tant qu'il est connecté. */
  get rpm(): number | undefined {
    return this.state === 'connected' ? this.lastRpm : undefined;
  }

  get known(): KnownDevice | undefined {
    return this.deps.registry.get('cadence');
  }

  /** Cherche un capteur ; `nameHint` limite le sélecteur à l'appareil connu. */
  async connect(nameHint?: string): Promise<void> {
    try {
      await this.use(this.newSensor()).connect(nameHint);
    } catch (e) {
      this.failed(e);
    }
  }

  /** Branche un capteur déjà construit (le simulé du développement). */
  attach(device: CadenceDevice): void {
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
    // Un capteur endormi est attendu sans limite : sans le lâcher, il reviendrait se faire retenir.
    this.disconnect();
    this.deps.registry.forget('cadence');
    this.deps.log(`appareil oublié : ${known.name}`);
    this.emit('changed');
  }

  private newSensor(): CadenceDevice {
    return this.deps.createSensor?.() ?? new CadenceSensor();
  }

  private failed(e: unknown): void {
    this.deps.log(`échec capteur de cadence : ${reason(e)}`);
  }

  /** Le nouveau capteur : l'ancien est lâché, ses mesures vont au hub, son état à l'écran. */
  private use(device: CadenceDevice): CadenceDevice {
    const { registry, log } = this.deps;
    const previous = this.device;
    if (previous && previous !== device) void previous.disconnect(); // l'ancien ne doit pas se reconnecter dans notre dos
    this.device = device;
    this.lastRpm = undefined;
    clearTimeout(this.silence);
    device.on('log', log);
    device.on('measurement', (m) => {
      if (this.device !== device || m.cadenceRpm === undefined) return;
      this.lastRpm = m.cadenceRpm;
      this.emit('cadence', m.cadenceRpm);
      this.announce(m.t);
      // Liaison ouverte mais plus de trames : comme le hub, on cesse de croire la dernière.
      clearTimeout(this.silence);
      this.silence = setTimeout(() => {
        this.lastRpm = undefined;
        this.emit('cadence', undefined);
      }, TRAINER_FRESH_MS);
    });
    device.on('state', (state, detail) => {
      if (this.device !== device) return; // ancien capteur, remplacé
      this.state = state;
      if (state !== 'connected') {
        clearTimeout(this.silence);
        this.lastRpm = undefined;
      }
      log(`capteur de cadence : ${state}${detail ? ` (${detail})` : ''}`);
      if (state === 'connected' && device.deviceId) registry.remember('cadence', { id: device.deviceId, name: device.name });
      this.emit('changed');
    });
    return device;
  }
}
