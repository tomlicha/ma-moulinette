import { describe, expect, it } from 'vitest';
import { DressGesture } from './dress-gesture';

describe('DressGesture : tourner le personnage, ou fermer d’un toucher', () => {
  it('glisser de 40 px le tourne de 40°, sans fermer', () => {
    const g = new DressGesture();
    g.press(1, 100, 100);
    expect(g.move(1, 120, 100)).toBe(20);
    expect(g.move(1, 140, 102)).toBe(20);
    expect(g.release(1, 140, 102, false)).toBeNull();
  });

  it('un toucher bref hors du personnage ferme', () => {
    const g = new DressGesture();
    g.press(1, 100, 100);
    expect(g.move(1, 102, 101)).toBe(0);
    expect(g.release(1, 102, 101, false)).toBe('close');
  });

  it('un toucher sur le personnage ne ferme pas', () => {
    const g = new DressGesture();
    g.press(1, 100, 100);
    expect(g.release(1, 100, 100, true)).toBeNull();
  });

  it('un second doigt est ignoré', () => {
    const g = new DressGesture();
    g.press(1, 100, 100);
    g.press(2, 300, 100);
    expect(g.move(2, 380, 100)).toBe(0);
    expect(g.release(2, 380, 100, false)).toBeNull();
    expect(g.release(1, 100, 100, false)).toBe('close');
  });
});
