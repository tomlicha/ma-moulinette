/** Les routes d'intégration répondent par un code (`{ error: 'not_connected' }`) ; le cycliste lit une phrase. Un message déjà rédigé par le serveur passe tel quel. */
import { tr } from '../../shared/i18n/tr';

const MESSAGES: Record<string, (service: string) => string> = {
  integration_not_configured: (service) => tr('{service} n’est pas encore activé sur ce serveur.', { service }),
  not_signed_in: () => tr('Connecte-toi d’abord à ton compte Ma Moulinette.'),
  not_connected: (service) => tr('{service} n’est pas connecté.', { service }),
  invalid_credentials: () => tr('Renseigne ton identifiant et ton mot de passe.'),
  intervals_authentication_failed: () => tr('intervals.icu a refusé l’accès : reconnecte ton compte depuis le menu du compte.'),
  intervals_rate_limited: () => tr('intervals.icu limite le nombre de requêtes : réessaie dans un instant.'),
  intervals_rejected: () => tr('intervals.icu a refusé cette demande.'),
  intervals_unavailable: () => tr('intervals.icu ne répond pas : réessaie dans un instant.'),
  nolio_authentication_failed: () => tr('Nolio a refusé l’accès : reconnecte ton compte depuis le menu du compte.'),
  nolio_rate_limited: () => tr('Nolio limite le nombre de requêtes : réessaie dans un instant.'),
  nolio_rejected: () => tr('Nolio a refusé cette demande.'),
  nolio_unavailable: () => tr('Nolio ne répond pas : réessaie dans un instant.'),
  garmin_permission: () => tr('Tu n’as pas autorisé l’import de séances dans Garmin Connect : reconnecte ton compte et laisse cette autorisation cochée.'),
  garmin_reconnect: () => tr('La connexion à Garmin Connect a expiré : reconnecte ton compte.'),
  garmin_rate_limited: () => tr('Garmin limite le nombre d’envois par jour : réessaie demain.'),
  garmin_rejected: () => tr('Garmin Connect a refusé cette séance.'),
  garmin_unavailable: () => tr('Garmin Connect ne répond pas : réessaie dans un instant.'),
  garmin_unexpected: () => tr('Garmin Connect a répondu de façon inattendue : réessaie dans un instant.'),
  invalid_workout: () => tr('Cette séance ne peut pas être envoyée telle quelle.'),
  invalid_date: () => tr('Cette date n’est pas valide.'),
  invalid_activity: (service) => tr('{service} : la sortie à envoyer est illisible.', { service }),
  activity_too_large: (service) => tr('{service} : la sortie est trop lourde pour être envoyée.', { service }),
};

export function integrationError(code: string | undefined, status: number, service: string): Error {
  if (!code) return new Error(tr('{service} : erreur HTTP {status}.', { service, status }));
  // Les autres codes (refus de session, requête interdite…) sont des cas rares : le code lui-même est montré.
  return new Error(MESSAGES[code]?.(service) ?? (/_authentication_failed$/.test(code) ? tr('{service} a refusé la connexion : reconnecte ton compte.', { service }) : code));
}
