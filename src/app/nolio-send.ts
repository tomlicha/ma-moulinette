import { NolioConversionError, toNolioWorkout } from '../domain/workout/nolio';
import { WorkoutSender, type WorkoutSendPort } from './workout-send';

export type NolioSendPort = WorkoutSendPort;

/** Envoi d'une séance au calendrier Nolio : l'orchestration commune est dans workout-send.ts. */
export class NolioSender extends WorkoutSender {
  constructor(deps: { port: NolioSendPort; log: (message: string) => void }) {
    super({ ...deps, label: 'Nolio', convert: toNolioWorkout, ConversionError: NolioConversionError });
  }
}
