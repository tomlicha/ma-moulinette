import { tr } from '../../../shared/i18n/tr';
import { AUTH_COOKIE, TrainingPeaksAuthenticationError, TrainingPeaksHttpError } from './client.ts';

const LOGIN_URL = 'https://home.trainingpeaks.com/login';
const USER_AGENT = 'Mozilla/5.0 (compatible; MaMoulinette/1.0)';

const cookiePairs = (response: Response): string[] => {
  const headers = response.headers as Headers & { getSetCookie?: () => string[] };
  const single = response.headers.get('set-cookie');
  const raw = headers.getSetCookie?.() ?? (single ? [single] : []);
  return raw.map((line) => line.split(';')[0]!.trim()).filter(Boolean);
};

/**
 * Ouvre une session TrainingPeaks avec l'identifiant et le mot de passe de l'utilisateur et rend la valeur du cookie
 * `Production_tpAuth`. Formulaire de connexion de leur site, non documenté : ISOLÉ ICI pour être réécrit
 * dès qu'un test sur un vrai compte aura montré le flux exact (jeton anti-falsification, anti-robot…).
 */
export async function loginTrainingPeaks(username: string, password: string, f: typeof fetch = (input, init) => fetch(input, init)): Promise<string> {
  const page = await f(LOGIN_URL, { method: 'GET', redirect: 'manual', headers: { 'user-agent': USER_AGENT } });
  const jar = cookiePairs(page);
  const html = page.ok ? await page.text().catch(() => '') : '';
  const antiForgery = /name="__RequestVerificationToken"[^>]*value="([^"]+)"/.exec(html)?.[1];

  // Champs du formulaire réel (observé le 24/11/2026). Le jeton reCAPTCHA reste vide : TrainingPeaks l'accepte pour un refus d'identifiants ;
  // reste à voir s'il l'exige pour une connexion réussie.
  const form = new URLSearchParams({ Username: username, Password: password, CaptchaHidden: 'true', CaptchaToken: '', SelectedMfaMethod: '', Attempts: '' });
  if (antiForgery) form.set('__RequestVerificationToken', antiForgery);
  const response = await f(LOGIN_URL, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': USER_AGENT, ...(jar.length ? { Cookie: jar.join('; ') } : {}) },
    body: form.toString(),
  });

  const auth = cookiePairs(response).find((pair) => pair.startsWith(`${AUTH_COOKIE}=`));
  const value = auth?.slice(AUTH_COOKIE.length + 1);
  if (value) return value;
  if (response.status >= 500) throw new TrainingPeaksHttpError(tr('TrainingPeaks a répondu HTTP {status}.', { status: response.status }), response.status);
  const body = response.ok ? await response.text().catch(() => '') : '';
  if (/username or password you entered is incorrect/i.test(body)) throw new TrainingPeaksAuthenticationError(tr('Connexion TrainingPeaks refusée : identifiant ou mot de passe incorrect.'));
  throw new TrainingPeaksAuthenticationError(tr('Connexion TrainingPeaks refusée : compte Google ou Apple sans mot de passe, double authentification, ou connexion bloquée.'));
}
