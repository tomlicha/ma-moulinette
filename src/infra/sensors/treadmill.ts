import { tr } from '../../shared/i18n/tr';
import { GattDevice, writeChar } from './ble/gatt-device';
import { encodeRequestControl, encodeTargetInclination } from './protocols/control-point';
import { decodeInclinationRange, decodeRsc, decodeTreadmillData, decodeTreadmillFeature, stepCadence } from './protocols/running';
import { CHAR, SERVICE } from './protocols/uuids';
import { decodeWalkingPadStatus, StepRate, WALKINGPAD_ASK_STATS } from './protocols/walkingpad';
import { errMsg } from '../../shared/util/errors';

/** Comment le tapis parle, découvert à la connexion. */
export type TreadmillProtocol = 'ftms' | 'walkingpad' | 'rsc';

export interface TreadmillCapabilities {
  protocol?: TreadmillProtocol;
  /** Le tapis mesure l'inclinaison de sa bande. */
  incline: boolean;
  /** Il accepte une consigne d'inclinaison (FTMS seulement). */
  inclineControl: boolean;
  inclineRange?: { min: number; max: number; step: number };
}

/**
 * Préfixes de nom des tapis qui n'annoncent pas leur service dans leurs annonces Bluetooth : le sélecteur les montre
 * quand même. Un appareil choisi par son nom qui ne parle aucun des protocoles est refusé à la connexion.
 */
const TREADMILL_NAME_PREFIXES = ['WalkingPad', 'KS-', 'Kingsmith', 'Xiaomi', 'Horizon', 'Sole', 'Technogym', 'Life Fitness', 'Matrix', 'Bowflex', 'Echelon', 'Assault', 'Woodway', 'Domyos', 'Merach', 'UREVO', 'Sperax', 'Treadmill', 'TREADMILL'];

/** Le WalkingPad ne notifie qu'à la demande : on lui demande son état à ce rythme. */
const WALKINGPAD_POLL_MS = 1000;

/**
 * Tapis de course connecté. Il en existe trois familles, essayées dans cet ordre :
 * - **FTMS** (Treadmill Data 0x2ACD) : la norme, chez Horizon, Sole, Technogym, Life Fitness, Matrix, Bowflex,
 *   WalkingPad récents, et la plupart des tapis vendus depuis 2020 ; vitesse, distance, inclinaison, parfois cardio.
 * - **WalkingPad** de KingSmith (service 0xFE00) : vitesse, distance, compteur de pas d'où l'on tire la cadence.
 * - **RSC** seul (0x1814) : tapis et boîtiers (TreadSpan, adaptateurs) qui se font passer pour un capteur de foulée.
 *
 * Il publie des `measurement` : `speedKmh`, `distanceM`, `inclinePct`, `stepCadenceSpm`, `heartRateBpm` selon ce que
 * le tapis donne. La consigne d'inclinaison n'est jamais envoyée tant que l'appelant ne l'a pas permise.
 */
export class Treadmill extends GattDevice {
  name = tr('Tapis');
  protected readonly fallbackName = tr('Tapis');
  capabilities: TreadmillCapabilities = { incline: false, inclineControl: false };

  private controlPoint?: BluetoothRemoteGATTCharacteristic;
  private controlGranted = false;
  private inclineAllowed = false;
  private poll?: ReturnType<typeof setInterval>;
  private readonly stepRate = new StepRate();

  constructor(private readonly now: () => number = () => performance.now()) {
    super();
  }

  protected requestOptions(nameHint?: string): RequestDeviceOptions {
    return {
      filters: nameHint
        ? [{ name: nameHint }]
        : [
            { services: [SERVICE.fitnessMachine] },
            { services: [SERVICE.walkingPad] },
            ...TREADMILL_NAME_PREFIXES.map((namePrefix) => ({ namePrefix })),
          ],
      optionalServices: [SERVICE.fitnessMachine, SERVICE.walkingPad, SERVICE.runningSpeedCadence, SERVICE.deviceInformation],
    };
  }

  protected async setup() {
    const server = await this.connectGatt();
    const tried: string[] = [];
    for (const [protocol, open] of [
      ['ftms', () => this.openFtms(server)],
      ['walkingpad', () => this.openWalkingPad(server)],
      ['rsc', () => this.openRsc(server)],
    ] as const) {
      try {
        await open();
        this.capabilities.protocol = protocol;
        this.emit('log', `${this.name} : tapis ${protocol.toUpperCase()}`);
        return;
      } catch (e) {
        tried.push(`${protocol} : ${errMsg(e)}`);
      }
    }
    throw new Error(`ce n'est pas un tapis reconnu (${tried.join(' ; ')})`);
  }

  private async openFtms(server: BluetoothRemoteGATTServer) {
    const svc = await server.getPrimaryService(SERVICE.fitnessMachine);
    // Un home trainer FTMS n'a pas de Treadmill Data : il échoue ici et le tapis suivant est essayé.
    const data = await svc.getCharacteristic(CHAR.treadmillData);
    const caps: TreadmillCapabilities = { incline: false, inclineControl: false };
    try {
      const f = decodeTreadmillFeature(await this.read(svc, CHAR.ftmsFeature));
      caps.incline = f.incline;
      caps.inclineControl = f.inclineControl;
    } catch {
      // caractéristique absente ou illisible : on découvrira l'inclinaison dans les mesures
    }
    if (caps.inclineControl) {
      try {
        caps.inclineRange = decodeInclinationRange(await this.read(svc, CHAR.supportedInclinationRange));
      } catch {
        // plage inconnue : celle de la norme s'applique
      }
      try {
        this.controlPoint = await svc.getCharacteristic(CHAR.controlPoint);
      } catch {
        caps.inclineControl = false;
      }
    }
    this.capabilities = caps;
    await this.subscribe(data, 'Treadmill Data', (b) => {
      const m = decodeTreadmillData(b);
      if (m.inclinePct !== undefined) this.capabilities.incline = true;
      this.emit('measurement', { t: this.now(), ...m });
    });
  }

  private async openWalkingPad(server: BluetoothRemoteGATTServer) {
    const svc = await server.getPrimaryService(SERVICE.walkingPad);
    const notify = await svc.getCharacteristic(CHAR.walkingPadNotify);
    const write = await svc.getCharacteristic(CHAR.walkingPadWrite);
    this.capabilities = { incline: false, inclineControl: false };
    this.stepRate.reset();
    await this.subscribe(notify, 'WalkingPad', (b) => {
      const s = decodeWalkingPadStatus(b);
      if (!s) return;
      const t = this.now();
      const cadence = this.stepRate.push(t, s.steps);
      this.emit('measurement', {
        t,
        speedKmh: s.speedKmh,
        distanceM: s.distanceM,
        ...(cadence !== undefined && s.speedKmh > 0 ? { stepCadenceSpm: cadence } : {}),
      });
    });
    clearInterval(this.poll);
    const ask = () => writeChar(write, WALKINGPAD_ASK_STATS);
    this.poll = setInterval(() => void ask().catch(() => undefined), WALKINGPAD_POLL_MS);
    await ask();
  }

  private async openRsc(server: BluetoothRemoteGATTServer) {
    const svc = await server.getPrimaryService(SERVICE.runningSpeedCadence);
    const c = await svc.getCharacteristic(CHAR.rscMeasurement);
    this.capabilities = { incline: false, inclineControl: false };
    await this.subscribe(c, 'RSC', (b) => {
      const f = decodeRsc(b, false);
      const cadence = stepCadence(f);
      this.emit('measurement', { t: this.now(), speedKmh: f.speedMs * 3.6, ...(cadence !== undefined ? { stepCadenceSpm: cadence } : {}) });
    });
  }

  private async read(svc: BluetoothRemoteGATTService, char: number): Promise<Uint8Array> {
    const v = await (await svc.getCharacteristic(char)).readValue();
    return new Uint8Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength));
  }

  /**
   * Permet (ou retire) la consigne d'inclinaison. Un tapis qui se met à monter seul surprend : c'est au coureur de
   * l'accepter, l'appelant le lui demande avant. Retirée, l'inclinaison n'est plus jamais envoyée.
   */
  allowInclineControl(allowed: boolean): void {
    this.inclineAllowed = allowed;
  }

  /** Demande au tapis l'inclinaison `pct`, ramenée dans sa plage. Rejetée si elle n'est pas permise ou possible. */
  async setIncline(pct: number): Promise<void> {
    if (!this.inclineAllowed) throw new Error(tr("consigne d'inclinaison non permise"));
    const cp = this.controlPoint;
    if (!cp || !this.capabilities.inclineControl) throw new Error(tr("ce tapis ne prend pas de consigne d'inclinaison"));
    const range = this.capabilities.inclineRange;
    const target = range ? Math.min(range.max, Math.max(range.min, pct)) : pct;
    if (!this.controlGranted) {
      await writeChar(cp, encodeRequestControl());
      this.controlGranted = true;
    }
    await writeChar(cp, encodeTargetInclination(target));
  }

  protected override onLinkLost(): void {
    clearInterval(this.poll);
    this.poll = undefined;
    this.controlPoint = undefined;
    this.controlGranted = false;
  }

  override async disconnect(): Promise<void> {
    clearInterval(this.poll);
    this.poll = undefined;
    await super.disconnect();
  }
}
