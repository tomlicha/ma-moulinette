import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Les vraies routes ont leurs repères',
  text: 'Reconnais où tu es : le belvédère et la croix du mont Royal, l’oratoire et la tour de l’université dans la côte de la Polytechnique, l’église Saint-Ferréol et le village de Huez dans l’Alpe, avec leurs rues, leurs trottoirs et les panneaux d’entrée des communes.',
  icon: 'route',
  target: { view: 'accueil', label: 'Choisir Montréal ou l’Alpe' },
} satisfies CatalogEntry;
