import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Ta sortie en un coup d’œil',
  text: 'En bas du garage, tu vois ton parcours, ta séance et ton home trainer ou ton tapis ; touche une case pour en changer, et le grand bouton te dit s’il reste un appareil à brancher avant de partir.',
  icon: 'route',
  featured: true,
  target: { view: 'accueil', label: 'Voir ma sortie' },
} satisfies CatalogEntry;
