import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  icon: 'home',
  title: 'La porte dit qui est là',
  text: 'Tes amis en ligne sont nommés à la porte de ton garage et ton prochain rendez-vous y est pendu ; un toucher ouvre tout pour les rejoindre.',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
