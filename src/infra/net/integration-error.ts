/** Les routes d'intégration répondent par un code (`{ error: 'not_connected' }`) ; le cycliste lit une phrase. Un message déjà rédigé par le serveur passe tel quel. */
const MESSAGES: Record<string, (service: string) => string> = {
  integration_not_configured: (service) => `${service} n’est pas encore activé sur ce serveur.`,
  not_signed_in: () => 'Connecte-toi d’abord à ton compte Ma Moulinette.',
  not_connected: (service) => `${service} n’est pas connecté.`,
  invalid_credentials: () => 'Renseigne ton identifiant et ton mot de passe.',
  intervals_authentication_failed: () => 'intervals.icu a refusé l’accès : reconnecte ton compte depuis le menu du compte.',
  intervals_rate_limited: () => 'intervals.icu limite le nombre de requêtes : réessaie dans un instant.',
  intervals_rejected: () => 'intervals.icu a refusé cette demande.',
  intervals_unavailable: () => 'intervals.icu ne répond pas : réessaie dans un instant.',
  nolio_authentication_failed: () => 'Nolio a refusé l’accès : reconnecte ton compte depuis le menu du compte.',
  nolio_rate_limited: () => 'Nolio limite le nombre de requêtes : réessaie dans un instant.',
  nolio_rejected: () => 'Nolio a refusé cette demande.',
  nolio_unavailable: () => 'Nolio ne répond pas : réessaie dans un instant.',
  garmin_permission: () => 'Tu n’as pas autorisé l’import de séances dans Garmin Connect : reconnecte ton compte et laisse cette autorisation cochée.',
  garmin_reconnect: () => 'La connexion à Garmin Connect a expiré : reconnecte ton compte.',
  garmin_rate_limited: () => 'Garmin limite le nombre d’envois par jour : réessaie demain.',
  garmin_rejected: () => 'Garmin Connect a refusé cette séance.',
  garmin_unavailable: () => 'Garmin Connect ne répond pas : réessaie dans un instant.',
  garmin_unexpected: () => 'Garmin Connect a répondu de façon inattendue : réessaie dans un instant.',
  invalid_workout: () => 'Cette séance ne peut pas être envoyée telle quelle.',
  invalid_date: () => 'Cette date n’est pas valide.',
  invalid_activity: (service) => `${service} : la sortie à envoyer est illisible.`,
  activity_too_large: (service) => `${service} : la sortie est trop lourde pour être envoyée.`,
};

export function integrationError(code: string | undefined, status: number, service: string): Error {
  if (!code) return new Error(`${service} : erreur HTTP ${status}.`);
  // Les autres codes (refus de session, requête interdite…) sont des cas rares : le code lui-même est montré.
  return new Error(MESSAGES[code]?.(service) ?? (/_authentication_failed$/.test(code) ? `${service} a refusé la connexion : reconnecte ton compte.` : code));
}
