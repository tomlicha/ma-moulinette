import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Carte du carrefour',
  text: "Elle s'affiche 250 m avant chaque intersection, avec les routes proposées et leur montée.",
  icon: 'map',
  art: 'map',
  target: { view: 'sortie', label: 'Voir la sortie' },
} satisfies CatalogEntry;
