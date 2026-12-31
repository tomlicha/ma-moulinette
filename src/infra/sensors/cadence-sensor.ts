import { tr } from '../../shared/i18n/tr';
import { GattDevice } from './ble/gatt-device';
import { cadenceFromCrank, decodeCsc, type CyclingPowerFrame } from './protocols/decoders';
import { CHAR, SERVICE } from './protocols/uuids';

/** Trames de roue seule d'affilée avant de le dire en vitesse seule. */
const WHEEL_FRAMES = 3;

/**
 * Capteur de cadence autonome (Cycling Speed and Cadence, 0x1816), pour les trainers qui ne la mesurent pas.
 * Il publie `cadenceRpm` à partir des données de manivelle, 0 quand les pédales s'arrêtent.
 */
export class CadenceSensor extends GattDevice {
  name = tr('Capteur de cadence');
  protected readonly fallbackName = tr('Capteur de cadence');
  /** Le capteur ne mesure que la roue (monté ou réglé en capteur de vitesse). */
  speedOnly = false;
  /** Sans nouveau tour de manivelle depuis ce délai, le cycliste ne pédale plus : cadence 0. */
  timeoutMs = 2000;
  private last?: CyclingPowerFrame['crank'];
  private turnedAt = 0;
  /** Trames sans manivelle reçues d'affilée. */
  private wheelFrames = 0;

  constructor(private readonly now: () => number = () => performance.now()) {
    super();
  }

  protected requestOptions(nameHint?: string): RequestDeviceOptions {
    return {
      filters: nameHint ? [{ name: nameHint }] : [{ services: [SERVICE.cyclingSpeedCadence] }],
      optionalServices: [SERVICE.cyclingSpeedCadence],
    };
  }

  protected override onLinkLost(): void {
    this.last = undefined;
  }

  protected async setup() {
    const server = await this.connectGatt();
    let csc: BluetoothRemoteGATTService;
    try {
      csc = await server.getPrimaryService(SERVICE.cyclingSpeedCadence);
    } catch {
      throw new Error(tr('ce n’est pas un capteur de cadence (pas de service Cycling Speed and Cadence)'));
    }
    this.speedOnly = false;
    try {
      const v = await (await csc.getCharacteristic(CHAR.cscFeature)).readValue();
      this.speedOnly = !(v.getUint8(0) & 0x02);
    } catch {
      // caractéristique absente : les trames diront s'il y a une manivelle
    }
    this.last = undefined;
    this.wheelFrames = 0;
    const measurement = await csc.getCharacteristic(CHAR.cscMeasurement);
    await this.subscribe(measurement, 'CSC', (b) => {
      const { crank } = decodeCsc(b);
      if (!crank) {
        // Quelques trames de roue seule : il est réglé en vitesse, quoi qu'en dise (ou taise) CSC Feature.
        if (++this.wheelFrames === WHEEL_FRAMES && !this.speedOnly) this.setSpeedOnly(true);
        return;
      }
      this.wheelFrames = 0;
      if (this.speedOnly) this.setSpeedOnly(false);
      const now = this.now();
      const rpm = this.last && cadenceFromCrank(this.last, crank);
      if (!this.last) this.turnedAt = now;
      this.last = crank;
      if (rpm !== undefined) this.turnedAt = now;
      else if (now - this.turnedAt <= this.timeoutMs) return; // entre deux tours : la dernière cadence tient
      this.emit('measurement', { t: now, cadenceRpm: Math.round(rpm ?? 0) });
    });
  }

  private setSpeedOnly(speedOnly: boolean): void {
    this.speedOnly = speedOnly;
    this.emit('state', 'connected', this.name); // l'écran redit ce qu'il sait du capteur
  }
}
