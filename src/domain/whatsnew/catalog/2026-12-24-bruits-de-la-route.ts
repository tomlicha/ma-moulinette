import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Entends la route',
  text: 'Le pneu change de voix avec ta vitesse et le sol, l’air monte dans les descentes, et tu entends un coureur arriver avant qu’il te double. Assez discret pour garder ta musique ; volume dans le menu de la sortie.',
  icon: 'route',
  target: { view: 'sortie', label: 'Ouvrir la sortie' },
} satisfies CatalogEntry;
