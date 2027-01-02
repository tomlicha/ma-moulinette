import { LanguageChoice } from '../app/language-choice';
import { browserStore } from '../infra/storage/key-value-store';
import type { Lang } from '../shared/i18n/lang';
import { isInstalledApp } from '../ui/shared/app-shell';

export interface Language {
  choice: LanguageChoice;
  /** La page part à l'adresse d'une autre langue. */
  leaving: boolean;
  /** Pose la proposition de langue dans `host` ; sans rien à proposer, ne fait rien. */
  offerOn(host: HTMLElement): void;
}

/** La langue à l'arrivée (src/domain/language/arrival.ts), avant tout le reste. */
export function composeLanguage(): Language {
  const choice = new LanguageChoice({
    store: browserStore(),
    path: location.pathname,
    search: location.search,
    hash: location.hash,
    device: navigator.languages,
    installed: isInstalledApp(),
    go: (url) => location.replace(url),
  });
  const { leaving, offer } = choice.arrive();
  return {
    choice,
    leaving: !!leaving,
    offerOn(host) {
      if (!offer) return;
      // Chargée à part : seuls les appareils d'une autre langue la voient (budget du lancement).
      void import('../ui/shared/language-offer').then(({ showLanguageOffer }) =>
        showLanguageOffer(host, offer as Exclude<Lang, 'fr'>, { accept: () => choice.choose(offer), decline: () => choice.decline() }),
      );
    },
  };
}
