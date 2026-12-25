import { describe, expect, it } from 'vitest';
import { gearOf, installedItems, sportObject } from './devices';

const none = { trainer: 'disconnected', hr: 'disconnected', treadmill: 'disconnected', footpod: 'disconnected' } as const;

describe('les appareils dans le garage', () => {
  it('vélo et chaussures ne comptent que connectés ; ceinture et capteur dès qu’on les connaît', () => {
    expect(installedItems(none, () => true)).toEqual({ trainer: false, hr: true, treadmill: false, footpod: true });
    expect(installedItems({ ...none, trainer: 'connected', treadmill: 'connecting' }, () => false)).toEqual({ trainer: true, hr: false, treadmill: false, footpod: false });
  });

  it('le vélo et les chaussures ouvrent leur matériel, ou disent quoi brancher', () => {
    expect(sportObject('bike', false)).toEqual({ label: 'Le vélo : home trainer à brancher', tag: 'Home trainer' });
    expect(sportObject('bike', true)).toEqual({ label: 'Le vélo : ton matériel', tag: 'Home trainer' });
    expect(sportObject('shoes', true)).toEqual({ label: 'Les chaussures : ton matériel', tag: 'Tapis' });
    expect(sportObject('shoes', false)).toEqual({ label: 'Les chaussures : tapis à brancher', tag: 'Tapis' });
  });

  it('le matériel du vélo et celui de la course', () => {
    expect(gearOf('bike')).toEqual(['trainer', 'hr']);
    expect(gearOf('run')).toEqual(['treadmill', 'footpod', 'hr']);
  });
});
