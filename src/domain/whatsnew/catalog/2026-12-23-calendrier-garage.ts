import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  icon: 'home',
  title: 'Tes rendez-vous à la porte',
  text: 'Touche la porte du garage : tes prochains rendez-vous sont là, avec de quoi en programmer un avec d’autres sur un écran à part.',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
