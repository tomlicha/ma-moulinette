import { isAppleMobile, type UaEnv } from './bluetooth-support';

/**
 * Pourquoi un navigateur qui a Web Bluetooth ne peut pas s'en servir.
 * - `off` : pas de radio utilisable (Bluetooth éteint, ou navigateur sans le droit de l'ordinateur) ;
 * - `blocked` : le navigateur l'interdit (réglage, ou ordinateur géré par une entreprise ou une école).
 */
export type BluetoothProblem = 'off' | 'blocked';

/** Le problème que dit le message d'une connexion ratée ; `undefined` : l'échec vient d'ailleurs (appareil, distance…). */
export function problemFromError(message: string): BluetoothProblem | undefined {
  if (/globally disabled|permissions policy|bluetooth.*(blocked|disabled by)/i.test(message)) return 'blocked';
  if (/adapter (is )?not available|no bluetooth adapter|bluetooth( adapter)? (is )?(off|powered off|turned off)/i.test(message)) return 'off';
  return undefined;
}

/** Le dessin d'une étape (src/ui/devices/bluetooth-art.ts). */
export type StepArt = 'switch' | 'permission' | 'restart' | 'address' | 'managed' | 'adapter' | 'back';

export interface GuideStep {
  art: StepArt;
  text: string;
}

export interface BluetoothGuide {
  title: string;
  steps: GuideStep[];
  /** Lien vers les réglages Bluetooth du système (Mac, Windows) : le navigateur demande confirmation avant de les ouvrir. */
  settingsUrl?: string;
  /** Adresse d'un réglage du navigateur : une page web ne peut pas l'ouvrir, le coureur la copie. */
  copyAddress?: string;
}

const BROWSER_SETTINGS = 'chrome://settings/content/bluetoothDevices';
const UNAVAILABLE = 'Le Bluetooth n’est pas disponible';
const step = (art: StepArt, text: string): GuideStep => ({ art, text });
const BACK = step('back', 'Reviens ici.');

/** Quoi dire et quoi proposer, selon le problème et l'appareil. Une page web ne peut pas allumer le Bluetooth elle-même. */
export function bluetoothGuide(problem: BluetoothProblem, env: UaEnv): BluetoothGuide {
  if (problem === 'blocked') {
    return {
      title: 'Ton navigateur bloque le Bluetooth',
      steps: [
        step('address', 'Copie l’adresse du réglage, colle-la dans la barre d’adresse et autorise les sites à demander un appareil Bluetooth.'),
        step('restart', 'Quitte complètement le navigateur, puis rouvre-le.'),
        step('managed', 'Ordinateur du travail ou de l’école : le blocage peut être imposé. Demande à qui le gère, ou utilise un autre appareil.'),
      ],
      copyAddress: BROWSER_SETTINGS,
    };
  }
  const ua = env.userAgent;
  if (isAppleMobile(env)) {
    return { title: UNAVAILABLE, steps: [step('switch', 'Ouvre Réglages, puis Bluetooth, et active-le.'), step('permission', 'Dans Réglages, autorise ce navigateur à utiliser le Bluetooth.'), BACK] };
  }
  if (/Macintosh/.test(ua)) {
    return {
      title: UNAVAILABLE,
      steps: [
        step('switch', 'Active le Bluetooth : Réglages Système, puis Bluetooth.'),
        step('permission', 'Autorise ton navigateur : Réglages Système, Confidentialité et sécurité, Bluetooth.'),
        step('restart', 'Quitte complètement le navigateur (⌘ Q), puis rouvre-le.'),
      ],
      settingsUrl: 'x-apple.systempreferences:com.apple.BluetoothSettings',
    };
  }
  if (/Windows/.test(ua)) {
    return {
      title: UNAVAILABLE,
      steps: [step('switch', 'Active le Bluetooth : Paramètres, Bluetooth et appareils.'), step('adapter', 'Pas de Bluetooth dans cette liste ? L’ordinateur a besoin d’un adaptateur (clé USB).'), BACK],
      settingsUrl: 'ms-settings:bluetooth',
    };
  }
  if (/Android/.test(ua)) {
    return { title: UNAVAILABLE, steps: [step('switch', 'Active le Bluetooth depuis le volet des réglages rapides.'), step('permission', 'Autorise ton navigateur à voir les appareils à proximité.'), BACK] };
  }
  return { title: UNAVAILABLE, steps: [step('switch', 'Active le Bluetooth de ton ordinateur.'), step('permission', 'Vérifie que le navigateur a le droit de s’en servir.'), BACK] };
}
