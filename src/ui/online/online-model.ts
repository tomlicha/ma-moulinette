import { tr, trn } from '../../shared/i18n/tr';
import { BALADE_NAME } from '../../domain/group/balade';
import { formatGap } from '../../render/riders/others-model';
import { ACTIVITY_LABEL } from '../../domain/progress/wardrobe/look';
import type { GroupSummary, OnlineRider } from '../../infra/net/group-protocol';

/** Les délais proposés pour créer une séance de groupe : le temps de se réunir. */
export const START_DELAYS: readonly { s: number; label: string }[] = [
  { s: 120, label: tr('dans 2 min') },
  { s: 300, label: tr('dans 5 min') },
  { s: 600, label: tr('dans 10 min') },
];

const pad = (n: number) => String(n).padStart(2, '0');

/** « 3:05 » au-delà d'une minute, « 45 s » en dessous ; « maintenant » une fois l'heure passée. */
export function countdownText(ms: number): string {
  if (ms <= 0) return tr('maintenant');
  const s = Math.ceil(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)}:${pad(s % 60)}` : `${s} s`;
}

/** Durée d'une séance : « 25 min », ou « 1 h 05 » au-delà d'une heure. */
export function durationText(s: number): string {
  const min = Math.max(1, Math.round(s / 60));
  return min >= 60 ? `${Math.floor(min / 60)} h ${pad(min % 60)}` : `${min} min`;
}

/** Ce qu'une liste de la création montre : ce qu'on y a pris, sinon le choix de l'accueil, sinon la première. */
export function createPick(values: readonly string[], picked: string | undefined, home: string): string {
  return [picked, home].find((v): v is string => v !== undefined && values.includes(v)) ?? values[0] ?? '';
}

const people = (n: number) => trn(n, '{n} coureur', '{n} coureurs');

/** La règle dite dans la salle d'attente : qui choisit la route (`leading` : moi ; `leader` : le créateur), ou celle d'une balade. */
export function lobbyRule(freeRide: boolean, leading: boolean, leader: string | undefined): string {
  if (freeRide) return tr('Chacun roule avec ses watts ; ceux de derrière sont aidés.');
  if (leading) return tr('Tu choisis la route à chaque carrefour ; les autres suivent. Le groupe roule à l’allure de son créateur.');
  return leader ? tr('{leader} choisit la route à chaque carrefour ; les autres suivent. Le groupe roule à l’allure de son créateur.', { leader }) : '';
}

/** La ligne d'un groupe dans la liste : séance, parcours, durée, départ, nombre de coureurs. */
export function groupLine(g: GroupSummary, serverNowMs: number, courseName: string): string {
  const wait = g.t0 - serverNowMs;
  const when = wait > 0 ? tr('départ dans {wait}', { wait: countdownText(wait) }) : tr('en cours depuis {n}', { n: durationText(-wait / 1000) });
  return `${g.freeRide ? BALADE_NAME : g.workoutName} · ${courseName} · ${durationText(g.durationS)} · ${when} · ${people(g.count)}`;
}

/** La pastille d'attente : « Départ 3:05 · 3 coureurs ». Toujours en minutes et secondes, pour que sa largeur ne saute pas. */
export function pillText(waitMs: number, count: number): string {
  const s = Math.max(0, Math.ceil(waitMs / 1000));
  return tr('Départ {n}:{n2} · {count}', { n: Math.floor(s / 60), n2: pad(s % 60), count: people(count) });
}

/** Les dernières secondes, montrées en grand ; « Partir maintenant » n'a plus d'effet. */
export const FINAL_COUNT_MS = 10_000;

/** Le grand décompte, de 10 à 1 ; `undefined` avant et après. */
export const finalCount = (waitMs: number): number | undefined => (waitMs > 0 && waitMs <= FINAL_COUNT_MS ? Math.ceil(waitMs / 1000) : undefined);

export const inviteText = (name: string, freeRide?: true): string => freeRide ? tr('{name} ouvre une balade', { name }) : tr('{name} ouvre une séance', { name });

/** Une invitation n'interrompt ni une séance ni un groupe. */
export const inviteAllowed = (s: { inGroup: boolean; workoutRunning: boolean }): boolean => !s.inGroup && !s.workoutRunning;

/** Pourquoi on ne peut pas rejoindre, selon qui l'on rejoint ; absent : on peut. */
export interface JoinBlocks {
  /** Un coureur en sortie. */
  rider?: string;
  /** Un groupe pas encore parti, ou en créer un. */
  group?: string;
  /** Un groupe déjà parti. */
  started?: string;
}

/** Ce qui empêche de rejoindre ce groupe maintenant : avant son départ, une sortie libre en cours ne gêne pas. */
export const joinBlock = (g: Pick<GroupSummary, 't0'>, serverNowMs: number, b: JoinBlocks): string | undefined => b.group ?? (g.t0 <= serverNowMs ? b.started : undefined);

/** Ce que dit la ligne d'un coureur de la liste « En ligne ». */
export const riderStatus = (r: Pick<OnlineRider, 'riding' | 'open' | 'activity'>): string => {
  const doing = r.activity ? ACTIVITY_LABEL[r.activity] : r.riding ? tr('en sortie') : tr('en ligne');
  return r.riding && !r.open ? tr('{doing} · amis seulement', { doing }) : doing;
};

/** Pourquoi un ami n'a pas pu être ajouté ou retiré. */
export function friendErrorText(reason: string): string {
  switch (reason) {
    case 'too-many':
      return tr('Tu as déjà 100 amis : retires-en un avant d’en ajouter.');
    case 'unknown':
      return tr('Ce coureur n’est plus disponible.');
    case 'signed-out':
      return tr('Connecte-toi avec Strava pour garder tes amis.');
    default:
      return tr('Impossible de joindre le serveur : réessaie dans un instant.');
  }
}

/** En-tête de la liste des coureurs : combien il y en a, et combien la liste ne montre pas. */
export function ridersTitle(shown: number, total: number): string {
  if (total === 0) return tr('En ligne');
  return total > shown ? tr('En ligne · {shown} sur {total}', { shown, total }) : tr('En ligne · {total}', { total });
}

/** « Séance de groupe · 6 coureurs » : la pastille de la sortie pendant la séance. */
export const groupPill = (count: number): string => tr('Séance de groupe · {count}', { count: people(count) });

/** La pastille pendant une balade : combien on est, mon écart au gros du groupe (négatif derrière) et l'aide reçue. */
export function baladeLine(count: number, gapM: number | undefined, help: number): string {
  const gap = gapM === undefined ? '' : ` · ${formatGap(gapM)}`;
  return `${tr('Balade · {count}', { count })}${gap}${help > 0 ? tr(' · Aide +{n} %', { n: Math.round(help * 100) }) : ''}`;
}

/** La phrase qui explique pourquoi on n'est plus dans le groupe ; vide quand c'est le coureur qui l'a voulu. */
export function leftText(reason: string, name: string): string {
  switch (reason) {
    case 'manual':
      return '';
    case 'self-stopped':
      return tr('Tu ne pédalais plus : tu as quitté le groupe.');
    case 'offline':
      return tr('Connexion perdue : tu as quitté le groupe.');
    case 'ended':
      return tr('La balade est finie : continue à ton rythme.');
    case 'over':
      return name ? tr('{name} est terminée.', { name }) : tr('Cette séance est terminée.');
    case 'full':
      return tr('Ce groupe est complet.');
    case 'unknown':
    case 'empty':
      return tr('Ce groupe n’existe plus.');
    case 'invalid':
      return tr('Cette séance n’a pas pu être créée.');
    case 'early':
      return tr('La salle ouvre 10 minutes avant le départ.');
    case 'cancelled':
      return tr('Ce rendez-vous est annulé.');
    case 'missed':
      return tr('Départ manqué : le trainer n’était pas prêt.');
    case 'run':
      return tr('Départ manqué : une course à pied était en cours.');
    default:
      return '';
  }
}

/**
 * Où dire en plus qu'on n'est plus dans le groupe, pour qu'on ne le perde pas sans le savoir : la Sortie et le panneau ouvert
 * le montrent déjà. Ailleurs, on ouvre le panneau ; une sortie ou une séance en cours (`busy`) n'est pas interrompue : un
 * message par-dessus l'écran.
 */
export const leftNoticePlace = (s: { text: string; onRideScreen: boolean; panelOpen: boolean; busy: boolean }): 'panel' | 'toast' | undefined =>
  !s.text || s.onRideScreen || s.panelOpen ? undefined : s.busy ? 'toast' : 'panel';
