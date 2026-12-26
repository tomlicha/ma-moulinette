import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Des montagnes qui se tiennent',
  text: 'Les montagnes ont maintenant les mêmes couleurs de près comme de loin : tu vois d’un coup d’œil les bois, les alpages, la roche et la neige.',
  icon: 'route',
  target: { view: 'sortie', label: 'Ouvrir la sortie' },
} satisfies CatalogEntry;
