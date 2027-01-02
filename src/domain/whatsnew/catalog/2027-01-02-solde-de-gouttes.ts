import { tr } from '../../../shared/i18n/tr';
import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: tr('Tes gouttes se voient enfin'),
  text: tr('Au vestiaire, le nombre de gouttes à dépenser s’affiche en grand : tu vois d’un coup d’œil ce que tu peux t’offrir.'),
  icon: 'layers',
  target: { view: 'accueil', label: tr('Ouvrir le garage') },
} satisfies CatalogEntry;
