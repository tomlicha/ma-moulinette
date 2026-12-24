import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  icon: 'home',
  title: 'Tes rendez-vous à la porte',
  text: 'Touche la porte du garage, puis « Rendez-vous » : tu y vois jour par jour tes séances prévues et les sorties de groupe.',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
