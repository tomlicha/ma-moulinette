import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { junctionArms, junctionOutline } from './junction-shape';
import { FINISH_LINE, RACE_ZONES, raceClearings, raceDayPlan } from './race-day-layout';
import { ROAD_HALF, WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);
const plan = raceDayPlan(layout);
const line = layout.network.edges.get(FINISH_LINE.edge)!.pointAt(FINISH_LINE.s);
const fromLine = (p: { x: number; z: number }) => Math.hypot(p.x - line.x, p.z - line.z);
const off = (p: { x: number; z: number }) => layout.nearestRoad(p.x, p.z).dist;

describe('le jour de course à Montréal : les places', () => {
  it('se tient sur l’avenue du Parc, autour de la ligne', () => {
    for (const z of RACE_ZONES) expect(layout.network.edges.get(z.edge)!.lengthM).toBeGreaterThan(z.to);
    for (const list of [plan.barriers, plan.banners, plan.people, plan.flags, plan.tents]) {
      expect(list.length).toBeGreaterThan(0);
      for (const p of list) expect(fromLine(p)).toBeLessThan(235);
    }
  });

  it('a sa ligne sous l’arche d’arrivée du parcours, lisible en arrivant', () => {
    const arch = layout.network.landmarks.find((l) => l.kind === 'arch' && l.text.startsWith('ARRIVÉE'));
    expect(arch).toMatchObject({ edge: FINISH_LINE.edge, s: FINISH_LINE.s });
    // Le dernier tronçon arrive droit : l'arche lui fait face à moins de 30 degrés.
    const coming = layout.network.edges.get('montreal-parc-bas')!.headingAt(30) + Math.PI;
    const turn = layout.network.edges.get(FINISH_LINE.edge)!.headingAt(FINISH_LINE.s) - coming;
    expect(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)))).toBeLessThan(Math.PI / 6);
  });

  it('ne plante rien dans les poteaux de l’arche', () => {
    for (const f of plan.flags) expect(fromLine(f)).toBeGreaterThan(4.8);
  });

  it('ne pose personne sur le revêtement du carrefour, plus large que les routes au coude', () => {
    const node = layout.network.nodes.get('montreal-arrivee')!;
    const outline = junctionOutline(junctionArms(layout.network, node), () => ROAD_HALF);
    /** Le point est-il dans le contour ? (lancer de rayon) */
    const paved = (p: { x: number; z: number }) =>
      outline.reduce((inside, a, i) => {
        const b = outline[(i + 1) % outline.length]!;
        return a.z > p.z !== b.z > p.z && p.x < a.x + ((p.z - a.z) / (b.z - a.z)) * (b.x - a.x) ? !inside : inside;
      }, false);
    for (const p of [...plan.barriers, ...plan.people, ...plan.flags, ...plan.tents]) expect(paved(p), `${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBe(false);
  });

  it('laisse la chaussée libre : les barrières la bordent, le public reste derrière elles', () => {
    for (const b of plan.barriers) {
      expect(off(b)).toBeGreaterThan(ROAD_HALF + 0.4);
      expect(off(b)).toBeLessThan(ROAD_HALF + 1.4);
    }
    for (const p of plan.people) expect(off(p)).toBeGreaterThan(ROAD_HALF + 1.2);
    for (const t of plan.tents) expect(off(t)).toBeGreaterThan(8);
    for (const f of plan.flags) expect(off(f)).toBeGreaterThan(ROAD_HALF + 0.9);
  });

  it('serre le public à la ligne et l’éclaircit au loin', () => {
    const near = plan.people.filter((p) => fromLine(p) < 50).length;
    const far = plan.people.filter((p) => fromLine(p) > 150 && fromLine(p) < 200).length;
    expect(near).toBeGreaterThan(far * 1.7);
    expect(far).toBeGreaterThan(10);
    expect(plan.people.length).toBeGreaterThan(400);
    expect(plan.people.length).toBeLessThan(1000);
    expect(plan.people.some((p) => p.cheer)).toBe(true);
    expect(plan.people.some((p) => !p.cheer)).toBe(true);
  });

  it('se place toujours de la même façon', () => {
    expect(raceDayPlan(layout)).toEqual(plan);
  });

  it('réserve sa place : tout ce qu’il pose est dans les emprises demandées', () => {
    const clearings = raceClearings(layout, 12);
    for (const p of [...plan.barriers, ...plan.people, ...plan.flags, ...plan.tents]) {
      expect(clearings.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < c.r), `${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).toBe(true);
    }
  });
});
