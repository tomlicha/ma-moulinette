import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Tes zones cardiaques',
  text: 'Importe tes zones d’intervals.icu ou de Strava depuis l’affiche du cardio, dans Ton garage : pendant ta sortie, ta zone s’affiche à côté de tes battements.',
  icon: 'sync',
  target: { view: 'appareils', label: 'Importer mes zones' },
} satisfies CatalogEntry;
