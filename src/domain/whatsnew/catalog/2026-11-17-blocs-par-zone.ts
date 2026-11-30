import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Blocs « Par zone »',
  text: "Dans l'éditeur, un bloc simple et un bloc d'intervalles pour chaque zone de puissance.",
  icon: 'layers',
  target: { view: 'seances', label: "Ouvrir l'éditeur" },
} satisfies CatalogEntry;
