import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Le Grand Prix de Montréal',
  text: 'Roule le circuit des pros autour du mont Royal sur le vrai tracé et le vrai relief : la côte Camillien-Houde, la Polytechnique, l’avenue Pagnuelo, puis le demi-tour et l’arrivée en montée sur l’avenue du Parc, 12,6 km par tour.',
  icon: 'route',
  target: { view: 'accueil', label: 'Choisir Montréal' },
} satisfies CatalogEntry;
