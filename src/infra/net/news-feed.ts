/** Attente au plus du catalogue publié : au-delà, l'invitation à mettre à jour s'ouvre sans lui. */
const TIMEOUT_MS = 3000;

/**
 * Le catalogue des nouveautés de la version en ligne (`/nouveautes.json`, tools/news/). L'adresse change à chaque appel :
 * elle ne correspond à aucun fichier gardé par le service worker de l'ancienne version, la réponse vient donc du réseau.
 * `undefined` : hors ligne, trop lent, absent ou illisible.
 */
export async function fetchPublishedNews(fetcher: typeof fetch, now: number, timeoutMs = TIMEOUT_MS): Promise<unknown> {
  try {
    const response = await fetcher(`/nouveautes.json?t=${now}`, { cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
    return response.ok ? await response.json() : undefined;
  } catch {
    return undefined;
  }
}
