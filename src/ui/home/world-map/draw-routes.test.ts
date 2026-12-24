import { describe, expect, it } from 'vitest';
import { WORLDS } from '../../../domain/course/courses/worlds';
import { drawRoutes } from './draw-routes';
import { frame, routes, runRoutes } from './routes.fixture';

describe('drawRoutes', () => {
  it('une zone à toucher par parcours, un seul personnage, sur le parcours mis en avant', () => {
    const svg = drawRoutes(frame, routes, 'alpe-dhuez', 'bike');
    expect(svg.match(/data-id="/g)).toHaveLength(7); // vélodrome compris : son icône se touche
    expect(svg.match(/<animateMotion/g)).toHaveLength(1);
    expect(svg).toContain('wm-rider');
  });

  it('en course à pied, un coureur', () => {
    const svg = drawRoutes(frame, routes, 'col', 'run');
    expect(svg).toContain('wm-runner');
    expect(svg).not.toContain('wm-rider');
  });

  it('au vélodrome, personne sur la piste', () => {
    expect(drawRoutes(frame, routes, 'velodrome', 'bike')).not.toContain('<animateMotion');
  });

  it('sans animations, rien ne bouge et le personnage est posé sur le tracé, loin du départ', () => {
    const svg = drawRoutes(frame, routes, 'col', 'bike', true);
    expect(svg).not.toContain('<animate');
    const [, x, y] = /<g class="wm-who" transform="translate\(([-\d.]+) ([-\d.]+)\)/.exec(svg)!.map(Number);
    const gap = (p: [number, number]) => Math.hypot(p[0] - x!, p[1] - y!);
    expect(Math.min(...routes.col!.map(gap))).toBeLessThan(1);
    expect(gap(routes.col![0]!)).toBeGreaterThan(20);
  });

  it('à pied, le stade au cœur du vélodrome, toujours par-dessus lui, sans personnage quand on le regarde', () => {
    for (const on of ['velodrome', 'stade']) {
      const svg = drawRoutes(frame, runRoutes, on, 'run');
      expect(svg.match(/data-id="/g)).toHaveLength(8);
      expect(svg.indexOf('data-id="stade"')).toBeGreaterThan(svg.indexOf('data-id="velodrome"'));
    }
    expect(drawRoutes(frame, runRoutes, 'stade', 'run')).not.toContain('<animateMotion');
  });

  it.each(WORLDS.courses.map((c) => c.id))('%s se dessine sans valeur cassée', (id) => {
    expect(drawRoutes(frame, runRoutes, id, 'run')).not.toMatch(/NaN|undefined/);
  });
});
