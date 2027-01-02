import { tr } from '../../../shared/i18n/tr';
import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: tr('En anglais, allemand et espagnol'),
  text: tr('Ma Moulinette parle maintenant quatre langues : choisis la tienne dans Réglages, ou partage-la avec un ami qui ne lit pas le français.'),
  icon: 'people',
} satisfies CatalogEntry;
