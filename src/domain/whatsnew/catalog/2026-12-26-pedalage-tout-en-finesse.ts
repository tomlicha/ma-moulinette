import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Un pédalage tout en finesse',
  text: 'Ta chaîne ne fait plus qu’un murmure léger, qui suit toujours tes coups de pédale.',
  icon: 'route',
  target: { view: 'sortie', label: 'Ouvrir la sortie' },
} satisfies CatalogEntry;
