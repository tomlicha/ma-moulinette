import decouverte from '../../../samples/workouts/decouverte.zwo?raw';
import rampe from '../../../samples/workouts/rampe.erg?raw';
import sweetSpot from '../../../samples/workouts/sweet-spot.mrc?raw';
import courseFooting from '../../../samples/workouts/course-footing.zwo?raw';
import courseFractionne from '../../../samples/workouts/course-fractionne.zwo?raw';
import course5x1000 from '../../../samples/workouts/course-5x1000.zwo?raw';
import type { Sport } from './model';

export interface SampleWorkout {
  id: string;
  fileName: string;
  text: string;
  /** Absent : vélo. Le fichier le dit aussi (`<sportType>run</sportType>`) ; il est ici pour trier sans relire. */
  sport?: Sport;
}

/** Séances fournies avec l'application, en lecture seule : on peut les utiliser ou les copier pour les modifier. */
export const SAMPLE_WORKOUTS: SampleWorkout[] = [
  { id: 'decouverte', fileName: 'decouverte.zwo', text: decouverte },
  { id: 'sweet-spot', fileName: 'sweet-spot.mrc', text: sweetSpot },
  { id: 'rampe', fileName: 'rampe.erg', text: rampe },
  { id: 'course-fractionne', fileName: 'course-fractionne.zwo', text: courseFractionne, sport: 'run' },
  { id: 'course-5x1000', fileName: 'course-5x1000.zwo', text: course5x1000, sport: 'run' },
  { id: 'course-footing', fileName: 'course-footing.zwo', text: courseFooting, sport: 'run' },
];

/** Les modèles d'un sport (vélo si `sport` est absent). */
export const samplesFor = (sport: Sport | undefined) => SAMPLE_WORKOUTS.filter((s) => (s.sport ?? 'ride') === (sport ?? 'ride'));
