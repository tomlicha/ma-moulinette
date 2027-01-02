import { LANG_NAMES, LANGS, type Lang } from '../../shared/i18n/lang';

/** Réglages → Langue : la liste des langues, chacune dans ses mots. Une Vue : elle signale la langue choisie. */
export class LanguageSelectView {
  constructor(select: HTMLSelectElement, current: Lang, choose: (lang: Lang) => void) {
    select.replaceChildren(
      ...LANGS.map((lang) => {
        const option = document.createElement('option');
        option.value = lang;
        option.lang = lang;
        option.textContent = LANG_NAMES[lang];
        return option;
      }),
    );
    select.value = current;
    select.addEventListener('change', () => choose(select.value as Lang));
  }
}
