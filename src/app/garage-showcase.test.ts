import { describe, expect, it } from 'vitest';
import type { ChallengeState } from '../domain/progress/challenges/challenges';
import { GarageShowcase, type ShowcaseState } from './garage-showcase';

const st = (id: string, over: Partial<ChallengeState> = {}) => ({ challenge: { id }, value: 0, done: false, hinted: false, ...over }) as ChallengeState;

function rig(initial: ChallengeState[] = [st('a', { done: true }), st('b', { hinted: true }), st('c'), st('d')]) {
  let states = initial;
  const calls: string[] = [];
  let shown: ShowcaseState | undefined;
  const s = new GarageShowcase({
    states: () => states,
    stage: { visit: (spot) => calls.push(`visit ${spot}`), leave: () => calls.push('leave') },
    view: { setFocus: (f) => calls.push(`focus ${f}`), highlight: (i) => calls.push(`highlight ${i}`) },
    panel: {
      show: (x) => {
        shown = x;
        calls.push(`show ${x.selected}`);
      },
      hide: () => calls.push('hide'),
    },
  });
  return { s, calls, shown: () => shown!, set: (next: ChallengeState[]) => (states = next), clear: () => (calls.length = 0) };
}

describe('GarageShowcase', () => {
  it('ouvrir : il va à côté de la vitrine (hors du cadre), la caméra monte à la vitrine, la place choisie s’éclaire, le panneau s’ouvre', () => {
    const r = rig();
    r.s.open();
    expect(r.s.isOpen).toBe(true);
    expect(r.calls).toEqual(['visit showcase', 'focus showcase', 'highlight 1', 'show 1']);
    expect(r.shown().states.map((x) => x.challenge.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('sans défi à mi-chemin : la première place', () => {
    const r = rig([st('a'), st('b')]);
    r.s.open();
    expect(r.shown().selected).toBe(0);
  });

  it('ouvrir sur un défi : sa place ; déjà ouverte, elle va à ce défi sans repartir', () => {
    const r = rig();
    r.s.open('c');
    expect(r.shown().selected).toBe(2);
    r.clear();
    r.s.open('d');
    expect(r.calls).toEqual(['highlight 3', 'show 3']);
  });

  it('toucher une place : elle s’éclaire, le panneau la montre ; hors de la vitrine, rien', () => {
    const r = rig();
    r.s.open();
    r.clear();
    r.s.select(3);
    expect(r.calls).toEqual(['highlight 3', 'show 3']);
    r.clear();
    r.s.select(9);
    expect(r.calls).toEqual([]);
  });

  it('flèches : la place voisine', () => {
    const r = rig();
    r.s.open();
    r.s.step('ArrowRight');
    expect(r.shown().selected).toBe(2);
    r.s.step('ArrowLeft');
    r.s.step('ArrowLeft');
    r.s.step('ArrowLeft');
    expect(r.shown().selected).toBe(0);
  });

  it('le carnet change vitrine ouverte : le même défi reste choisi, le panneau suit', () => {
    const r = rig();
    r.s.open('c');
    r.set([st('z'), st('a', { done: true }), st('b'), st('c', { done: true }), st('d')]);
    r.clear();
    r.s.refresh();
    expect(r.calls).toEqual(['highlight 3', 'show 3']);
    expect(r.shown().states).toHaveLength(5);
  });

  it('le défi choisi disparaît du carnet : la place la plus proche', () => {
    const r = rig();
    r.s.open('d');
    r.set([st('a'), st('b')]);
    r.s.refresh();
    expect(r.shown().selected).toBe(1);
  });

  it('fermer : plus rien d’éclairé, caméra au garage, il revient, panneau caché ; deux fois sans effet', () => {
    const r = rig();
    r.s.open();
    r.clear();
    r.s.close();
    expect(r.s.isOpen).toBe(false);
    expect(r.calls).toEqual(['highlight undefined', 'focus room', 'leave', 'hide']);
    r.clear();
    r.s.close();
    expect(r.calls).toEqual([]);
  });

  it('fermée, rien ne bouge (toucher, flèches, carnet)', () => {
    const r = rig();
    r.s.select(1);
    r.s.step('ArrowRight');
    r.s.refresh();
    expect(r.calls).toEqual([]);
  });
});
