import { webBluetoothAvailable } from '../infra/sensors/ble/gatt-device';
import { CadenceSensor } from '../infra/sensors/cadence-sensor';
import { HeartRateMonitor } from '../infra/sensors/heart-rate-monitor';
import type { MeasurementSource, SensorHub } from '../infra/sensors/hub';
import type { RunSensors } from '../infra/sensors/run-sensors';
import type { TreadmillCapabilities } from '../infra/sensors/treadmill';
import { canRecallDevices, recallDevices, type DeviceRegistry, type DeviceRole, type KnownDevice } from '../infra/sensors/device-registry';
import type { ConnectionState, TrainerAdapter } from '../infra/sensors/types';
import { TypedEmitter } from '../shared/util/typed-emitter';
import type { TrainerController } from './trainer-controller';

/** Un appareil Bluetooth à retrouver : ce que le trainer Bluetooth et la ceinture cardio ont en commun. */
export interface BleDevice {
  readonly name: string;
  readonly deviceId: string | undefined;
  readonly waitingForDevice: boolean;
  connect(nameHint?: string): Promise<void>;
  connectDevice(device: BluetoothDevice, keepTrying?: boolean): Promise<void>;
  disconnect(): Promise<void>;
}

/** Le Bluetooth du navigateur, tel que le gestionnaire le consulte (remplaçable en test). */
export interface BluetoothAccess {
  available(): boolean;
  canRecall(): boolean;
  recall(known: KnownDevice[]): Promise<Map<DeviceRole, BluetoothDevice>>;
}

const realBluetooth: BluetoothAccess = { available: webBluetoothAvailable, canRecall: canRecallDevices, recall: recallDevices };

/** Où en est la reconnexion automatique du lancement : de quoi dire au coureur ce qui se passe. */
export type RecallStatus =
  | { kind: 'first-use' }
  | { kind: 'unavailable' }
  | { kind: 'searching' }
  | { kind: 'failed' }
  | { kind: 'permissions-lost' }
  | { kind: 'reconnecting'; names: string[] };

/** Les appareils de la course à pied : le tapis et le capteur de foulée. */
export type RunRole = 'treadmill' | 'footpod';
export const RUN_ROLES: readonly RunRole[] = ['treadmill', 'footpod'];

/** Un appareil de course, Bluetooth (`Treadmill`, `Footpod`) ou simulé (sans `deviceId` : il n'est pas retenu). */
export interface RunDevice extends MeasurementSource {
  readonly name: string;
  readonly deviceId?: string;
  readonly waitingForDevice?: boolean;
  /** Tapis : son protocole et l'inclinaison. */
  readonly capabilities?: TreadmillCapabilities;
  /** Capteur de foulée : il mesure une puissance (Stryd). */
  readonly hasPower?: boolean;
  connect(nameHint?: string): Promise<void>;
  connectDevice?(device: BluetoothDevice, keepTrying?: boolean): Promise<void>;
  disconnect(): Promise<void>;
}

/** Un capteur de cadence, Bluetooth (`CadenceSensor`) ou simulé. */
export interface CadenceDevice extends RunDevice {
  /** Il ne mesure que la roue : pas de cadence à attendre. */
  readonly speedOnly?: boolean;
}

/** La part du `TrainerController` dont le gestionnaire a besoin. */
export type DeviceTrainer = Pick<TrainerController, 'on' | 'attach' | 'connect' | 'device' | 'name'>;

export interface DeviceManagerDeps {
  hub: SensorHub;
  trainer: DeviceTrainer;
  registry: DeviceRegistry;
  log: (message: string) => void;
  /** Un trainer Bluetooth neuf (le protocole de pilotage imposé par le coureur est appliqué par l'appelant). */
  createBleTrainer: () => TrainerAdapter & BleDevice;
  createHeartRateMonitor?: () => HeartRateMonitor & BleDevice;
  createCadenceSensor?: () => CadenceDevice;
  /** Les mesures du tapis et du capteur de foulée, fusionnées pour la course. */
  runSensors?: Pick<RunSensors, 'attachTreadmill' | 'attachFootpod'>;
  /**
   * Un tapis ou un capteur de foulée Bluetooth neuf. Asynchrone : leurs pilotes sont chargés à part (\`run-kit.ts\`).
   * Absent, la course à pied n'est pas proposée.
   */
  createRunDevice?: (role: RunRole) => Promise<RunDevice>;
  bluetooth?: BluetoothAccess;
}

const RUN_LABEL: Record<RunRole, string> = { treadmill: 'tapis', footpod: 'capteur de foulée' };

const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Les appareils du coureur : le trainer, la ceinture cardio, le capteur de cadence, le tapis et le capteur de foulée, ceux qu'on connaît déjà,
 * et leur reconnexion au lancement.
 *
 * Une seule responsabilité : savoir quels appareils sont connectés (par rôle), retenir ceux qui l'ont été et les
 * retrouver au lancement. Il ne dessine rien : il publie ce qui change (`changed`, `heartRateState`, `recall`,
 * `launchSettled`) et l'écran des appareils s'y abonne. Le trainer lui-même reste au `TrainerController`.
 */
export class DeviceManager extends TypedEmitter<{
  /** L'état d'un rôle ou la liste des appareils connus a changé : l'écran des appareils se redessine. */
  changed: [];
  heartRateState: [state: ConnectionState, detail: string | undefined];
  recall: [status: RecallStatus];
  /**
   * Reconnexion du lancement terminée : le trainer est connecté (ou, sans trainer connu, un appareil de course) et les
   * autres appareils ont abouti (ou échoué).
   */
  launchSettled: [];
}> {
  private readonly roleStates: Record<DeviceRole, ConnectionState> = {
    trainer: 'disconnected',
    hr: 'disconnected',
    treadmill: 'disconnected',
    footpod: 'disconnected',
    cadence: 'disconnected',
  };
  private cadenceDevice?: CadenceDevice;
  private hr?: HeartRateMonitor & BleDevice;
  private readonly run: Partial<Record<RunRole, RunDevice>> = {};
  /** Appareils que l'application tente de retrouver seule au lancement ; vide une fois cette phase terminée. */
  private readonly launchPending = new Set<DeviceRole>();
  private readonly bluetooth: BluetoothAccess;

  constructor(private readonly deps: DeviceManagerDeps) {
    super();
    this.bluetooth = deps.bluetooth ?? realBluetooth;
    // Branché tout de suite : l'état du trainer est à jour avant que l'écran ne réagisse au même événement.
    deps.trainer.on('state', (state) => {
      this.roleStates.trainer = state;
      const dev = deps.trainer.device as Partial<BleDevice> | undefined;
      if (state === 'connected' && dev?.deviceId) deps.registry.remember('trainer', { id: dev.deviceId, name: dev.name ?? '' });
      this.emit('changed');
      this.maybeSettleLaunch();
    });
    deps.hub.onHeartRateRelay(() => this.emit('changed'));
  }

  /** Le trainer transmet le cardio : aucun capteur à connecter à part. */
  get heartRateRelayed(): boolean {
    return this.deps.hub.trainerRelaysHeartRate;
  }

  /** État de connexion de chaque rôle. */
  get states(): Readonly<Record<DeviceRole, ConnectionState>> {
    return this.roleStates;
  }

  /** La ceinture cardio branchée, s'il y en a une. */
  get heartRate(): (HeartRateMonitor & BleDevice) | undefined {
    return this.hr;
  }

  /** Le trainer Bluetooth attend son appareil (éteint) : il n'occupe pas le rôle, on peut en choisir un autre. */
  get trainerWaiting(): boolean {
    return !!(this.deps.trainer.device as Partial<BleDevice> | undefined)?.waitingForDevice;
  }

  get heartRateWaiting(): boolean {
    return !!this.hr?.waitingForDevice;
  }

  /** Appareil connu pour ce rôle. */
  known(role: DeviceRole): KnownDevice | undefined {
    return this.deps.registry.get(role);
  }

  /** Oublie l'appareil connu de ce rôle : il ne sera plus reconnecté au lancement. */
  forget(role: DeviceRole): void {
    const known = this.deps.registry.get(role);
    if (!known) return;
    this.deps.registry.forget(role);
    this.deps.log(`appareil oublié : ${known.name}`);
    this.emit('changed');
  }

  /** Le tapis ou le capteur de foulée branché (ou attendu), s'il y en a un. */
  runDevice(role: RunRole): RunDevice | undefined {
    return this.run[role];
  }

  runWaiting(role: RunRole): boolean {
    return !!this.run[role]?.waitingForDevice;
  }

  /**
   * Cherche un tapis ou un capteur de foulée Bluetooth ; `nameHint` limite le sélecteur à l'appareil connu. Le sélecteur
   * Bluetooth exige un geste récent : les pilotes doivent déjà être chargés (la composition les charge dès que le garage
   * montre la course), l'attente ne dure alors qu'une micro-tâche.
   */
  async connectRun(role: RunRole, nameHint?: string): Promise<void> {
    try {
      await this.useRunDevice(role, await this.newRunDevice(role)).connect(nameHint);
    } catch (e) {
      this.deps.log(`échec ${RUN_LABEL[role]} : ${reason(e)}`);
    }
  }

  /** Branche un appareil déjà construit (le tapis simulé du développement). */
  attachRun(role: RunRole, device: RunDevice): void {
    this.useRunDevice(role, device)
      .connect()
      .catch((e) => this.deps.log(`échec ${RUN_LABEL[role]} : ${reason(e)}`));
  }

  disconnectRun(role: RunRole): void {
    void this.run[role]?.disconnect();
  }

  /** Cherche un trainer Bluetooth ; `nameHint` limite le sélecteur à l'appareil connu. */
  connectTrainer(nameHint?: string): Promise<void> {
    return this.deps.trainer.connect(this.deps.createBleTrainer(), nameHint);
  }

  /** Cherche une ceinture cardio ; `nameHint` limite le sélecteur à l'appareil connu. */
  connectHeartRate(nameHint?: string): Promise<void> {
    return this.newHeartRateMonitor()
      .connect(nameHint)
      .catch((e) => this.deps.log(`échec cardio : ${reason(e)}`));
  }

  disconnectHeartRate(): void {
    void this.hr?.disconnect();
  }

  /** Le capteur de cadence branché (ou attendu), s'il y en a un. */
  get cadence(): CadenceDevice | undefined {
    return this.cadenceDevice;
  }

  get cadenceWaiting(): boolean {
    return !!this.cadenceDevice?.waitingForDevice;
  }

  /** Cherche un capteur de cadence ; `nameHint` limite le sélecteur à l'appareil connu. */
  async connectCadence(nameHint?: string): Promise<void> {
    try {
      await this.useCadence(this.newCadenceSensor()).connect(nameHint);
    } catch (e) {
      this.deps.log(`échec capteur de cadence : ${reason(e)}`);
    }
  }

  /** Branche un capteur déjà construit (le simulé du développement). */
  attachCadence(device: CadenceDevice): void {
    this.useCadence(device)
      .connect()
      .catch((e) => this.deps.log(`échec capteur de cadence : ${reason(e)}`));
  }

  disconnectCadence(): void {
    void this.cadenceDevice?.disconnect();
  }

  /**
   * Retrouve les appareils connus sans clic (reconnexion du lancement). Le déroulement est publié sous forme de
   * `recall` ; quand le trainer et les autres appareils ont abouti, `launchSettled`.
   */
  async reconnectKnown(): Promise<void> {
    const { log } = this.deps;
    const known = this.deps.registry.list();
    this.emit('changed');
    if (!this.bluetooth.available()) return;
    if (!known.length) return this.emit('recall', { kind: 'first-use' });
    log(`lancement : ${known.length} appareil(s) mémorisé(s) (${known.map((k) => k.name).join(', ')}), recherche sans clic`);
    if (!this.bluetooth.canRecall()) {
      this.emit('recall', { kind: 'unavailable' });
      // Une limite du navigateur, pas une panne : formulée pour ne pas être classée en erreur par le journal à distance.
      log('reconnexion automatique non proposée par ce navigateur : navigator.bluetooth.getDevices() absent');
      return;
    }
    this.emit('recall', { kind: 'searching' });
    let found: Map<DeviceRole, BluetoothDevice>;
    try {
      found = await this.bluetooth.recall(known);
    } catch (e) {
      this.emit('recall', { kind: 'failed' });
      log(`getDevices() a échoué : ${reason(e)}`);
      return;
    }
    for (const k of known) {
      if (!found.has(k.role)) log(`${k.name} : autorisation du site perdue, à reconnecter d'un clic`);
    }
    if (!found.size) return this.emit('recall', { kind: 'permissions-lost' });
    log(`lancement : ${[...found.values()].map((d) => d.name ?? 'appareil').join(', ')} retrouvé(s) sans clic, connexion en cours`);
    // Un capteur de cadence dort tant que les pédales ne tournent pas : le lancement ne l'attend pas.
    for (const role of found.keys()) if (role !== 'cadence') this.launchPending.add(role);
    const trainerDevice = found.get('trainer');
    if (trainerDevice) {
      const trainer = this.deps.createBleTrainer();
      this.deps.trainer.attach(trainer);
      void trainer.connectDevice(trainerDevice, true);
    }
    const hrDevice = found.get('hr');
    if (hrDevice) void this.newHeartRateMonitor().connectDevice(hrDevice, true);
    const cadenceDevice = found.get('cadence');
    if (cadenceDevice) void this.useCadence(this.newCadenceSensor()).connectDevice?.(cadenceDevice, true);
    for (const role of RUN_ROLES) {
      const d = found.get(role);
      if (!d) continue;
      void this.newRunDevice(role)
        .then((device) => this.useRunDevice(role, device).connectDevice?.(d, true))
        .catch((e) => {
          this.roleStates[role] = 'error'; // la reconnexion du lancement ne doit pas l'attendre
          log(`échec ${RUN_LABEL[role]} : ${reason(e)}`);
          this.maybeSettleLaunch();
        });
    }
    this.emit('recall', { kind: 'reconnecting', names: [...found.values()].map((d) => d.name ?? 'appareil') });
  }

  private newHeartRateMonitor(): HeartRateMonitor & BleDevice {
    const { hub, registry, log } = this.deps;
    const monitor = this.deps.createHeartRateMonitor?.() ?? (new HeartRateMonitor() as HeartRateMonitor & BleDevice);
    void this.hr?.disconnect(); // l'ancienne ceinture ne doit pas se reconnecter dans notre dos
    this.hr = monitor;
    hub.attachHeartRate(monitor);
    monitor.on('state', (state, detail) => {
      if (this.hr !== monitor) return; // ancienne ceinture, remplacée
      this.roleStates.hr = state;
      this.emit('heartRateState', state, detail);
      log(`cardio : ${state}${detail ? ` (${detail})` : ''}`);
      if (state === 'connected' && monitor.deviceId) registry.remember('hr', { id: monitor.deviceId, name: monitor.name });
      this.emit('changed');
      this.maybeSettleLaunch();
    });
    return monitor;
  }

  private newCadenceSensor(): CadenceDevice {
    return this.deps.createCadenceSensor?.() ?? new CadenceSensor();
  }

  /** Le nouveau capteur : l'ancien est lâché, ses mesures vont au hub, son état à l'écran. */
  private useCadence(device: CadenceDevice): CadenceDevice {
    const { hub, registry, log } = this.deps;
    const previous = this.cadenceDevice;
    if (previous && previous !== device) void previous.disconnect(); // l'ancien ne doit pas se reconnecter dans notre dos
    this.cadenceDevice = device;
    hub.attachCadence(device);
    device.on('state', (state, detail) => {
      if (this.cadenceDevice !== device) return; // ancien capteur, remplacé
      this.roleStates.cadence = state;
      log(`capteur de cadence : ${state}${detail ? ` (${detail})` : ''}`);
      if (state === 'connected' && device.deviceId) registry.remember('cadence', { id: device.deviceId, name: device.name });
      this.emit('changed');
    });
    return device;
  }

  private async newRunDevice(role: RunRole): Promise<RunDevice> {
    const create = this.deps.createRunDevice;
    if (!create) throw new Error('course à pied non proposée');
    return create(role);
  }

  /** Le nouvel appareil d'un rôle de course : l'ancien est lâché, les mesures vont à la course, l'état à l'écran. */
  private useRunDevice(role: RunRole, device: RunDevice): RunDevice {
    const { registry, log, runSensors } = this.deps;
    const previous = this.run[role];
    if (previous && previous !== device) void previous.disconnect(); // l'ancien ne doit pas se reconnecter dans notre dos
    this.run[role] = device;
    if (role === 'treadmill') runSensors?.attachTreadmill(device);
    else runSensors?.attachFootpod(device);
    device.on('state', (state, detail) => {
      if (this.run[role] !== device) return; // ancien appareil, remplacé
      this.roleStates[role] = state;
      log(`${RUN_LABEL[role]} : ${state}${detail ? ` (${detail})` : ''}`);
      if (state === 'connected' && device.deviceId) registry.remember(role, { id: device.deviceId, name: device.name });
      this.emit('changed');
      this.maybeSettleLaunch();
    });
    return device;
  }

  /**
   * Pendant la reconnexion du lancement : dès que le trainer est connecté et que les autres appareils connus ont
   * abouti (connectés ou en échec), on le dit une fois.
   */
  private maybeSettleLaunch(): void {
    if (!this.launchPending.size) return;
    // Sans trainer connu, un coureur à pied part dès qu'un appareil de course est là.
    const runOnly = !this.launchPending.has('trainer') && RUN_ROLES.some((r) => this.launchPending.has(r));
    const anchored = runOnly ? RUN_ROLES.some((r) => this.roleStates[r] === 'connected') : this.roleStates.trainer === 'connected';
    if (!anchored) return;
    const settled = [...this.launchPending].every((r) => this.roleStates[r] === 'connected' || this.roleStates[r] === 'error');
    if (!settled) return;
    this.launchPending.clear();
    this.emit('launchSettled');
  }
}
