import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Ta séance part aussi en pleine sortie',
  text: 'Tu roules librement ? Choisis une séance sur l’accueil et reviens sur la route : elle démarre à ton prochain coup de pédale.',
  icon: 'track',
  target: { view: 'accueil', label: 'Choisir une séance' },
} satisfies CatalogEntry;
