import { describe, expect, it } from 'vitest';
import { installedItems, sportObject } from './devices';

const none = { trainer: 'disconnected', hr: 'disconnected', treadmill: 'disconnected', footpod: 'disconnected' } as const;

describe('les appareils dans le garage', () => {
  it('vélo et chaussures ne comptent que connectés ; ceinture et capteur dès qu’on les connaît', () => {
    expect(installedItems(none, () => true)).toEqual({ trainer: false, hr: true, treadmill: false, footpod: true });
    expect(installedItems({ ...none, trainer: 'connected', treadmill: 'connecting' }, () => false)).toEqual({ trainer: true, hr: false, treadmill: false, footpod: false });
  });

  it('dit quoi brancher, ou quel sport est choisi', () => {
    expect(sportObject('bike', false, false)).toEqual({ label: 'Le vélo : à brancher', tag: 'À brancher', pinned: true });
    expect(sportObject('bike', true, false)).toEqual({ label: 'Le vélo : choisi pour la sortie', tag: 'Vélo', pinned: false });
    expect(sportObject('bike', true, true).label).toBe('Le vélo : rouler à vélo');
    expect(sportObject('shoes', true, true).label).toBe('Les chaussures : choisies pour courir');
    expect(sportObject('shoes', true, false)).toEqual({ label: 'Les chaussures : courir', tag: 'Course', pinned: false });
    expect(sportObject('shoes', false, true).label).toBe('Les chaussures : à brancher');
  });
});
