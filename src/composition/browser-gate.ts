import { BLUEFY_APP_STORE, browserToOpen, browserUa } from '../infra/sensors/ble/bluetooth-support';
import { isNativeShell } from '../infra/native/shell';
import { webBluetoothAvailable } from '../infra/sensors/ble/gatt-device';
import { showBrowserGate } from '../ui/shared/browser-gate';

/**
 * Sans Bluetooth, l'application ne démarre pas là où un autre navigateur l'aurait : un écran y envoie (Safari sur Mac →
 * Chrome ou Edge ; iPad et iPhone → Bluefy). Rend `true` si l'écran est affiché (la composition s'arrête là).
 *
 * La coquille native a son Bluetooth, installé plus loin par `composePlatform` : elle passe d'office.
 * Les navigateurs pilotés par les essais automatiques (`navigator.webdriver`) passent outre, comme la clé
 * `mamoulinette.dev.safari` (profil « Mac (Safari) » de tools/e2e/lib.cjs) ; la clé `mamoulinette.dev.gate` rétablit
 * l'écran pour le tester.
 */
export function composeBrowserGate(): boolean {
  const target = browserToOpen(browserUa(), webBluetoothAvailable() || isNativeShell());
  if (!target || testBypass()) return false;
  const dialog = document.createElement('dialog');
  document.body.append(dialog);
  showBrowserGate(dialog, target, location.origin + location.pathname, { bluefy: BLUEFY_APP_STORE }, navigator.clipboard);
  return true;
}

function testBypass(): boolean {
  try {
    if (localStorage.getItem('mamoulinette.dev.gate') === '1') return false;
    return navigator.webdriver || localStorage.getItem('mamoulinette.dev.safari') === '1';
  } catch {
    return navigator.webdriver;
  }
}
