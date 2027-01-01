/**
 * Le trajet de l'ordinateur du garage (docs/design/ordinateur.md), sans DOM à dessiner : d'où viennent les séances, où
 * elles repartent, ce qui est relié. L'état se lit dans le compte posé sur l'ordinateur (ui/account/account-chip.ts),
 * dont les lignes suivent déjà les services (ui/account/connection-rows.ts).
 */
import { tr, trn } from '../../shared/i18n/tr';

export type ServiceId = 'strava' | 'intervals' | 'trainingpeaks' | 'final-surge' | 'nolio' | 'garmin';
export type Side = 'from' | 'to';
/** `unknown` : le service n'a pas encore répondu ; `locked` : il faut d'abord un compte. */
export type LinkState = 'on' | 'off' | 'unknown' | 'locked';

export interface JourneyCard {
  id: ServiceId;
  side: Side;
  name: string;
  note: string;
  state: LinkState;
}

export interface Journey {
  account: 'in' | 'out' | 'unavailable';
  rider: string;
  /** L'état de la route en direct, à côté du nom. */
  road: { text: string; tone: string } | null;
  cards: JourneyCard[];
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const NAMES: Record<ServiceId, string> = {
  strava: 'Strava',
  intervals: 'intervals.icu',
  trainingpeaks: 'TrainingPeaks',
  'final-surge': 'Final Surge',
  nolio: 'Nolio',
  garmin: 'Garmin Connect',
};

/** Les cartes, dans l'ordre où elles s'affichent, avec ce que chacune apporte de son côté. */
export const CARDS: readonly { side: Side; id: ServiceId; name: string; note: string }[] = (
  [
    ['from', 'intervals', tr('14 prochains jours')],
    ['from', 'trainingpeaks', tr('séances, résultat renvoyé')],
    ['from', 'final-surge', tr('séances, résultat renvoyé')],
    ['from', 'nolio', tr('14 prochains jours')],
    ['to', 'strava', tr('tes sorties')],
    ['to', 'intervals', tr('sorties et séances')],
    ['to', 'garmin', tr('séances sur ta montre')],
    ['to', 'nolio', tr('sorties et séances')],
  ] as const
).map(([side, id, note]) => ({ side, id, name: NAMES[id], note }));

/** La ligne du menu dit « X connecté », « Connecter X » ou le nom seul tant que le service n'a pas répondu. */
function stateOf(label: string): LinkState {
  if (/connecté$/i.test(label)) return 'on';
  return /^Connecter/i.test(label) ? 'off' : 'unknown';
}

export function readJourney(account: ParentNode): Journey {
  const rider = account.querySelector('.account-who b')?.textContent?.trim() ?? '';
  if (!rider) {
    const out = !!account.querySelector('.account-out');
    return {
      account: out ? 'out' : 'unavailable',
      rider: '',
      road: null,
      cards: out ? CARDS.map((c) => ({ ...c, state: 'locked' as const })) : [],
    };
  }
  const status = account.querySelector<HTMLElement>('.account-status');
  const text = status?.textContent?.split('·')[0]?.trim() ?? '';
  const cards = CARDS.flatMap((c) => {
    const row = account.querySelector<HTMLElement>(`.account-menu-${c.id}`);
    // Cachée en attendant sa réponse, la ligne a sa carte (nom seul) ; sans clés sur le serveur, non.
    if (!row || row.hasAttribute('data-unconfigured')) return [];
    return [{ ...c, state: stateOf(row.textContent?.trim() ?? '') }];
  });
  const road = text ? { text: text[0]!.toLowerCase() + text.slice(1), tone: status!.dataset.tone ?? 'off' } : null;
  return { account: 'in', rider, road, cards };
}

/** Sous la roue : combien de services sont reliés ; sans carnet d'entraînement, on le propose. */
export function caption(j: Journey): string {
  const linked = new Set(j.cards.filter((c) => c.state === 'on').map((c) => c.id));
  if (![...linked].some((id) => id !== 'strava')) return tr('Relie ton carnet d’entraînement');
  return trn(linked.size, '{n} service relié', '{n} services reliés');
}

export function cardLabel(card: JourneyCard): string {
  switch (card.state) {
    case 'on':
      return tr('Gérer {name}, compte connecté', { name: card.name });
    case 'off':
      return tr('Relier {name}', { name: card.name });
    case 'locked':
      return tr('{name}, après Strava', { name: card.name });
    default:
      return card.name;
  }
}

/** La courbe d'une carte reliée : des séances vers le centre à gauche, du centre vers la carte à droite (`tip` : son arrivée). */
export function linkPath(side: Side, card: Rect, hub: Rect): { d: string; tip: { x: number; y: number } } {
  const middle = (r: Rect) => r.y + r.h / 2;
  const [x1, y1, x2, y2] =
    side === 'from'
      ? [card.x + card.w, middle(card), hub.x, middle(hub)]
      : [hub.x + hub.w, middle(hub), card.x, middle(card)];
  const c = (x1 + x2) / 2;
  return { d: `M${x1} ${y1} C${c} ${y1} ${c} ${y2} ${x2} ${y2}`, tip: { x: x2, y: y2 } };
}

/** La couleur de chaque service, pour l'écran en miniature du garage (render/garage/garage-textures.ts). */
const COLORS: Record<ServiceId, string> = {
  strava: '#FC5200',
  intervals: '#1d4ed8',
  trainingpeaks: '#0A5DA6',
  'final-surge': '#b91c1c',
  nolio: '#1E64E6',
  garmin: '#1A7FC1',
};

/** Le trajet réduit à ses pastilles : une par carte, allumée si le service est relié. */
export function miniScreen(j: Journey): { from: { color: string; on: boolean }[]; to: { color: string; on: boolean }[] } {
  const side = (s: Side) => j.cards.filter((c) => c.side === s).map((c) => ({ color: COLORS[c.id], on: c.state === 'on' }));
  return { from: side('from'), to: side('to') };
}

/** L'écran de l'ordinateur est dessiné à 1000 × 606 (garage-journey.css) et mis à l'échelle de la dalle vue de près ; trop
 *  petite (les cibles passeraient sous 44 px), il s'affiche en plein. */
export function screenFit(w: number, h: number): { scale: number; flat: boolean } {
  const scale = Math.min(w / 1000, h / 606);
  return { scale, flat: scale < 0.9 };
}
