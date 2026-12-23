import { describe, expect, it } from 'vitest';
import { offersSimulator } from './simulator-access';

const PROD = 'ma-moulinette-ride.moulinette-ride.workers.dev';

describe('trainer et tapis simulés', () => {
  it('en ligne, seul un compte de développement les garde', () => {
    expect(offersSimulator(false, PROD, { dev: true })).toBe(true);
    expect(offersSimulator(false, PROD, { dev: false })).toBe(false);
    expect(offersSimulator(false, PROD, {})).toBe(false);
    expect(offersSimulator(false, PROD)).toBe(false);
  });

  it('sur un aperçu de branche, sans compte : pour essayer sur son téléphone ce qui n’est pas encore en ligne', () => {
    expect(offersSimulator(false, `16ef6708-${PROD}`)).toBe(true);
    expect(offersSimulator(false, `claude-brave-cerf-cblvcs-${PROD}`)).toBe(true);
  });

  it('un autre domaine qui ressemble à celui des aperçus ne les ouvre pas', () => {
    expect(offersSimulator(false, `x-${PROD}.exemple.org`)).toBe(false);
    expect(offersSimulator(false, `x.${PROD}`)).toBe(false);
  });

  it('en développement, toujours', () => {
    expect(offersSimulator(true, 'localhost')).toBe(true);
  });
});
