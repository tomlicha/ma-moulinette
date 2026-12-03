import { CHUNK_M, chunkKey, FAR_CELL_M } from './terrain';
import { ROAD_INFLUENCE_M, type RoadHit, type WorldLayout } from './world-layout';

/**
 * Le sol tel que le dessine un morceau de terrain en maille grossière (`terrain.ts`) : des triangles de 16 m, qui
 * s'écartent du relief exact (`WorldLayout.groundY`) de quelques mètres sur un versant ou au bord d'un lac. Ce qu'on pose
 * loin du cycliste s'y réfère pour ne pas flotter, ni finir sous l'eau.
 */

/** Enfoncement toléré sous le relief exact, là où le morceau repassera en maille fine à l'approche, en m. */
export const MAX_SINK_M = 0.8;

export class CoarseGround {
  private readonly vertices = new Map<number, number>();
  private readonly corridors = new Map<number, boolean>();
  private readonly scratch: RoadHit = { dist: Infinity, alt: 0, edge: -1, s: 0 };

  constructor(private readonly layout: Pick<WorldLayout, 'groundY' | 'nearestRoad'>) {}

  private vertex(a: number, b: number): number {
    const key = (a + 32768) * 65536 + (b + 32768);
    let y = this.vertices.get(key);
    if (y === undefined) {
      y = this.layout.groundY(a * FAR_CELL_M, b * FAR_CELL_M, this.scratch);
      this.vertices.set(key, y);
    }
    return y;
  }

  /** Hauteur du maillage grossier en (x, z), à l'image : la même découpe en triangles que `terrain.ts`. */
  heightAt(x: number, z: number): number {
    const a = Math.floor(x / FAR_CELL_M);
    const b = Math.floor(z / FAR_CELL_M);
    const u = x / FAR_CELL_M - a;
    const v = z / FAR_CELL_M - b;
    const h10 = this.vertex(a + 1, b);
    const h01 = this.vertex(a, b + 1);
    if (u + v <= 1) {
      const h00 = this.vertex(a, b);
      return h00 + (h10 - h00) * u + (h01 - h00) * v;
    }
    const h11 = this.vertex(a + 1, b + 1);
    return h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
  }

  /** Aucune route près du morceau de terrain de (x, z) : il reste en maille grossière, même sous le nez du cycliste. */
  private alwaysCoarse(x: number, z: number): boolean {
    const i = Math.floor(x / CHUNK_M);
    const j = Math.floor(z / CHUNK_M);
    const key = chunkKey(i, j);
    let road = this.corridors.get(key);
    if (road === undefined) {
      road = this.layout.nearestRoad((i + 0.5) * CHUNK_M, (j + 0.5) * CHUNK_M, this.scratch).dist < ROAD_INFLUENCE_M;
      this.corridors.set(key, road);
    }
    return !road;
  }

  /**
   * Hauteur où planter ce qui est en (x, z), de relief exact `exact` : celle du maillage grossier loin de toute route ;
   * le long d'une route, où le morceau change de maille, entre les deux, sans s'enfoncer de plus de `MAX_SINK_M`.
   */
  standY(x: number, z: number, exact: number): number {
    const coarse = this.heightAt(x, z);
    return this.alwaysCoarse(x, z) ? coarse : Math.min(exact, Math.max(coarse, exact - MAX_SINK_M));
  }
}
