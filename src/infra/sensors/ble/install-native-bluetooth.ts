/**
 * Pose le pont Bluetooth natif (`native-bluetooth.ts`) sous `navigator.bluetooth` dans la coquille Capacitor.
 *
 * Seul ce module est chargé au lancement : le pont ne sert qu'à l'application iOS, il est chargé à part, dès
 * l'installation. `navigator.bluetooth` existe tout de suite ; ses méthodes, déjà asynchrones, attendent le pont.
 */
import { Capacitor } from '@capacitor/core';
import type { Chooser, NativeBluetooth } from './native-bluetooth';
import { canonicalUUID } from './uuid';

type BridgeModule = Pick<typeof import('./native-bluetooth'), 'createAppBluetooth'>;

/**
 * À appeler avant tout accès à `navigator.bluetooth`. Hors coquille native, ou si le navigateur a déjà
 * Web Bluetooth, ne change rien. Rend `true` si le pont a été installé. `chooser` : le sélecteur d'appareil de
 * l'application (sans lui, celui du plugin).
 */
export function installNativeBluetooth(chooser?: Chooser, load: () => Promise<BridgeModule> = () => import('./native-bluetooth')): boolean {
  if (!Capacitor.isNativePlatform() || 'bluetooth' in navigator) return false;
  let pending: Promise<NativeBluetooth> | undefined;
  const bridge = () =>
    (pending ??= load().then(
      (m) => m.createAppBluetooth(chooser),
      (e: unknown) => {
        pending = undefined; // chargement raté : la demande suivante le retente
        throw e;
      },
    ));
  // Sans attendre la première demande ; un échec ici sera redit à celle-ci.
  bridge().catch(() => {});
  const bluetooth: Pick<NativeBluetooth, 'requestDevice' | 'getDevices'> = {
    requestDevice: async (o) => (await bridge()).requestDevice(o),
    getDevices: async () => (await bridge()).getDevices(),
  };
  Object.defineProperty(navigator, 'bluetooth', { value: bluetooth, configurable: true });
  (globalThis as Record<string, unknown>).BluetoothUUID ??= {
    canonicalUUID,
    getService: canonicalUUID,
    getCharacteristic: canonicalUUID,
    getDescriptor: canonicalUUID,
  };
  return true;
}
