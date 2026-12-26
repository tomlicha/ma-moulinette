import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Le son suit tes jambes',
  text: 'Le bruit du vélo bat au rythme de tes coups de pédale, s’arrête dès que tu cesses, et les sons de la sortie s’entendent mieux.',
  icon: 'route',
  target: { view: 'sortie', label: 'Ouvrir la sortie' },
} satisfies CatalogEntry;
