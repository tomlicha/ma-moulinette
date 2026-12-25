import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Le vent se fait discret',
  text: 'En roulant, le souffle de l’air est bien plus bas : tu entends mieux la route et ceux qui te doublent.',
  icon: 'route',
  target: { view: 'sortie', label: 'Ouvrir la sortie' },
} satisfies CatalogEntry;
