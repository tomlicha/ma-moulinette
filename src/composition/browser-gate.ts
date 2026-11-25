import { browserUa, mustSwitchBrowser } from '../infra/sensors/ble/bluetooth-support';
import { webBluetoothAvailable } from '../infra/sensors/ble/gatt-device';
import { showBrowserGate } from '../ui/shared/browser-gate';

/**
 * Safari sur Mac n'a pas de Bluetooth web : l'application n'y démarre pas, un écran envoie vers Chrome ou Edge.
 * Rend `true` si l'écran est affiché (la composition s'arrête là). Les essais automatiques du profil « Mac (Safari) »
 * passent outre avec la clé `mamoulinette.dev.safari` (tools/e2e/lib.cjs), pour vérifier la mise en page dans WebKit.
 */
export function composeBrowserGate(): boolean {
  if (!mustSwitchBrowser(browserUa(), webBluetoothAvailable()) || testBypass()) return false;
  const dialog = document.createElement('dialog');
  document.body.append(dialog);
  showBrowserGate(dialog, location.origin + location.pathname, navigator.clipboard);
  return true;
}

function testBypass(): boolean {
  try {
    return localStorage.getItem('mamoulinette.dev.safari') === '1';
  } catch {
    return false;
  }
}
