import { IntervalsConversionError, toIntervalsText } from '../domain/workout/intervals';
import type { Workout } from '../domain/workout/model';
import type { IntervalsStatus } from '../infra/net/intervals';

export interface IntervalsSendPort {
  status(): Promise<IntervalsStatus>;
  send(input: { workout: Workout; date: string }): Promise<{ date: string }>;
}

/** Ce que l'envoi ferait de cette séance : ses réserves à montrer avant, ou la raison pour laquelle elle ne partira pas. */
export type IntervalsPreview = { ok: true; notes: string[] } | { ok: false; message: string };

/** Mêmes bornes que la lecture stricte du serveur (`readWireWorkout`) : au-delà, il refuserait la séance en bloc. */
const NAME_MAX = 80;
const DESCRIPTION_MAX = 400;

/**
 * Envoie une séance de l'éditeur au calendrier intervals.icu du cycliste. Avant l'envoi, `preview` fait la même conversion
 * que le serveur : le cycliste voit ce qui change et apprend tout de suite qu'une séance est trop longue, sans aller-retour réseau.
 */
export class IntervalsSender {
  constructor(private readonly deps: { port: IntervalsSendPort; log: (message: string) => void }) {}

  status(): Promise<IntervalsStatus> {
    return this.deps.port.status();
  }

  preview(workout: Workout): IntervalsPreview {
    try {
      return { ok: true, notes: toIntervalsText(workout).notes };
    } catch (e) {
      if (e instanceof IntervalsConversionError) return { ok: false, message: e.message };
      throw e;
    }
  }

  /** `date` (AAAA-MM-JJ) : le jour du calendrier où la séance est placée. */
  async send(workout: Workout, date: string): Promise<{ date: string }> {
    const preview = this.preview(workout);
    if (!preview.ok) throw new Error(preview.message);
    const sent = await this.deps.port.send({
      workout: { ...workout, name: workout.name.slice(0, NAME_MAX), description: workout.description?.slice(0, DESCRIPTION_MAX), messages: [], warnings: [] },
      date,
    });
    this.deps.log(`intervals.icu : « ${workout.name} » envoyée pour le ${sent.date}`);
    return sent;
  }
}
