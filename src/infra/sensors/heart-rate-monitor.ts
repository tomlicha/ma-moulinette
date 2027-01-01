import { tr } from '../../shared/i18n/tr';
import { GattDevice } from './ble/gatt-device';
import { CHAR, SERVICE } from './protocols/uuids';
import { decodeHeartRate } from './protocols/decoders';

/** Ceinture ou montre cardio autonome (Heart Rate Service 0x180D), avec reconnexion automatique. */
export class HeartRateMonitor extends GattDevice {
  name = tr('Cardio');
  protected readonly fallbackName = tr('Cardio');

  protected requestOptions(nameHint?: string): RequestDeviceOptions {
    return {
      filters: nameHint ? [{ name: nameHint }] : [{ services: [SERVICE.heartRate] }],
      optionalServices: [SERVICE.heartRate],
    };
  }

  protected async setup() {
    const server = await this.connectGatt();
    const svc = await server.getPrimaryService(SERVICE.heartRate);
    const c = await svc.getCharacteristic(CHAR.heartRateMeasurement);
    await this.subscribe(c, 'Heart Rate', (b) => {
      const bpm = decodeHeartRate(b);
      // 0 : le capteur n'a pas (encore) de pouls, ce n'est pas une mesure.
      if (bpm) this.emit('measurement', { t: performance.now(), heartRateBpm: bpm });
    });
  }
}
