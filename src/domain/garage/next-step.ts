/**
 * La barre du garage (docs/superpowers/specs/2026-12-25-garage-et-menu-design.md) : l'appareil du sport choisi, et ce que
 * fera le grand bouton. Sans écran ni Bluetooth : se teste seul.
 */

import { tr } from '../../shared/i18n/tr';

/** Un appareil : `waiting`, on le connaît mais il ne répond pas (éteint, trop loin), sans limite de durée. */
export interface Link {
  state: 'disconnected' | 'connecting' | 'connected' | 'error';
  waiting: boolean;
  name?: string | undefined;
}

export interface StepInput {
  sport: 'bike' | 'run';
  /** Une sortie ou une course tourne déjà. */
  riding: boolean;
  trainer: Link;
  treadmill: Link;
  footpod: Link;
}

export interface NextStep {
  act: 'connect' | 'wait' | 'start' | 'resume';
  button: string;
  device: { label: string; value: string; detail: string; ready: boolean };
}

/** Du plus avancé au moins avancé : branché, en cours, éteint, absent. */
const rank = (l: Link) => (l.state === 'connected' ? 0 : l.state !== 'connecting' ? 3 : l.waiting ? 2 : 1);

export function nextStep(i: StepInput): NextStep {
  const run = i.sport === 'run';
  const links: [string, Link][] = run ? [[tr('Tapis'), i.treadmill], [tr('Capteur de foulée'), i.footpod]] : [[tr('Home trainer'), i.trainer]];
  // Le tri est stable : à égalité, le tapis d'abord.
  const [label, link] = links.sort((a, b) => rank(a[1]) - rank(b[1]))[0]!;
  const at = rank(link);
  const ready = at === 0;
  const device = {
    label,
    value: [tr('Connecté'), tr('Connexion…'), tr('À allumer'), tr('À brancher')][at]!,
    detail: (at < 3 && link.name) || [run ? tr('prêt à courir') : tr('prêt à rouler'), tr('un instant'), tr('il ne répond pas'), run ? tr('ou capteur de foulée') : tr('en Bluetooth')][at]!,
    ready,
  };
  if (i.riding) return { act: 'resume', button: tr('Reprendre'), device };
  if (ready) return { act: 'start', button: run ? tr('Courir') : tr('Rouler'), device };
  return at === 1 ? { act: 'wait', button: tr('Connexion…'), device } : { act: 'connect', button: tr('Brancher'), device };
}
