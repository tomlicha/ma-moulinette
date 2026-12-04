import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Tes zones Strava restent à jour',
  text: 'Change tes zones cardiaques sur Strava : elles suivent ici toutes seules, d’un jour à l’autre, et s’effacent après une semaine sans pouvoir être relues.',
  icon: 'sync',
  target: { view: 'appareils', label: 'Voir mes zones' },
} satisfies CatalogEntry;
