import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Ton garage, tes appareils en grand',
  text: 'Ton home trainer et ton capteur cardiaque ont chacun leur affiche : tu vois d’un coup d’œil s’ils sont connectés, et juste dessous le seul bouton utile, Chercher, Reconnecter ou Déconnecter.',
  icon: 'layers',
  target: { view: 'appareils', label: 'Ouvrir mon garage' },
} satisfies CatalogEntry;
