import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  icon: 'home',
  title: 'Une vitrine plus belle',
  text: 'Tes coupes et tes médailles sont plus détaillées, les défis cachés attendent sous leur drap, et la lumière reste derrière celui que tu choisis.',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
