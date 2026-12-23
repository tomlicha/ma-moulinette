import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Un vélo de triathlon',
  text: 'Choisis-le au vestiaire pour rouler couché sur les prolongateurs, puis gagne ses roues à bâtons et pleine, et ses deux bidons, en montant de niveau.',
  icon: 'track',
  target: { view: 'accueil', label: 'Ouvrir le garage' },
} satisfies CatalogEntry;
