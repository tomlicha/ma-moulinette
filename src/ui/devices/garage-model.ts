import type { KnownDevice } from '../../infra/sensors/device-registry';
import type { TreadmillCapabilities } from '../../infra/sensors/treadmill';
import type { ConnectionState, TrainerCapabilities } from '../../infra/sensors/types';

/** Ce qu'il faut savoir d'un appareil (trainer, capteur cardiaque, tapis, capteur de foulée) pour dessiner son affiche. */
export interface DeviceModel {
  state: ConnectionState;
  /** Nom de l'appareil branché ; le simulé n'est pas mémorisé. */
  name: string | undefined;
  /** Dernier appareil connu de ce rôle (que la reconnexion cherche). */
  known: KnownDevice | undefined;
  /** Attendu mais éteint : la reconnexion le guette, il revient seul dès qu'il s'allume. */
  waiting: boolean;
  /** Capteur cardiaque seulement : le trainer transmet le cardio. */
  relayed?: boolean;
}

/**
 * L'aspect de l'affiche : `live`, l'appareil répond (dessin plein, halo vert) ; `known`, il est connu mais ne répond pas
 * (dessin voilé, bord en pointillé) ; `empty`, aucun appareil (silhouette en pointillé).
 */
export type PosterLook = 'live' | 'known' | 'empty';

export interface Poster {
  look: PosterLook;
  /** Le titre de l'affiche : le nom de l'appareil, ou « Aucun trainer ». */
  name: string;
  /** La phrase sous le nom : quoi faire maintenant (vide quand l'appareil répond). */
  hint: string;
  /** Le bouton principal : chercher un premier appareil, ou reconnecter celui qu'on connaît. */
  connectLabel: string;
}

type Role = 'trainer' | 'hr' | 'treadmill' | 'footpod';

const EMPTY: Record<Role, { name: string; hint: string; connect: string }> = {
  trainer: { name: 'Aucun trainer', hint: 'Allume-le et pédale quelques tours pour le réveiller.', connect: 'Chercher mon trainer' },
  hr: { name: 'Aucun capteur', hint: 'Ceinture, montre ou bracelet qui émet en Bluetooth.', connect: 'Chercher un capteur' },
  treadmill: { name: 'Aucun tapis', hint: 'Allume ton tapis connecté : la plupart parlent Bluetooth (FTMS), WalkingPad compris.', connect: 'Chercher mon tapis' },
  footpod: { name: 'Aucun capteur', hint: 'Stryd, Polar Stride, RunPod ou ceinture HRM-Pro : fixe-le et fais quelques pas.', connect: 'Chercher un capteur' },
};

const WAITING: Record<Role, string> = {
  trainer: 'Allume-le et pédale quelques tours : il se reconnecte seul.',
  hr: 'Mets ta ceinture ou allume ta montre : il se reconnecte seul.',
  treadmill: 'Allume ton tapis : il se reconnecte seul.',
  footpod: 'Fais quelques pas pour réveiller ton capteur : il se reconnecte seul.',
};

/** Le cardio arrive par le trainer, sans capteur connecté à part (qui, lui, prime). */
export const heartRateByTrainer = (m: DeviceModel): boolean => !!m.relayed && m.state !== 'connected';

/** L'affiche d'un appareil, d'après son état. */
export function poster(role: Role, m: DeviceModel): Poster {
  const live = m.state === 'connected';
  // Le nom de l'appareil branché prime (le trainer simulé n'est pas mémorisé) ; sinon le dernier appareil connu.
  const name = (live ? m.name : undefined) ?? m.known?.name;
  const look: PosterLook = live ? 'live' : name ? 'known' : 'empty';
  const connectLabel = m.known ? 'Reconnecter' : EMPTY[role].connect;
  if (role === 'hr' && heartRateByTrainer(m)) {
    return { look: 'live', name: 'Cardio du trainer', hint: 'Ton trainer transmet ton cardio : rien d’autre à connecter.', connectLabel };
  }
  if (look === 'live') return { look, name: name ?? EMPTY[role].name, hint: '', connectLabel };
  // Un appareil guetté par la reconnexion est « en connexion » tant qu'il ne s'est pas allumé : l'attente passe avant.
  const hint =
    m.state === 'error'
      ? 'La connexion a échoué. Réessaie, ou regarde l’aide.'
      : look === 'known' && m.waiting
        ? WAITING[role]
        : m.state === 'connecting'
          ? 'Connexion en cours…'
          : look === 'empty'
            ? EMPTY[role].hint
            : 'Allume-le, puis touche « Reconnecter ».';
  return { look, name: name ?? EMPTY[role].name, hint, connectLabel };
}

/** Le titre de l'écran : « Ton garage est vide » tant qu'aucune des affiches montrées n'a d'appareil connu ni branché. */
export function garageTitle(...posters: Poster[]): { kicker: string; title: string } {
  const empty = posters.every((p) => p.look === 'empty');
  return empty ? { kicker: 'Appareils · premier lancement', title: 'Ton garage est vide' } : { kicker: 'Appareils', title: 'Ton garage' };
}

/** Les modes que le trainer branché sait piloter, en pastilles : ERG, SIM, ou la lecture seule. */
export function modeChips(c: TrainerCapabilities | undefined): string[] {
  if (!c) return [];
  const modes = [...(c.targetPower ? ['ERG'] : []), ...(c.simulation ? ['SIM'] : [])];
  return modes.length ? modes : ['Lecture seule'];
}

const TREADMILL_PROTOCOL: Record<NonNullable<TreadmillCapabilities['protocol']>, string> = { ftms: 'FTMS', walkingpad: 'WalkingPad', rsc: 'RSC' };

/** Ce que le tapis branché sait faire, en pastilles : son protocole, l'inclinaison mesurée ou pilotable. */
export function treadmillChips(c: TreadmillCapabilities | undefined): string[] {
  if (!c) return [];
  const incline = c.inclineControl ? ['Inclinaison pilotable'] : c.incline ? ['Inclinaison'] : [];
  return [...(c.protocol ? [TREADMILL_PROTOCOL[c.protocol]] : []), ...incline];
}

/** Ce que le capteur de foulée branché mesure en plus de l'allure : la puissance (Stryd). */
export const footpodChips = (hasPower: boolean | undefined): string[] => (hasPower ? ['Puissance'] : []);
