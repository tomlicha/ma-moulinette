import { tr } from '../../shared/i18n/tr';
import { GattDevice } from './ble/gatt-device';
import { decodeCyclingPower } from './protocols/decoders';
import { decodeRsc, rscStatusSupported, stepCadence } from './protocols/running';
import { CHAR, SERVICE } from './protocols/uuids';

/**
 * Préfixes de nom des capteurs de foulée et des ceintures qui mesurent la course : certains n'annoncent pas le service
 * RSC avant la connexion. Un appareil sans RSC est refusé à la connexion, avec un message clair.
 */
const FOOTPOD_NAME_PREFIXES = ['Stryd', 'STRYD', 'Polar', 'RunPod', 'Zwift Run', 'Milestone', 'TICKR', 'HRM-Pro', 'HRM-Fit', 'HRM 600', 'COROS', 'Suunto', 'NURVV', 'Runscribe', 'RunScribe', 'Footpod', 'FootPod'];

/**
 * Capteur de foulée Bluetooth : Stryd, Polar Stride, Zwift RunPod, Milestone, ceintures qui mesurent la course
 * (Garmin HRM-Pro, Wahoo TICKR X), et tout appareil du profil Running Speed and Cadence (0x1814).
 *
 * Il publie `speedKmh`, `stepCadenceSpm` (toujours en pas, même si le capteur compte des foulées), `distanceM`, et
 * `powerW` quand le capteur mesure une puissance de course sur le service Cycling Power (Stryd). La vitesse est brute :
 * l'étalonnage s'applique dans `RunSensors`.
 */
export class Footpod extends GattDevice {
  name = tr('Capteur de foulée');
  protected readonly fallbackName = tr('Capteur de foulée');
  /** Le capteur donne une puissance de course (Stryd). */
  hasPower = false;

  constructor(private readonly now: () => number = () => performance.now()) {
    super();
  }

  protected requestOptions(nameHint?: string): RequestDeviceOptions {
    return {
      filters: nameHint ? [{ name: nameHint }] : [{ services: [SERVICE.runningSpeedCadence] }, ...FOOTPOD_NAME_PREFIXES.map((namePrefix) => ({ namePrefix }))],
      optionalServices: [SERVICE.runningSpeedCadence, SERVICE.cyclingPower, SERVICE.deviceInformation],
    };
  }

  protected async setup() {
    const server = await this.connectGatt();
    let rsc: BluetoothRemoteGATTService;
    try {
      rsc = await server.getPrimaryService(SERVICE.runningSpeedCadence);
    } catch {
      throw new Error(tr("ce n'est pas un capteur de foulée (pas de service Running Speed and Cadence)"));
    }
    let statusSupported = false;
    try {
      const v = await (await rsc.getCharacteristic(CHAR.rscFeature)).readValue();
      statusSupported = rscStatusSupported(new Uint8Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)));
    } catch {
      // caractéristique absente : course ou marche se déduit de la vitesse
    }
    const measurement = await rsc.getCharacteristic(CHAR.rscMeasurement);
    await this.subscribe(measurement, 'RSC', (b) => {
      const f = decodeRsc(b, statusSupported);
      const cadence = stepCadence(f);
      this.emit('measurement', {
        t: this.now(),
        speedKmh: f.speedMs * 3.6,
        ...(cadence !== undefined ? { stepCadenceSpm: cadence } : {}),
        ...(f.totalDistanceM !== undefined ? { distanceM: f.totalDistanceM } : {}),
      });
    });
    this.hasPower = false;
    try {
      const cps = await server.getPrimaryService(SERVICE.cyclingPower);
      const power = await cps.getCharacteristic(CHAR.cyclingPowerMeasurement);
      await this.subscribe(power, 'Running Power', (b) => {
        this.emit('measurement', { t: this.now(), powerW: Math.max(0, decodeCyclingPower(b).powerW) });
      });
      this.hasPower = true;
    } catch {
      // pas de puissance : la plupart des capteurs de foulée n'en mesurent pas
    }
  }
}
