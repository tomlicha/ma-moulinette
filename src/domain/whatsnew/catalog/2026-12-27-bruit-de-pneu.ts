import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Ton pneu s’entend sur la route',
  text: 'Dès que tu roules, ton pneu chante sur la route : de plus en plus fort et aigu avec la vitesse, et il se tait quand tu t’arrêtes.',
  icon: 'route',
  target: { view: 'sortie', label: 'Ouvrir la sortie' },
} satisfies CatalogEntry;
