/**
 * Safari sur iPhone et iPad n'a pas Web Bluetooth ; une extension (beacio, ex-WebBLE) peut l'ajouter. Elle ne le fait pas
 * toujours sous le nom standard (`navigator.beacio`, marqué `__beacio`) ni avant le chargement de l'application : on
 * accepte les deux, et on guette son arrivée tant que l'écran « Ouvre dans Bluefy » est affiché.
 */
type ExtensionNavigator = { bluetooth?: unknown; beacio?: { __beacio?: boolean } };

/** Le Bluetooth de cette page vient de l'extension beacio. */
export const hasExtensionBluetooth = (nav: object): boolean => (nav as ExtensionNavigator).beacio?.__beacio === true;

/** `true` si la page a le Bluetooth, après avoir rangé celui de l'extension sous `navigator.bluetooth` s'il le faut. */
export function adoptBluetooth(nav: object): boolean {
  if ('bluetooth' in nav) return true;
  if (!hasExtensionBluetooth(nav)) return false;
  Object.defineProperty(nav, 'bluetooth', { configurable: true, value: (nav as ExtensionNavigator).beacio });
  return true;
}

/** Regarde toutes les `everyMs` si le Bluetooth est arrivé ; `onReady` est appelé une fois, puis plus rien. */
export function watchForBluetooth(nav: object, onReady: () => void, everyMs = 300): void {
  const timer = setInterval(() => {
    if (!adoptBluetooth(nav)) return;
    clearInterval(timer);
    onReady();
  }, everyMs);
}
