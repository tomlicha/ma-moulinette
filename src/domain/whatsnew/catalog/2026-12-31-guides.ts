import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Guides : trainers, iPad, séances',
  text: 'Avant la première sortie, trouve en une page si ton home trainer marche, comment rouler sur iPad et quels fichiers de séances importer : les liens sont en bas de l’écran Appareils.',
  icon: 'layers',
  target: { view: 'appareils', label: 'Voir les guides' },
} satisfies CatalogEntry;
