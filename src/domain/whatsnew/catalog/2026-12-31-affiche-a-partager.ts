import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Ton affiche à partager',
  text: 'La sortie que tu organises devient une affiche : partage-la depuis le mur du garage pour donner envie à tes amis de venir.',
  icon: 'people',
  art: 'home',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
