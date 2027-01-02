/**
 * La langue dans laquelle le Worker répond : celle que la page annonce par cookie (src/infra/net/language.ts). Le Worker
 * traite plusieurs requêtes à la fois : la langue suit chacune, sans jamais être posée pour tout le monde.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import de from '../src/shared/i18n/de.json';
import en from '../src/shared/i18n/en.json';
import es from '../src/shared/i18n/es.json';
import { LANG_COOKIE, type Lang } from '../src/shared/i18n/lang.ts';
import { languageFrom, type Dictionary } from '../src/shared/i18n/tr.ts';

const DICTIONARIES: Partial<Record<Lang, Dictionary>> = { en, de, es };

const asked = new AsyncLocalStorage<{ lang: Lang; dict: Dictionary } | undefined>();
languageFrom(() => asked.getStore());

export function inRequestLanguage<T>(req: Request, answer: () => T): T {
  const lang = new RegExp(`(?:^|;\\s*)${LANG_COOKIE}=([a-z]+)`).exec(req.headers.get('cookie') ?? '')?.[1] as Lang | undefined;
  const dict = lang && DICTIONARIES[lang];
  return asked.run(dict ? { lang, dict } : undefined, answer);
}
