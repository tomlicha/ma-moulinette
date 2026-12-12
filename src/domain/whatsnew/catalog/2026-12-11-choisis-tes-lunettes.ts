import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Choisis tes lunettes',
  text: 'Au vestiaire, porte un grand écran, des demi-cerclées, des rondes ou rien du tout, avec la couleur de verre de ton choix ; et ton visage gagne en finesse.',
  icon: 'people',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
