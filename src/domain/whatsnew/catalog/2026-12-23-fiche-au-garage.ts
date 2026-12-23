import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  icon: 'home',
  title: 'Ta fiche, à côté de toi',
  text: 'Touche ton personnage au garage : ta masse, ta FTP, ton allure et tes zones, cardio comprises, se règlent juste à côté de lui, à vélo comme en course.',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
