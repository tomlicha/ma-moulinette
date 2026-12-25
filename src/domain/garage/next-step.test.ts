import { describe, expect, it } from 'vitest';
import { nextStep, type Link, type StepInput } from './next-step';

const off: Link = { state: 'disconnected', waiting: false };
const on = (name?: string): Link => ({ state: 'connected', waiting: false, ...(name && { name }) });
const at = (over: Partial<StepInput> = {}): StepInput => ({ sport: 'bike', riding: false, trainer: off, treadmill: off, footpod: off, ...over });

describe('la prochaine étape, à vélo', () => {
  it('rien de branché : brancher', () => {
    expect(nextStep(at())).toEqual({ act: 'connect', button: 'Brancher', device: { label: 'Home trainer', value: 'À brancher', detail: 'en Bluetooth', ready: false } });
  });

  it('une connexion échouée se retente', () => {
    expect(nextStep(at({ trainer: { state: 'error', waiting: false } })).act).toBe('connect');
  });

  it('connexion en cours : attendre', () => {
    const s = nextStep(at({ trainer: { state: 'connecting', waiting: false, name: 'Kickr' } }));
    expect(s).toEqual({ act: 'wait', button: 'Connexion…', device: { label: 'Home trainer', value: 'Connexion…', detail: 'Kickr', ready: false } });
  });

  it('home trainer connu mais éteint : on peut toujours brancher', () => {
    const s = nextStep(at({ trainer: { state: 'connecting', waiting: true, name: 'Kickr' } }));
    expect(s).toEqual({ act: 'connect', button: 'Brancher', device: { label: 'Home trainer', value: 'À allumer', detail: 'Kickr', ready: false } });
  });

  it('branché : rouler, avec son nom', () => {
    expect(nextStep(at({ trainer: on('Kickr') }))).toEqual({ act: 'start', button: 'Rouler', device: { label: 'Home trainer', value: 'Connecté', detail: 'Kickr', ready: true } });
    expect(nextStep(at({ trainer: on() })).device.detail).toBe('prêt à rouler');
  });

  it('le tapis ne suffit pas à vélo', () => {
    expect(nextStep(at({ treadmill: on() })).act).toBe('connect');
  });

  it('sortie en cours : la reprendre, même trainer perdu', () => {
    expect(nextStep(at({ riding: true }))).toMatchObject({ act: 'resume', button: 'Reprendre', device: { ready: false } });
  });
});

describe('la prochaine étape, en course', () => {
  const run = (over: Partial<StepInput> = {}) => nextStep(at({ sport: 'run', ...over }));

  it('rien de branché : le tapis, ou un capteur de foulée', () => {
    expect(run()).toEqual({ act: 'connect', button: 'Brancher', device: { label: 'Tapis', value: 'À brancher', detail: 'ou capteur de foulée', ready: false } });
  });

  it('le home trainer ne suffit pas en course', () => {
    expect(run({ trainer: on() }).act).toBe('connect');
  });

  it('un capteur de foulée seul suffit, et la case le nomme', () => {
    expect(run({ footpod: on('Stryd') })).toEqual({ act: 'start', button: 'Courir', device: { label: 'Capteur de foulée', value: 'Connecté', detail: 'Stryd', ready: true } });
  });

  it('le tapis passe devant le capteur ; un appareil branché devant un autre qu’on cherche', () => {
    expect(run({ treadmill: on(), footpod: on() }).device).toMatchObject({ label: 'Tapis', detail: 'prêt à courir' });
    expect(run({ treadmill: { state: 'connecting', waiting: false }, footpod: on() })).toMatchObject({ act: 'start', device: { label: 'Capteur de foulée' } });
  });

  it('le capteur qu’on cherche fait attendre, le tapis éteint non', () => {
    expect(run({ treadmill: { state: 'connecting', waiting: true }, footpod: { state: 'connecting', waiting: false } })).toMatchObject({ act: 'wait', device: { label: 'Capteur de foulée' } });
  });
});
