import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Un vrai bruit de vélo',
  text: 'Quand tu pédales, tu entends maintenant un vrai vélo, tout en légèreté, à la place du souffle de la route. En roue libre, il se tait.',
  icon: 'route',
  target: { view: 'sortie', label: 'Ouvrir la sortie' },
} satisfies CatalogEntry;
