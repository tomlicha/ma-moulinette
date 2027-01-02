import { BEACIO_APP_STORE, BLUEFY_APP_STORE, bluefyLink, browserToOpen, browserUa } from '../infra/sensors/ble/bluetooth-support';
import { isNativeShell } from '../infra/native/shell';
import { webBluetoothAvailable } from '../infra/sensors/ble/gatt-device';
import { adoptBluetooth, watchForBluetooth } from '../infra/sensors/ble/safari-extension';

/**
 * Sans Bluetooth, l'application ne démarre pas là où un autre navigateur l'aurait : un écran y envoie (Safari sur Mac →
 * Chrome ou Edge ; iPad et iPhone → Bluefy). Rend `true` si l'écran est affiché (la composition s'arrête là).
 *
 * Sur iPad et iPhone, une extension Safari peut ajouter le Bluetooth, parfois après le chargement : l'écran la guette,
 * se retire à son arrivée et appelle `start`.
 *
 * La coquille native a son Bluetooth, installé plus loin par `composePlatform` : elle passe d'office.
 * Les navigateurs pilotés par les essais automatiques (`navigator.webdriver`) passent outre, comme la clé
 * `mamoulinette.dev.safari` (profil « Mac (Safari) » de tools/e2e/lib.cjs) ; la clé `mamoulinette.dev.gate` rétablit
 * l'écran pour le tester.
 */
export function composeBrowserGate(start: () => void, shown: (dialog: HTMLElement) => void): boolean {
  adoptBluetooth(navigator);
  const target = browserToOpen(browserUa(), webBluetoothAvailable() || isNativeShell());
  if (!target || testBypass()) return false;
  const dialog = document.createElement('dialog');
  document.body.append(dialog);
  const url = location.origin + location.pathname;
  // L'écran se charge à part : seuls ces navigateurs en ont besoin, le lancement des autres ne le porte pas.
  void import('../ui/shared/browser-gate').then(({ showBrowserGate }) => {
    if (!dialog.isConnected) return; // l'extension a apporté le Bluetooth entre-temps
    showBrowserGate(dialog, target, url, { bluefy: BLUEFY_APP_STORE, bluefyOpen: bluefyLink(url), beacio: BEACIO_APP_STORE }, navigator.clipboard);
    shown(dialog);
  });
  if (target === 'bluefy') {
    watchForBluetooth(navigator, () => {
      dialog.remove(); // retirée de la page, la boîte n'émet pas `close` : elle ne se rouvre pas
      start();
    });
  }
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
