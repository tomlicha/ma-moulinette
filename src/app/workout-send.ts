import type { Workout } from '../domain/workout/model';

export interface WorkoutSendPort {
  status(): Promise<{ configured: boolean; connected: boolean }>;
  send(input: { workout: Workout; date: string }): Promise<{ date: string }>;
}

/** Ce que l'envoi ferait de cette séance : ses réserves à montrer avant, ou la raison pour laquelle elle ne partira pas. */
export type SendPreview = { ok: true; notes: string[] } | { ok: false; message: string };

/** Mêmes bornes que la lecture stricte du serveur (`readWireWorkout`) : au-delà, il refuserait la séance en bloc. */
const NAME_MAX = 80;
const DESCRIPTION_MAX = 400;

export interface WorkoutSenderDeps {
  /** Nom de la plateforme, pour le journal. */
  label: string;
  port: WorkoutSendPort;
  /** La même conversion que le serveur. */
  convert: (workout: Workout) => { notes: string[] };
  /** L'erreur que la conversion lève pour une séance qui ne peut pas partir. */
  ConversionError: new (message: string) => Error;
  log: (message: string) => void;
}

/**
 * Envoie une séance de l'éditeur au calendrier du cycliste chez une plateforme. Avant l'envoi, `preview` fait la même
 * conversion que le serveur : le cycliste voit ce qui change et apprend tout de suite qu'une séance est trop longue.
 */
export class WorkoutSender {
  constructor(private readonly options: WorkoutSenderDeps) {}

  status(): Promise<{ configured: boolean; connected: boolean }> {
    return this.options.port.status();
  }

  preview(workout: Workout): SendPreview {
    try {
      return { ok: true, notes: this.options.convert(workout).notes };
    } catch (e) {
      if (e instanceof this.options.ConversionError) return { ok: false, message: e.message };
      throw e;
    }
  }

  /** `date` (AAAA-MM-JJ) : le jour du calendrier où la séance est placée. */
  async send(workout: Workout, date: string): Promise<{ date: string }> {
    const preview = this.preview(workout);
    if (!preview.ok) throw new Error(preview.message);
    const sent = await this.options.port.send({
      workout: { ...workout, name: workout.name.slice(0, NAME_MAX), description: workout.description?.slice(0, DESCRIPTION_MAX), messages: [], warnings: [] },
      date,
    });
    this.options.log(`${this.options.label} : « ${workout.name} » envoyée pour le ${sent.date}`);
    return sent;
  }
}
