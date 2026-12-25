import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Moins de souffle en roulant',
  text: 'Le vent, le pneu et les bruits de fond sont bien plus bas : tu entends surtout le grain de la route et ceux qui te doublent.',
  icon: 'route',
  target: { view: 'sortie', label: 'Ouvrir la sortie' },
} satisfies CatalogEntry;
