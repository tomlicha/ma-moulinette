import { describe, expect, it } from 'vitest';
import { gearPanel } from './garage-gear-view';

describe('le panneau du matériel', () => {
  it('au vélo : le home trainer et la ceinture cardio', () => {
    expect(gearPanel('bike')).toEqual({ kicker: 'À vélo', title: 'Ton home trainer', items: ['trainer', 'hr'] });
  });

  it('aux chaussures : le tapis, le capteur de foulée et la ceinture cardio', () => {
    expect(gearPanel('run')).toEqual({ kicker: 'En course', title: 'Ton tapis', items: ['treadmill', 'footpod', 'hr'] });
  });
});
