import { tr } from '../../shared/i18n/tr';
import type { BlockReason } from '../shared/blocked';

/** Raison « pas de trainer », avec le raccourci qui mène à l'écran des appareils. */
export const needTrainer = (goDevices: () => void, text: string): BlockReason => ({
  text,
  action: { label: tr('Connecter le trainer'), run: goDevices },
});

/** Raison « pas de tapis ni de capteur de foulée » : la course avance avec eux. */
export const needRunDevice = (goDevices: () => void): BlockReason => ({
  text: tr('La course avance avec ton tapis ou ton capteur de foulée : connecte-le d’abord.'),
  action: { label: tr('Connecter le tapis'), run: goDevices },
});

/** Raison « ce trainer ne pilote pas cela » (il mesure seulement), avec le raccourci pour en changer. */
export const noControl = (goDevices: () => void, trainerName: string | undefined, what: string): BlockReason => ({
  text: tr('{name} mesure ta puissance mais ne pilote pas la résistance (pas de {what}). Il faut un home trainer connecté pour ça.', { name: trainerName ?? tr('Cet appareil'), what }),
  action: { label: tr('Changer d’appareil'), run: goDevices },
});
