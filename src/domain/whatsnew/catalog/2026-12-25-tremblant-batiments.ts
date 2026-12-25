import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Les maisons de Mont-Tremblant',
  text: 'À Mont-Tremblant, les maisons ont maintenant leurs fenêtres, leur galerie et leur cheminée, et la rue Saint-Jovite ses cafés, ses restos et ses dépanneurs.',
  icon: 'home',
  target: { view: 'accueil', label: 'Choisir Mont-Tremblant' },
} satisfies CatalogEntry;
