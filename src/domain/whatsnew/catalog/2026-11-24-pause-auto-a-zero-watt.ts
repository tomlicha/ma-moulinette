import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Pause automatique à l’arrêt',
  text: 'Quand tu arrêtes de pédaler 3 secondes, la séance se met en pause et ton fichier FIT aussi ; elles repartent toutes seules au coup de pédale suivant.',
  icon: 'sync',
} satisfies CatalogEntry;
