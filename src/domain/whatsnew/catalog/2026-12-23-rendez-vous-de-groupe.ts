import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  icon: 'people',
  featured: true,
  title: 'Donne rendez-vous pour rouler',
  text: 'Programme une séance de groupe à l’heure que tu veux : chacun dit « J’y serai », peut l’ajouter à son agenda, et la salle ouvre 10 minutes avant.',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
