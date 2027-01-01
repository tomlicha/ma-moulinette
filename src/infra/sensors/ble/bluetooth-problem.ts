import { tr } from '../../../shared/i18n/tr';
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
  if (/adapter (is )?not available|no bluetooth adapter|bluetooth( adapter)? (is )?(off|powered off|turned off)|refusé la recherche bluetooth/i.test(message)) return 'off';
  return undefined;
}

/** Le dessin d'une étape (src/ui/devices/bluetooth-art.ts). */
export type StepArt = 'switch' | 'permission' | 'restart' | 'address' | 'managed' | 'adapter' | 'back';

/** Vraie capture d'écran qui remplace le dessin (src/assets/bluetooth/) : macOS 15, en français. */
export type StepPhoto = 'mac-reglages' | 'mac-confidentialite';

export interface GuideStep {
  art: StepArt;
  text: string;
  photo?: StepPhoto;
}

export interface BluetoothGuide {
  title: string;
  steps: GuideStep[];
  /** Lien vers les réglages Bluetooth du système (Mac, Windows) : le navigateur demande confirmation avant de les ouvrir. */
  settingsUrl?: string;
  /** Mac : lien vers la liste des applications autorisées à se servir du Bluetooth. */
  permissionUrl?: string;
  /** Adresse d'un réglage du navigateur : une page web ne peut pas l'ouvrir, le coureur la copie. */
  copyAddress?: string;
}

const BROWSER_SETTINGS = 'chrome://settings/content/bluetoothDevices';
const UNAVAILABLE = tr('Le Bluetooth n’est pas disponible');
const step = (art: StepArt, text: string, photo?: StepPhoto): GuideStep => ({ art, text, ...(photo ? { photo } : {}) });
const BACK = step('back', tr('Reviens ici.'));

/** Quoi dire et quoi proposer, selon le problème et l'appareil. Une page web ne peut pas allumer le Bluetooth elle-même. */
export function bluetoothGuide(problem: BluetoothProblem, env: UaEnv): BluetoothGuide {
  if (problem === 'blocked') {
    return {
      title: tr('Ton navigateur bloque le Bluetooth'),
      steps: [
        step('address', tr('Copie l’adresse du réglage, colle-la dans la barre d’adresse et autorise les sites à demander un appareil Bluetooth.')),
        step('restart', tr('Quitte complètement le navigateur, puis rouvre-le.')),
        step('managed', tr('Ordinateur du travail ou de l’école : le blocage peut être imposé. Demande à qui le gère, ou utilise un autre appareil.')),
      ],
      copyAddress: BROWSER_SETTINGS,
    };
  }
  const ua = env.userAgent;
  if (isAppleMobile(env)) {
    return { title: UNAVAILABLE, steps: [step('switch', tr('Ouvre Réglages, puis Bluetooth, et active-le.')), step('permission', tr('Dans Réglages, autorise ce navigateur à utiliser le Bluetooth.')), step('restart', tr('Ferme complètement le navigateur, mets-le à jour sur l’App Store, rouvre-le, puis reviens ici.'))] };
  }
  if (/Macintosh/.test(ua)) {
    return {
      title: UNAVAILABLE,
      steps: [
        step('switch', tr('Active le Bluetooth : Réglages Système, puis Bluetooth.'), 'mac-reglages'),
        step('permission', tr('Autorise ton navigateur : Réglages Système, Confidentialité et sécurité, Bluetooth.'), 'mac-confidentialite'),
        step('restart', tr('Quitte complètement le navigateur (⌘ Q), puis rouvre-le.')),
      ],
      settingsUrl: 'x-apple.systempreferences:com.apple.BluetoothSettings',
      permissionUrl: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Bluetooth',
    };
  }
  if (/Windows/.test(ua)) {
    return {
      title: UNAVAILABLE,
      steps: [step('switch', tr('Active le Bluetooth : Paramètres, Bluetooth et appareils.')), step('adapter', tr('Pas de Bluetooth dans cette liste ? L’ordinateur a besoin d’un adaptateur (clé USB).')), BACK],
      settingsUrl: 'ms-settings:bluetooth',
    };
  }
  if (/Android/.test(ua)) {
    return { title: UNAVAILABLE, steps: [step('switch', tr('Active le Bluetooth depuis le volet des réglages rapides.')), step('permission', tr('Autorise ton navigateur à voir les appareils à proximité.')), BACK] };
  }
  return { title: UNAVAILABLE, steps: [step('switch', tr('Active le Bluetooth de ton ordinateur.')), step('permission', tr('Vérifie que le navigateur a le droit de s’en servir.')), BACK] };
}
