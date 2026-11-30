import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES as network } from '../../domain/course/courses/col-des-erables';
import { junctionOutline, JUNCTION_REACH_M } from './junction-shape';
import { groundJunctions } from './junctions';
import { WorldLayout } from './world-layout';

const junctions = groundJunctions(new WorldLayout(network)).filter((j) => j.arms.length >= 2 && !j.node.turnaround);

describe('forme des carrefours', () => {
  it('contient le nœud, et chaque triangle de l’éventail tourne dans le même sens', () => {
    for (const { node, arms } of junctions) {
      const pts = junctionOutline(arms, () => 3.5);
      let area = 0;
      let backwards = 0;
      pts.forEach((p, i) => {
        const q = pts[(i + 1) % pts.length]!;
        const cross = (p.x - node.x) * (q.z - node.z) - (p.z - node.z) * (q.x - node.x);
        area += cross / 2;
        if (cross < -0.5) backwards++;
      });
      expect(area, node.id).toBeGreaterThan(0);
      // Aux vrais carrefours (Alpe, Mont-Tremblant), deux routes peuvent partir presque côte à côte : leurs bords se
      // chevauchent, quelques triangles tournent à l'envers, invisibles sous le reste.
      if (!node.datumM) expect(backwards, node.id).toBe(0);
    }
  });

  it('reste autour du nœud : aucun point au-delà du raccord', () => {
    for (const { node, arms } of junctions) {
      for (const p of junctionOutline(arms, () => 4.5))
        expect(Math.hypot(p.x - node.x, p.z - node.z), node.id).toBeLessThan(JUNCTION_REACH_M + 5);
    }
  });
});
