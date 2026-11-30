import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Ta sortie prête pour Garmin Connect',
  text: 'À la fin de ta sortie, « Garmin » télécharge ton fichier FIT et ouvre la page d’import de Garmin Connect : il ne te reste qu’à le déposer.',
  icon: 'sync',
  target: { view: 'sortie', label: 'Voir la sortie' },
} satisfies CatalogEntry;
