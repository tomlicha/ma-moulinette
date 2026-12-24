import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  icon: 'home',
  title: 'Un calendrier au garage',
  text: 'Accroché au mur, il porte le jour de ta prochaine sortie prévue ; touche-le pour voir jour par jour tes séances et les rendez-vous de groupe.',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
