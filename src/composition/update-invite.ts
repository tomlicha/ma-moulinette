import type { AppUpdater } from '../app/app-updater';
import { IncomingNews } from '../app/incoming-news';
import { UpdateInvite } from '../app/update-invite';
import { WHATS_NEW } from '../domain/whatsnew/entries';
import { localizeNews } from '../domain/whatsnew/localize';
import { fetchPublishedNews } from '../infra/net/news-feed';
import { language } from '../shared/i18n/tr';
import { byId as $ } from '../ui/shared/dom';
import { setupUpdateInviteView } from '../ui/shared/update-invite-view';
import type { Wiring } from './wiring';

/**
 * L'invitation à mettre à jour, avec les nouveautés de la version qui attend. Chargée à la demande par `update.ts` (budget
 * du lancement) : seulement quand une version attend, donc une seule fois.
 */
export async function composeUpdateInvite(w: Wiring, updater: AppUpdater): Promise<void> {
  const news = new IncomingNews({
    published: () => fetchPublishedNews(fetch.bind(globalThis), Date.now()),
    known: localizeNews(WHATS_NEW, language()),
    lang: language(),
    marks: w.whatsNewMarks,
    now: Date.now,
  });
  const dialog = $<HTMLDialogElement>('update-invite');
  const view = setupUpdateInviteView(dialog, {
    onApply: () => {
      news.accept();
      updater.apply();
    },
    onLater: () => prompt.postpone(),
  });
  view.setNews(await news.load());
  const prompt = new UpdateInvite({
    state: () => updater.state,
    canInterrupt: () =>
      w.router.current() === 'accueil' &&
      !w.rideSession.active &&
      !w.runActive() &&
      !document.querySelector('dialog[open], #rotate-hint:not([hidden]), #install-hint:not([hidden])'),
    view,
  });
  updater.on('change', () => prompt.refresh());
  addEventListener('hashchange', () => (w.router.current() === 'accueil' ? prompt.refresh() : prompt.leave()));
  w.rideSession.on('stopped', () => prompt.refresh());
  // `close` ne remonte pas : écouté à la capture. La fenêtre qui vient de se fermer a pu en ouvrir une autre, d'où l'attente.
  document.addEventListener('close', (e) => void (e.target !== dialog && setTimeout(() => prompt.refresh())), true);
  prompt.refresh();
}
