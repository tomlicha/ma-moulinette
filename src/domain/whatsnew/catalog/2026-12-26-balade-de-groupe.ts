import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'La balade de groupe',
  text: 'Choisis « Balade libre » au lieu d’une séance : chacun roule avec ses watts, sur le même parcours, et qui se retrouve derrière est aidé à revenir.',
  icon: 'people',
  target: { view: 'accueil', label: 'Voir les groupes' },
} satisfies CatalogEntry;
