import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Partir tout de suite',
  text: 'Propose une sortie qui part dans 5 ou 10 minutes : la salle ouvre aussitôt et tes amis te rejoignent.',
  icon: 'people',
  art: 'home',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
