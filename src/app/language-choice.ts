/** La langue de l'application sur cet appareil : où aller à l'arrivée, et le choix gardé (il ne suit pas le compte). */
import { isLang, onArrival, pathLanguage } from '../domain/language/arrival.ts';
import { addressOf, type Lang } from '../shared/i18n/lang.ts';
import type { KeyValueStore } from '../shared/util/key-value-store.ts';

const CHOSEN = 'mamoulinette.lang';
const DECLINED = 'mamoulinette.lang.declined';

export interface LanguageChoiceDeps {
  store: KeyValueStore;
  /** L'adresse en cours (`window.location`), lue au moment de partir : l'écran affiché a pu changer depuis l'arrivée. */
  at: { readonly pathname: string; readonly search: string; readonly hash: string };
  device: readonly string[];
  installed: boolean;
  go(url: string): void;
}

export class LanguageChoice {
  constructor(private readonly deps: LanguageChoiceDeps) {}

  /** La langue affichée : le choix fait sur cette page, sinon celle de l'adresse. */
  get current(): Lang {
    return this.chosen() ?? pathLanguage(this.deps.at.pathname);
  }

  /** `leaving` : la page part à une autre adresse, rien d'autre à faire ; `offer` : la langue à proposer. */
  arrive(): { leaving?: true; offer?: Lang } {
    const { store, at, device, installed } = this.deps;
    const decision = onArrival({ page: pathLanguage(at.pathname), chosen: this.chosen(), device, installed, declined: store.getItem(DECLINED) !== null });
    if (!decision) return {};
    if ('offer' in decision) return { offer: decision.offer };
    this.leave(decision.go);
    return { leaving: true };
  }

  choose(lang: Lang): void {
    this.deps.store.setItem(CHOSEN, lang);
    if (lang !== pathLanguage(this.deps.at.pathname)) this.leave(lang);
  }

  decline(): void {
    this.deps.store.setItem(DECLINED, '1');
  }

  private chosen(): Lang | undefined {
    const value = this.deps.store.getItem(CHOSEN);
    return isLang(value) ? value : undefined;
  }

  private leave(lang: Lang): void {
    this.deps.go(addressOf(lang) + this.deps.at.search + this.deps.at.hash);
  }
}
