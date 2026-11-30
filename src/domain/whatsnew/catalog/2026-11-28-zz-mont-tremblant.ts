import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Le 70.3 de Mont-Tremblant',
  text: 'Roule les 90 km du parcours vélo de l’IRONMAN 70.3 Mont-Tremblant sur le vrai tracé et le vrai relief : la 117 jusqu’à Labelle, Saint-Jovite, puis les bosses du chemin Duplessis, avec un demi-tour au bout de chaque aller.',
  icon: 'route',
  target: { view: 'accueil', label: 'Choisir Mont-Tremblant' },
} satisfies CatalogEntry;
