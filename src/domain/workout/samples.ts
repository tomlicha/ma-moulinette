import decouverte from '../../../samples/workouts/decouverte.zwo?raw';
import rampe from '../../../samples/workouts/rampe.erg?raw';
import sweetSpot from '../../../samples/workouts/sweet-spot.mrc?raw';
import courseFooting from '../../../samples/workouts/course-footing.zwo?raw';
import courseFractionne from '../../../samples/workouts/course-fractionne.zwo?raw';
import course5x1000 from '../../../samples/workouts/course-5x1000.zwo?raw';
import { tr } from '../../shared/i18n/tr';
import type { Sport } from './model';

export interface SampleWorkout {
  id: string;
  fileName: string;
  text: string;
  /** Absent : vélo. Le fichier le dit aussi (`<sportType>run</sportType>`) ; il est ici pour trier sans relire. */
  sport?: Sport;
}

/** Comme le texte est écrit dans un fichier .zwo. */
const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** Les noms, descriptions et messages d'un modèle, dans la langue de la page : chaque texte français du fichier est remplacé. */
const said = (file: string, lines: readonly (readonly [string, string])[]) => lines.reduce((text, [fr, now]) => (fr === now ? text : text.replace(xml(fr), xml(now))), file);

/** Séances fournies avec l'application, en lecture seule : on peut les utiliser ou les copier pour les modifier. */
export const SAMPLE_WORKOUTS: SampleWorkout[] = [
  { id: 'decouverte', fileName: 'decouverte.zwo', text: said(decouverte, [
    ['Découverte & seuil', tr('Découverte & seuil')],
    ['Séance de démonstration : échauffement, 4 × 1 min, palier au seuil, retour au calme. 23 min.', tr('Séance de démonstration : échauffement, 4 × 1 min, palier au seuil, retour au calme. 23 min.')],
    ['Premier effort, cadence haute', tr('Premier effort, cadence haute')],
    ['Dernier effort !', tr('Dernier effort !')],
    ['Mi-palier, reste régulier', tr('Mi-palier, reste régulier')],
  ]) },
  { id: 'sweet-spot', fileName: 'sweet-spot.mrc', text: sweetSpot },
  { id: 'rampe', fileName: 'rampe.erg', text: said(rampe, [
    ['Rampe 100 à 250 W', tr('Rampe 100 à 250 W')],
    ['Début de la rampe', tr('Début de la rampe')],
  ]) },
  { id: 'course-fractionne', fileName: 'course-fractionne.zwo', text: said(courseFractionne, [
    ['Fractionné 6 × 3 min', tr('Fractionné 6 × 3 min')],
    ["Six efforts de 3 minutes un peu plus vite que l'allure au seuil, 2 minutes de trot entre chaque.", tr("Six efforts de 3 minutes un peu plus vite que l'allure au seuil, 2 minutes de trot entre chaque.")],
  ]), sport: 'run' },
  { id: 'course-5x1000', fileName: 'course-5x1000.zwo', text: said(course5x1000, [
    ['Cinq kilomètres rapides, 2 minutes de récupération entre chaque : la séance de VMA longue.', tr('Cinq kilomètres rapides, 2 minutes de récupération entre chaque : la séance de VMA longue.')],
  ]), sport: 'run' },
  { id: 'course-footing', fileName: 'course-footing.zwo', text: said(courseFooting, [
    ['Footing progressif', tr('Footing progressif')],
    ['45 minutes en endurance, qui finissent un peu plus vite : la sortie de tous les jours.', tr('45 minutes en endurance, qui finissent un peu plus vite : la sortie de tous les jours.')],
  ]), sport: 'run' },
];

/** Les modèles d'un sport (vélo si `sport` est absent). */
export const samplesFor = (sport: Sport | undefined) => SAMPLE_WORKOUTS.filter((s) => (s.sport ?? 'ride') === (sport ?? 'ride'));
