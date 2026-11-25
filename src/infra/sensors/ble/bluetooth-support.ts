/**
 * Pourquoi le Bluetooth manque, dit au coureur. Sur iPad et iPhone, aucun navigateur n'a Web Bluetooth (Chrome et Edge
 * y utilisent WebKit, comme Safari) : seule l'application iOS (coquille native) se connecte au trainer. Conseiller
 * Chrome y mènerait à une impasse. Sur Mac, Safari n'a pas non plus Web Bluetooth (choix d'Apple, pas un réglage) :
 * on le dit, pour que le coureur ne cherche pas une autorisation qui n'existe pas, puis on l'envoie vers Chrome ou Edge.
 */
export interface UaEnv {
  userAgent: string;
  /** `navigator.maxTouchPoints` : un iPad en mode « ordinateur » se présente comme un Mac, mais tactile. */
  maxTouchPoints?: number;
}

export function isAppleMobile(env: UaEnv): boolean {
  return /\b(iPad|iPhone|iPod)\b/.test(env.userAgent) || (/\bMacintosh\b/.test(env.userAgent) && (env.maxTouchPoints ?? 0) > 1);
}

/** Safari sur un vrai Mac (pas un iPad en mode ordinateur, ni Chrome, Edge, Firefox ou Opera sur Mac). */
export function isMacSafari(env: UaEnv): boolean {
  const ua = env.userAgent;
  return /\bMacintosh\b/.test(ua) && !isAppleMobile(env) && /\bVersion\/[\d.]+.*\bSafari\//.test(ua) && !/\b(Chrome|Chromium|Edg|OPR|Firefox)\//.test(ua);
}

/**
 * Safari sur Mac sans Bluetooth : l'application n'y démarre pas, elle envoie vers Chrome ou Edge (même Mac, rien à
 * installer de notre côté). Un Safari qui aurait un jour le Bluetooth passerait.
 */
export function mustSwitchBrowser(env: UaEnv, bluetoothAvailable: boolean): boolean {
  return !bluetoothAvailable && isMacSafari(env);
}

/** Message court, pour l'aide d'un bouton bloqué. */
export function noBluetoothHint(env: UaEnv): string {
  if (isAppleMobile(env)) {
    return 'Sur iPad et iPhone, aucun navigateur n’a le Bluetooth : il faut l’application Ma Moulinette pour iOS. Ici, seul le trainer simulé est disponible.';
  }
  if (isMacSafari(env)) {
    return 'Apple n’a pas mis le Bluetooth web dans Safari, aucun réglage ne l’active. Sur ce Mac, ouvre Ma Moulinette dans Chrome ou Edge pour brancher ton trainer. Ici, seul le trainer simulé est disponible.';
  }
  return 'Le Bluetooth web n’existe que dans Chrome ou Edge, sur ordinateur ou Android. Ici, seul le trainer simulé est disponible.';
}

/** Ligne d'état de l'écran Appareils. */
export function noBluetoothStatus(env: UaEnv): string {
  if (isAppleMobile(env)) return 'Pas de Bluetooth dans les navigateurs d’iPad et d’iPhone : il faut l’application iOS. Le trainer simulé reste utilisable.';
  if (isMacSafari(env)) {
    return 'Safari n’a pas de Bluetooth web (Apple ne l’a pas ajouté, aucun réglage ne l’active) : ouvre cette page dans Chrome ou Edge sur ce Mac pour ton trainer. Le trainer simulé reste utilisable.';
  }
  return 'Web Bluetooth indisponible ici (Chrome ou Edge, en HTTPS ou sur localhost). Le trainer simulé reste utilisable.';
}

export const browserUa = (): UaEnv =>
  typeof navigator === 'undefined' ? { userAgent: '' } : { userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints };
