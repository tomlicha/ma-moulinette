import { describe, expect, it } from 'vitest';
import { meterCard } from './meter-card-model';

const none = { asksSide: false, zeroing: { step: 'none' as const } };

describe('carte du capteur sur la route', () => {
  it('rien à dire : pas de carte', () => {
    expect(meterCard(none)).toBeUndefined();
  });

  it('demande le côté avant de proposer le zéro', () => {
    expect(meterCard({ asksSide: true, zeroing: { step: 'invite' } })).toEqual({
      title: 'Quelle jambe mesure ton capteur ?',
      text: 'Il n’envoie pas l’équilibre : dis-le pour le voir.',
      sides: true,
      later: 'Plus tard',
    });
  });

  it('propose le zéro, puis en rend compte', () => {
    expect(meterCard({ ...none, zeroing: { step: 'invite' } })).toMatchObject({ title: 'Étalonne ton capteur de puissance', go: 'Étalonner', later: 'Plus tard' });
    expect(meterCard({ ...none, zeroing: { step: 'running' } })).toEqual({ title: 'Étalonnage en cours…', text: 'Ne touche pas au vélo.' });
    expect(meterCard({ ...none, zeroing: { step: 'done' } })).toEqual({ title: 'Capteur étalonné', text: 'Tu peux pédaler.', later: 'OK' });
    expect(meterCard({ ...none, zeroing: { step: 'failed', message: 'pas de réponse' } })).toMatchObject({ text: 'pas de réponse.', go: 'Réessayer' });
  });
});
