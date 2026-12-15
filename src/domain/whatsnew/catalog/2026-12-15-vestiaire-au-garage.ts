import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  icon: 'layers',
  title: 'Le vestiaire s’ouvre dans ton garage',
  text: 'Touche la penderie : ton coureur s’avance, tu l’habilles en le voyant bouger, et tu essaies les pièces d’un niveau avant de choisir. Ton matériel, lui, se branche en touchant le vélo ou les chaussures.',
  art: 'home',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
