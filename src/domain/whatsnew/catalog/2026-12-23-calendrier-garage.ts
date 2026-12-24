import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  icon: 'home',
  title: 'Tes rendez-vous à la porte',
  text: 'À la porte du garage, touche « Rendez-vous » ou l’enseigne : tes prochaines sorties à plusieurs ont leur écran, avec de quoi en programmer une.',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
