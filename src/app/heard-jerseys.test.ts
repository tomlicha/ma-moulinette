import { describe, expect, it } from 'vitest';
import type { Look } from '../domain/progress/wardrobe/look';
import { withRecordJersey } from '../domain/progress/wardrobe/wardrobe';
import { HeardJerseys } from './heard-jerseys';

const look: Look = { sport: 'bike', outfit: { jersey: 'jersey-corail', 'record-choice': 'on' } as Look['outfit'], activity: 'free' };

describe('HeardJerseys : les maillots des autres', () => {
  it('pose sur sa tenue le maillot que la salle lui donne, et la rend quand il le perd', () => {
    const heard = new HeardJerseys();
    expect(heard.hear({ type: 'jerseys', slots: { 2: 'polka' } })).toBe(true);
    expect(heard.dress(2, look, withRecordJersey).outfit).toEqual({ ...look.outfit, record: 'maillot-a-pois' });
    expect(heard.dress(3, look, withRecordJersey)).toBe(look);
    expect(heard.hear({ type: 'jerseys', slots: {} })).toBe(true);
    expect(heard.dress(2, look, withRecordJersey)).toBe(look);
  });

  it('rend la même tenue habillée tant que rien ne change : la vue ne la redessine pas', () => {
    const heard = new HeardJerseys();
    heard.hear({ type: 'jerseys', slots: { 2: 'green' } });
    const first = heard.dress(2, look, withRecordJersey).outfit;
    expect(heard.dress(2, look, withRecordJersey).outfit).toBe(first);
    heard.hear({ type: 'jerseys', slots: { 2: 'polka' } });
    expect(heard.dress(2, look, withRecordJersey).outfit).toEqual({ ...look.outfit, record: 'maillot-a-pois' });
  });

  it('qui n’a pas choisi de le porter garde sa tenue', () => {
    const heard = new HeardJerseys();
    heard.hear({ type: 'jerseys', slots: { 2: 'polka' } });
    const own: Look = { ...look, outfit: { jersey: 'jersey-corail' } };
    expect(heard.dress(2, own, withRecordJersey).outfit).toEqual(own.outfit);
  });

  it('pas de maillot à pied ; un message d’autre chose ou le même ne change rien', () => {
    const heard = new HeardJerseys();
    heard.hear({ type: 'jerseys', slots: { 2: 'polka' } });
    const run: Look = { ...look, sport: 'run' };
    expect(heard.dress(2, run, withRecordJersey)).toBe(run);
    expect(heard.hear({ type: 'jerseys', slots: { 2: 'polka' } })).toBe(false);
    expect(heard.hear({ type: 'who' })).toBe(false);
    expect(heard.hear({ type: 'jerseys' })).toBe(false);
  });
});
