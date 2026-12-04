import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Vestiaire et défis cachés',
  text: 'À chaque niveau, choisis une pièce pour ton coureur ; 22 défis cachés en donnent d’introuvables, annoncés en pleine sortie. Touche ton niveau sur l’accueil.',
  icon: 'layers',
  target: { view: 'accueil', label: 'Voir mon niveau' },
} satisfies CatalogEntry;
