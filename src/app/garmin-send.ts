import { GarminConversionError, toGarminWorkout } from '../domain/workout/garmin';
import type { Workout } from '../domain/workout/model';

export interface GarminStatusView { configured: boolean; connected: boolean; canSend: boolean }
export interface GarminPort {
  status(): Promise<GarminStatusView>;
  send(input: { workout: Workout; ftpW: number; date?: string }): Promise<{ workoutId: number | string; date?: string }>;
}

/** Ce que l'envoi ferait de cette séance : ses réserves à montrer avant, ou la raison pour laquelle elle ne partira pas. */
export type GarminPreview = { ok: true; notes: string[] } | { ok: false; message: string };

/** Mêmes bornes que la lecture stricte du serveur (`readWireWorkout`) : au-delà, il refuserait la séance en bloc. */
const NAME_MAX = 80;
const DESCRIPTION_MAX = 400;

/**
 * Envoie une séance de l'éditeur dans le calendrier Garmin Connect du cycliste. Avant l'envoi, `preview` fait la même
 * conversion que le serveur : le cycliste voit ce que Garmin changera (rampes en paliers, puissances en watts) et apprend
 * tout de suite qu'une séance est trop longue pour Garmin, sans aller-retour réseau.
 */
export class GarminSender {
  constructor(private readonly deps: { port: GarminPort; ftp: () => number; log: (message: string) => void }) {}

  status(): Promise<GarminStatusView> {
    return this.deps.port.status();
  }

  preview(workout: Workout): GarminPreview {
    try {
      return { ok: true, notes: toGarminWorkout(workout, this.deps.ftp()).notes };
    } catch (e) {
      if (e instanceof GarminConversionError) return { ok: false, message: e.message };
      throw e;
    }
  }

  /** `date` (AAAA-MM-JJ) place la séance au calendrier ; sans elle, elle rejoint seulement la liste des séances Garmin. */
  async send(workout: Workout, date?: string): Promise<{ date?: string }> {
    const preview = this.preview(workout);
    if (!preview.ok) throw new Error(preview.message);
    const sent = await this.deps.port.send({
      // Les messages ne partent pas chez Garmin : inutile de les faire voyager.
      workout: { ...workout, name: workout.name.slice(0, NAME_MAX), description: workout.description?.slice(0, DESCRIPTION_MAX), messages: [], warnings: [] },
      ftpW: this.deps.ftp(),
      ...(date ? { date } : {}),
    });
    this.deps.log(`Garmin : « ${workout.name} » envoyée${sent.date ? ` pour le ${sent.date}` : ''}`);
    return sent.date ? { date: sent.date } : {};
  }
}
