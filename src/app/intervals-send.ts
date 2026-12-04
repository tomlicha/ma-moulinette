import { IntervalsConversionError, toIntervalsText } from '../domain/workout/intervals';
import { WorkoutSender, type WorkoutSendPort } from './workout-send';

export type IntervalsSendPort = WorkoutSendPort;

/** Envoi d'une séance au calendrier intervals.icu : l'orchestration commune est dans workout-send.ts. */
export class IntervalsSender extends WorkoutSender {
  constructor(deps: { port: IntervalsSendPort; log: (message: string) => void }) {
    super({ ...deps, label: 'intervals.icu', convert: toIntervalsText, ConversionError: IntervalsConversionError });
  }
}
