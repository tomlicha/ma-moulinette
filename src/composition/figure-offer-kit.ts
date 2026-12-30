import { FigureOffer } from '../app/figure-offer';
import { figureOf, withFigure } from '../domain/progress/wardrobe/saved';
import { dismissFigureHint, fetchFigureHint } from '../infra/net/figure-hint';
import { FIGURES, type Figure } from '../shared/figure';
import type { User } from '../shared/protocol/user';
import { askFigure, mountFigureChoice } from '../ui/account/figure-choice';
import type { Wiring } from './wiring';

/**
 * La proposition de personnage d'après Strava, chargée à part après la connexion (budget du lancement) : dans la fenêtre
 * du nom pour un compte neuf, dans sa petite fenêtre pour un compte déjà ouvert (docs/design/compte.md).
 */
export async function offerFigure(w: Wiring, user: User): Promise<void> {
  await w.accountSettled; // le vestiaire du compte est descendu : un personnage déjà choisi ailleurs compte
  const hint = await fetchFigureHint();
  const offer = new FigureOffer({ save: (f) => w.wardrobe.save(withFigure(w.wardrobe.current(), f)), dismiss: () => dismissFigureHint() });
  const wardrobe = w.wardrobe.current();
  const place = offer.decide(user, wardrobe, hint);
  if (place === 'nothing') {
    if (hint === 'f') void dismissFigureHint().catch(() => {}); // déjà choisi au vestiaire : plus rien à proposer
    return;
  }
  /** Les deux portraits, dans la tenue du vestiaire, une fois le garage prêt (le garage d'abord). */
  const portraits = (set: (figure: Figure, url: string) => void) =>
    void w.garageGate.opened
      .then(async () => {
        const [{ riderPortrait }, { kitsOf }] = await Promise.all([import('../render/riders/rider-portrait'), import('../domain/progress/wardrobe/wardrobe')]);
        const kits = kitsOf(w.wardrobe.current(), w.ownJersey?.());
        for (const figure of FIGURES) set(figure, await riderPortrait(256, kits, 'bike', figure));
      })
      .catch(() => {}); // la pastille crème reste
  if (place === 'ask') {
    const ask = askFigure();
    portraits(ask.portrait);
    const figure = await ask.answer;
    if (figure) await offer.answer(figure);
    return;
  }
  const dialog = document.getElementById('name-dialog') as HTMLDialogElement | null;
  const host = dialog?.querySelector<HTMLElement>('#name-figure');
  if (!dialog || !host) return;
  const choice = mountFigureChoice(host, hint === 'f' ? 'f' : figureOf(wardrobe), hint === 'f');
  portraits(choice.portrait);
  const saved = () => {
    if (dialog.returnValue !== 'saved') return; // « Plus tard » : la question reste
    dialog.removeEventListener('close', saved);
    host.hidden = true;
    void offer.answer(choice.value);
  };
  dialog.addEventListener('close', saved);
}
