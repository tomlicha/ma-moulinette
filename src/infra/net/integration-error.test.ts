import { describe, expect, it } from 'vitest';
import { integrationError } from './integration-error';

describe('integrationError', () => {
  it('traduit les codes du serveur en phrases, avec le nom du service', () => {
    expect(integrationError('integration_not_configured', 503, 'TrainingPeaks').message).toBe('TrainingPeaks n’est pas encore activé sur ce serveur.');
    expect(integrationError('not_connected', 409, 'Final Surge').message).toBe('Final Surge n’est pas connecté.');
    expect(integrationError('not_signed_in', 401, 'TrainingPeaks').message).toMatch(/compte Ma Moulinette/);
  });

  it('laisse passer un message déjà rédigé par le serveur', () => {
    expect(integrationError('Connexion TrainingPeaks refusée : identifiant ou mot de passe incorrect.', 401, 'TrainingPeaks').message)
      .toBe('Connexion TrainingPeaks refusée : identifiant ou mot de passe incorrect.');
  });

  it('retombe sur le code HTTP quand le serveur ne dit rien', () => {
    expect(integrationError(undefined, 502, 'TrainingPeaks').message).toBe('TrainingPeaks : erreur HTTP 502.');
  });
});
