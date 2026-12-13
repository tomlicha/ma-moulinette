import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Une cycliste au départ',
  text: 'Tu peux rouler avec un personnage de femme : il est proposé d’après ton profil Strava, se change au vestiaire, et les autres coureurs te voient ainsi sur la route.',
  icon: 'people',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
