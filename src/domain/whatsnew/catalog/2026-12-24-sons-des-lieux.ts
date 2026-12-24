import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Entends où tu roules',
  text: 'Les oiseaux dans la forêt, les vaguelettes du côté du lac, la rumeur de la ville à Montréal. Sous la neige, les oiseaux se taisent et il ne reste que le vent dans les arbres.',
  icon: 'map',
  target: { view: 'sortie', label: 'Ouvrir la sortie' },
} satisfies CatalogEntry;
