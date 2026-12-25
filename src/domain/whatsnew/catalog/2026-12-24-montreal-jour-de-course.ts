import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Jour de course à Montréal',
  text: 'Au départ et à l’arrivée de ton tour de Montréal, la foule t’acclame derrière les barrières, entre les tentes et les oriflammes.',
  icon: 'people',
  target: { view: 'accueil', label: 'Choisir Montréal' },
} satisfies CatalogEntry;
