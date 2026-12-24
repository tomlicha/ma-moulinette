import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'La rue à Montréal',
  text: 'À Montréal, tu longes des voitures garées, des stations de vélos, des abribus, les cheminées de vapeur et les petits jardins des plex.',
  icon: 'sun',
  target: { view: 'accueil', label: 'Choisir Montréal' },
} satisfies CatalogEntry;
