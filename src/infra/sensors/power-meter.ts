import { tr } from '../../shared/i18n/tr';
import { GattDevice, writeChar } from './ble/gatt-device';
import { decodeCyclingPower } from './protocols/decoders';
import { CHAR, SERVICE } from './protocols/uuids';

/** Où le capteur est monté, d'après lui : une jambe, ou le pédalier qui voit les deux. */
export type MeterLocation = 'left' | 'right' | 'spider';

/** Valeurs de Sensor Location (0x2A5D) : manivelles 5 et 6, pédales 7 et 8, étoile 15, plateau 16. */
const LOCATIONS: Record<number, MeterLocation> = { 5: 'left', 7: 'left', 6: 'right', 8: 'right', 15: 'spider', 16: 'spider' };

/** Cycling Power Control Point : mise à zéro (« Start Offset Compensation »), réponse, et code de réussite. */
const OP_ZERO = 0x0c;
const OP_RESPONSE = 0x20;
const RESULT_SUCCESS = 1;
const RESULT_NOT_SUPPORTED = 2;
const NO_ZERO = tr('ce capteur ne fait pas son zéro d’ici : utilise l’application du fabricant');

/**
 * Capteur de puissance (Cycling Power, 0x1818) branché en plus du home trainer, pour l'équilibre gauche/droite
 * (domain/balance). Sa puissance ne remplace pas celle du trainer : la sortie reste menée par lui.
 */
export class PowerMeter extends GattDevice {
  name = tr('Capteur de puissance');
  protected readonly fallbackName = tr('Capteur de puissance');
  location?: MeterLocation;
  zeroTimeoutMs = 10_000;
  private control?: BluetoothRemoteGATTCharacteristic;
  private answer?: (b: Uint8Array) => void;

  constructor(private readonly now: () => number = () => performance.now()) {
    super();
  }

  protected requestOptions(nameHint?: string): RequestDeviceOptions {
    return {
      filters: nameHint ? [{ name: nameHint }] : [{ services: [SERVICE.cyclingPower] }],
      // Fitness Machine : pour reconnaître un home trainer, qui annonce lui aussi Cycling Power.
      optionalServices: [SERVICE.cyclingPower, SERVICE.fitnessMachine],
    };
  }

  get canZero(): boolean {
    return !!this.control;
  }

  /** Demande le zéro au capteur ; rend le décalage qu'il a mesuré, s'il le dit. */
  async zero(): Promise<number | undefined> {
    const control = this.control;
    if (!control) throw new Error(NO_ZERO);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const response = new Promise<Uint8Array>((resolve, reject) => {
      this.answer = resolve;
      timer = setTimeout(() => reject(new Error(tr('le capteur n’a pas répondu'))), this.zeroTimeoutMs);
    });
    try {
      // Les deux ensemble : la réponse peut arriver avant que l'écriture soit confirmée.
      const [, b] = await Promise.all([writeChar(control, Uint8Array.of(OP_ZERO)), response]);
      if (b[2] === RESULT_NOT_SUPPORTED) throw new Error(NO_ZERO);
      if (b[2] !== RESULT_SUCCESS) throw new Error(tr('le zéro a échoué : rien sur les pédales, puis recommence'));
      return b.length >= 5 ? new DataView(b.buffer, b.byteOffset).getInt16(3, true) : undefined;
    } finally {
      clearTimeout(timer);
      this.answer = undefined;
    }
  }

  protected override onLinkLost(): void {
    this.control = undefined;
  }

  protected async setup() {
    const server = await this.connectGatt();
    if (await server.getPrimaryService(SERVICE.fitnessMachine).then(() => true, () => false)) {
      throw new Error(tr('c’est un home trainer : choisis le capteur de tes pédales ou de ta manivelle'));
    }
    let cps: BluetoothRemoteGATTService;
    try {
      cps = await server.getPrimaryService(SERVICE.cyclingPower);
    } catch {
      throw new Error(tr('ce n’est pas un capteur de puissance (pas de service Cycling Power)'));
    }
    this.location = undefined;
    try {
      this.location = LOCATIONS[(await (await cps.getCharacteristic(CHAR.sensorLocation)).readValue()).getUint8(0)];
    } catch {
      // caractéristique absente : le coureur dira le côté
    }
    this.control = undefined;
    try {
      const control = await cps.getCharacteristic(CHAR.cyclingPowerControlPoint);
      await this.subscribe(control, 'Control Point du capteur', (b) => {
        if (b[0] === OP_RESPONSE && b[1] === OP_ZERO) this.answer?.(b);
      });
      this.control = control;
    } catch {
      // pas de Control Point : le zéro se fait avec l'application du fabricant
    }
    const measurement = await cps.getCharacteristic(CHAR.cyclingPowerMeasurement);
    await this.subscribe(measurement, tr('Capteur de puissance'), (b) => {
      const { powerW, leftPct } = decodeCyclingPower(b);
      this.emit('measurement', { t: this.now(), powerW, ...(leftPct === undefined ? {} : { leftPct }) });
    });
  }
}
