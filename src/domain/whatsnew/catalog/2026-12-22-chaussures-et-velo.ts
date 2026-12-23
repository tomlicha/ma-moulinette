import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Nouvelles chaussures et nouveau vélo',
  text: 'Tu roules avec de vraies chaussures de route, à molettes, sur un vélo plus profilé dont plus aucun câble ne dépasse.',
  icon: 'route',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
