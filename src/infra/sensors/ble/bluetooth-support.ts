/**
 * Pourquoi le Bluetooth manque, dit au coureur, et où aller pour l'avoir.
 * - Sur Mac, Safari n'a pas Web Bluetooth (choix d'Apple, pas un réglage) : Chrome ou Edge, sur le même Mac.
 * - Sur iPad et iPhone, aucun navigateur ne l'a (Chrome et Edge y utilisent WebKit, comme Safari) : conseiller Chrome
 *   mènerait à une impasse. Bluefy, navigateur gratuit de l'App Store, ajoute le Bluetooth par-dessus WebKit.
 * La coquille native (iOS) a son propre Bluetooth : rien de tout cela ne s'y affiche.
 */
export interface UaEnv {
  userAgent: string;
  /** `navigator.maxTouchPoints` : un iPad en mode « ordinateur » se présente comme un Mac, mais tactile. */
  maxTouchPoints?: number;
}

/** Bluefy, navigateur iOS qui a le Bluetooth web : sa page sur l'App Store. */
export const BLUEFY_APP_STORE = 'https://apps.apple.com/app/id1492822055';

/** beacio, extension Safari qui ajoute le Bluetooth (iOS 26.2 et plus, d'après l'App Store) : sa page. */
export const BEACIO_APP_STORE = 'https://apps.apple.com/app/id6761301368';

/**
 * Ouvre `url` dans Bluefy, s'il est installé (sinon le toucher ne fait rien). Lien non documenté sur l'App Store, repris
 * de projets publics.
 */
export const bluefyLink = (url: string): string => `bluefy://open?url=${encodeURIComponent(url)}`;

export function isAppleMobile(env: UaEnv): boolean {
  return /\b(iPad|iPhone|iPod)\b/.test(env.userAgent) || (/\bMacintosh\b/.test(env.userAgent) && (env.maxTouchPoints ?? 0) > 1);
}

/** Safari sur un vrai Mac (pas un iPad en mode ordinateur, ni Chrome, Edge, Firefox ou Opera sur Mac). */
export function isMacSafari(env: UaEnv): boolean {
  const ua = env.userAgent;
  return /\bMacintosh\b/.test(ua) && !isAppleMobile(env) && /\bVersion\/[\d.]+.*\bSafari\//.test(ua) && !/\b(Chrome|Chromium|Edg|OPR|Firefox)\//.test(ua);
}

/**
 * Le navigateur à ouvrir à la place de celui-ci, quand l'application ne peut pas y piloter de trainer : `chrome` (Chrome ou
 * Edge, Safari sur Mac), `bluefy` (iPad, iPhone), sinon rien. Un navigateur qui a le Bluetooth (Bluefy, la coquille
 * native, un Safari qui l'aurait un jour) passe toujours.
 */
export function browserToOpen(env: UaEnv, bluetoothAvailable: boolean): 'chrome' | 'bluefy' | undefined {
  if (bluetoothAvailable) return undefined;
  if (isAppleMobile(env)) return 'bluefy';
  if (isMacSafari(env)) return 'chrome';
  return undefined;
}

/**
 * Navigateur iOS qui a le Bluetooth (Bluefy) : l'ajouter à l'écran d'accueil ouvrirait l'application dans Safari, donc
 * sans Bluetooth. Le guide d'installation n'a pas lieu d'être.
 */
export function isBluetoothBrowserOnApple(env: UaEnv, bluetoothAvailable: boolean, nativeShell: boolean): boolean {
  return bluetoothAvailable && !nativeShell && isAppleMobile(env);
}

/** Message court, pour l'aide d'un bouton bloqué. */
export function noBluetoothHint(env: UaEnv): string {
  if (isAppleMobile(env)) {
    return 'Sur iPad et iPhone, Safari, Chrome et Edge n’ont pas le Bluetooth. Ouvre Ma Moulinette dans Bluefy, un navigateur gratuit de l’App Store qui l’a. Ici, seul le trainer simulé est disponible.';
  }
  if (isMacSafari(env)) {
    return 'Apple n’a pas mis le Bluetooth web dans Safari, aucun réglage ne l’active. Sur ce Mac, ouvre Ma Moulinette dans Chrome ou Edge pour brancher ton trainer. Ici, seul le trainer simulé est disponible.';
  }
  return 'Le Bluetooth web n’existe que dans Chrome ou Edge, sur ordinateur ou Android. Ici, seul le trainer simulé est disponible.';
}

/** Ligne d'état de l'écran Appareils. */
export function noBluetoothStatus(env: UaEnv): string {
  if (isAppleMobile(env)) {
    return 'Pas de Bluetooth dans Safari, Chrome ou Edge sur iPad et iPhone : ouvre Ma Moulinette dans Bluefy (gratuit sur l’App Store) pour ton trainer. Le trainer simulé reste utilisable.';
  }
  if (isMacSafari(env)) {
    return 'Safari n’a pas de Bluetooth web (Apple ne l’a pas ajouté, aucun réglage ne l’active) : ouvre cette page dans Chrome ou Edge sur ce Mac pour ton trainer. Le trainer simulé reste utilisable.';
  }
  return 'Web Bluetooth indisponible ici (Chrome ou Edge, en HTTPS ou sur localhost). Le trainer simulé reste utilisable.';
}

export const browserUa = (): UaEnv =>
  typeof navigator === 'undefined' ? { userAgent: '' } : { userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints };
