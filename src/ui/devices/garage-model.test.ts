import { describe, expect, it } from 'vitest';
import { footpodChips, garageTitle, modeChips, poster, treadmillChips, type DeviceModel } from './garage-model';

const known = (name: string) => ({ id: 'x', name }) as DeviceModel['known'];
const model = (over: Partial<DeviceModel> = {}): DeviceModel => ({ state: 'disconnected', name: undefined, known: undefined, waiting: false, ...over });

describe('poster', () => {
  it('premier lancement : silhouette, « Aucun trainer », bouton de recherche', () => {
    expect(poster('trainer', model())).toEqual({
      look: 'empty',
      name: 'Aucun trainer',
      hint: 'Allume-le et pédale quelques tours pour le réveiller.',
      connectLabel: 'Chercher mon trainer',
    });
    expect(poster('hr', model())).toMatchObject({ look: 'empty', name: 'Aucun capteur', connectLabel: 'Chercher un capteur' });
  });

  it('branché : le nom de l’appareil, aucune consigne', () => {
    const p = poster('trainer', model({ state: 'connected', name: 'KICKR 81B5', known: known('KICKR 81B5') }));
    expect(p).toEqual({ look: 'live', name: 'KICKR 81B5', hint: '', connectLabel: 'Reconnecter' });
  });

  it('le trainer simulé, non mémorisé, garde son nom tant qu’il est branché', () => {
    expect(poster('trainer', model({ state: 'connected', name: 'Trainer simulé' }))).toMatchObject({ look: 'live', name: 'Trainer simulé' });
  });

  it('connu mais éteint : « il se reconnecte seul » seulement si la reconnexion le guette', () => {
    expect(poster('hr', model({ known: known('TICKR 4A1C'), waiting: true }))).toMatchObject({
      look: 'known',
      name: 'TICKR 4A1C',
      hint: 'Mets ta ceinture ou allume ta montre : il se reconnecte seul.',
      connectLabel: 'Reconnecter',
    });
    expect(poster('trainer', model({ known: known('KICKR 81B5') })).hint).toBe('Allume-le, puis touche « Reconnecter ».');
    // Guetté au lancement, il est « en connexion » : c'est l'attente qui se dit.
    expect(poster('trainer', model({ state: 'connecting', known: known('KICKR 81B5'), waiting: true })).hint).toMatch(/se reconnecte seul/);
  });

  it('connexion et erreur se disent dans la consigne', () => {
    expect(poster('trainer', model({ state: 'connecting', known: known('KICKR') })).hint).toBe('Connexion en cours…');
    expect(poster('trainer', model({ state: 'error', known: known('KICKR') })).hint).toMatch(/échoué/);
  });
});

describe('garageTitle', () => {
  it('vide tant que rien n’est connu ni branché', () => {
    const empty = poster('trainer', model());
    expect(garageTitle(empty, poster('hr', model())).title).toBe('Ton garage est vide');
    expect(garageTitle(empty, poster('hr', model({ known: known('TICKR') })))).toEqual({ kicker: 'Appareils', title: 'Ton garage' });
  });
});

describe('modeChips', () => {
  it('ERG et SIM, ou la lecture seule', () => {
    expect(modeChips(undefined)).toEqual([]);
    expect(modeChips({ targetPower: true, simulation: true })).toEqual(['ERG', 'SIM']);
    expect(modeChips({ targetPower: false, simulation: false })).toEqual(['Lecture seule']);
  });
});

describe('cardio relayé par le trainer', () => {
  const relayed = { state: 'disconnected', name: undefined, known: undefined, waiting: false, relayed: true } as const;

  it('remplit l’affiche du capteur', () => {
    expect(poster('hr', relayed)).toMatchObject({ look: 'live', name: 'Cardio du trainer', connectLabel: 'Chercher un capteur' });
  });

  it('s’efface devant un capteur branché', () => {
    expect(poster('hr', { ...relayed, state: 'connected', name: 'TICKR' }).name).toBe('TICKR');
  });
});

describe('course à pied', () => {
  it('tapis et capteur de foulée : silhouette, consigne, bouton de recherche', () => {
    expect(poster('treadmill', model())).toMatchObject({ look: 'empty', name: 'Aucun tapis', connectLabel: 'Chercher mon tapis' });
    expect(poster('footpod', model())).toMatchObject({ look: 'empty', name: 'Aucun capteur', connectLabel: 'Chercher un capteur' });
    expect(poster('footpod', model()).hint).toMatch(/Stryd/);
  });

  it('connus et éteints : « il se reconnecte seul » ; branché : le nom', () => {
    expect(poster('treadmill', model({ known: known('WalkingPad R2'), waiting: true }))).toMatchObject({ look: 'known', hint: 'Allume ton tapis : il se reconnecte seul.', connectLabel: 'Reconnecter' });
    expect(poster('footpod', model({ state: 'connected', name: 'Stryd', known: known('Stryd') }))).toMatchObject({ look: 'live', name: 'Stryd', hint: '' });
  });

  it('le titre ne regarde que les affiches montrées', () => {
    const emptyMill = poster('treadmill', model());
    const emptyPod = poster('footpod', model());
    expect(garageTitle(emptyMill, emptyPod, poster('hr', model())).title).toBe('Ton garage est vide');
    expect(garageTitle(emptyMill, poster('footpod', model({ known: known('Stryd') }))).title).toBe('Ton garage');
  });

  it('pastilles : protocole et inclinaison du tapis, puissance du capteur', () => {
    expect(treadmillChips(undefined)).toEqual([]);
    expect(treadmillChips({ protocol: 'ftms', incline: true, inclineControl: true })).toEqual(['FTMS', 'Inclinaison pilotable']);
    expect(treadmillChips({ protocol: 'walkingpad', incline: false, inclineControl: false })).toEqual(['WalkingPad']);
    expect(treadmillChips({ incline: true, inclineControl: false })).toEqual(['Inclinaison']);
    expect(footpodChips(true)).toEqual(['Puissance']);
    expect(footpodChips(false)).toEqual([]);
  });
});
