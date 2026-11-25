/** Les routes d'intégration répondent par un code (`{ error: 'not_connected' }`) ; le cycliste lit une phrase. Un message déjà rédigé par le serveur passe tel quel. */
const MESSAGES: Record<string, (service: string) => string> = {
  integration_not_configured: (service) => `${service} n’est pas encore activé sur ce serveur.`,
  not_signed_in: () => 'Connecte-toi d’abord à ton compte Ma Moulinette.',
  not_connected: (service) => `${service} n’est pas connecté.`,
  invalid_credentials: () => 'Renseigne ton identifiant et ton mot de passe.',
  invalid_activity: (service) => `${service} : la sortie à envoyer est illisible.`,
  activity_too_large: (service) => `${service} : la sortie est trop lourde pour être envoyée.`,
};

export function integrationError(code: string | undefined, status: number, service: string): Error {
  if (!code) return new Error(`${service} : erreur HTTP ${status}.`);
  // Les autres codes (refus de session, requête interdite…) sont des cas rares : le code lui-même est montré.
  return new Error(MESSAGES[code]?.(service) ?? (/_authentication_failed$/.test(code) ? `${service} a refusé la connexion : reconnecte ton compte.` : code));
}
