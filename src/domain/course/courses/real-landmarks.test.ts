import { describe, expect, it } from 'vitest';
import type { Landmark } from '../network';
import { shoreDistance } from '../shore';
import { COL_DES_ERABLES } from './col-des-erables';

type Site = Extract<Landmark, { kind: 'site' }>;
type Stretch = Extract<Landmark, { kind: 'stretch' }>;

const sites = COL_DES_ERABLES.landmarks.filter((l): l is Site => l.kind === 'site');
const stretches = COL_DES_ERABLES.landmarks.filter((l): l is Stretch => l.kind === 'stretch');
const site = (name: string) => sites.find((l) => l.name === name);
const edge = (id: string) => COL_DES_ERABLES.edges.get(id)!;
const covered = (id: string, character: Stretch['character']) =>
  stretches.filter((l) => l.edge === id && l.character === character).reduce((m, l) => m + l.to - l.from, 0);

describe('repères des vraies routes', () => {
  it('chaque site vient d’OpenStreetMap et se dresse près de sa route, à son abscisse', () => {
    expect(sites.length).toBeGreaterThan(10);
    for (const l of sites) {
      const e = edge(l.edge);
      const p = e.pointAt(l.s);
      const nearest = Math.min(...e.sample(10).map((q) => Math.hypot(q.x - l.x, q.z - l.z)));
      expect(nearest, l.name).toBeLessThan(430);
      // L'abscisse est celle du point le plus proche du tracé, au lissage près.
      expect(Math.hypot(p.x - l.x, p.z - l.z), l.name).toBeLessThan(nearest + 60);
    }
  });

  it('Montréal : le belvédère et la croix sur la côte Camillien-Houde, l’oratoire et l’université sur la Polytechnique', () => {
    expect(site('Belvédère Camillien-Houde')?.edge).toBe('montreal-camillien');
    expect(site('Croix du mont Royal')?.edge).toBe('montreal-camillien');
    expect(site('Oratoire Saint-Joseph')?.edge).toBe('montreal-polytechnique');
    expect(site('Pavillon Roger-Gaudry')?.edge).toBe('montreal-polytechnique');
    expect(site('Polytechnique Montréal')?.edge).toBe('montreal-polytechnique');
    // Le belvédère au sommet de la côte : après le premier kilomètre.
    expect(site('Belvédère Camillien-Houde')!.s).toBeGreaterThan(1000);
    // La côte dans le parc, sous les arbres ; les rues de l'université et d'Outremont en ville.
    expect(covered('montreal-camillien', 'park')).toBeGreaterThan(3400);
    expect(covered('montreal-pagnuelo', 'town')).toBeGreaterThan(3000);
  });

  it('Alpe d’Huez : l’église Saint-Ferréol au virage du même nom, et Huez en village', () => {
    const ferreol = site('Église Saint-Ferréol')!;
    expect(ferreol.edge).toBe('alpe-d211');
    expect(ferreol.s).toBeGreaterThan(8000);
    expect(ferreol.s).toBeLessThan(9500);
    // Huez : une rue de village vers le 10e kilomètre.
    expect(COL_DES_ERABLES.characterAt('alpe-d211', 9800)).toBe('town');
    expect(COL_DES_ERABLES.characterAt('alpe-d211', 6000)).toBeUndefined();
  });

  it('Mont-Tremblant : la 117 en voie rapide jusqu’à Labelle, avec ses bretelles et ses destinations', () => {
    const highway = stretches.filter((l) => l.edge === 'tremblant-117' && l.character === 'highway');
    expect(covered('tremblant-117', 'highway')).toBeGreaterThan(20000);
    for (const l of highway) expect(l.road).toEqual({ ahead: ['117 Nord', 'Labelle'], behind: ['117 Sud', 'Mont-Tremblant'] });
    // La bretelle de l'échangeur, puis l'autoroute ; la sortie de Labelle au bout.
    expect(COL_DES_ERABLES.characterAt('tremblant-117', 400)).toBe('ramp');
    expect(COL_DES_ERABLES.characterAt('tremblant-117', 10000)).toBe('highway');
    expect(COL_DES_ERABLES.characterAt('tremblant-117', edge('tremblant-117').lengthM - 200)).toBe('ramp');
    // Le chemin Duplessis à la campagne, Saint-Jovite et la station en ville.
    expect(covered('tremblant-duplessis', 'country')).toBeGreaterThan(8000);
    expect(COL_DES_ERABLES.characterAt('tremblant-jovite', edge('tremblant-jovite').lengthM - 300)).toBe('town');
    expect(COL_DES_ERABLES.characterAt('tremblant-station', 300)).toBe('town');
    // La chapelle de la station, le monument Ironman et l'église au cœur de Saint-Jovite.
    expect(site('Chapelle Saint-Bernard')?.edge).toBe('tremblant-station');
    expect(site('Monument Ironman')?.edge).toBe('tremblant-jovite');
    expect(site('Église de Saint-Jovite')?.edge).toBe('tremblant-jovite');
  });

  it('Mont-Tremblant : les ponts sur la rivière du Diable et la rivière Rouge, la rivière sous le tablier', () => {
    const bridges = COL_DES_ERABLES.landmarks.filter((l): l is Extract<Landmark, { kind: 'bridge' }> => l.kind === 'bridge');
    expect(bridges.map((b) => b.name).filter(Boolean)).toEqual(['Pont Beauvallon', 'Pont de la Diable']);
    expect(bridges.length).toBe(6);
    const rivers = COL_DES_ERABLES.water.filter((w) => w.kind === 'river');
    expect(rivers.filter((w) => w.name === 'Rivière du Diable')).toHaveLength(3);
    // Chaque rivière passe sous un pont, et le tablier reste au-dessus de l'eau.
    for (const w of rivers) {
      const over = bridges.find((b) => {
        const e = edge(b.edge);
        const p = e.pointAt((b.from + b.to) / 2);
        return shoreDistance(w.shore, p.x, p.z) < 0;
      });
      expect(over, w.id).toBeDefined();
      expect(edge(over!.edge).altitudeAt((over!.from + over!.to) / 2), w.id).toBeGreaterThan(w.level + 2);
    }
  });

  it('un panneau d’entrée à chaque changement de commune, avec le nom de chacune des deux', () => {
    const entries = (model: Site['model']) => sites.filter((l) => l.model === model).map((l) => [l.name, l.back]);
    // Dans l'Alpe : de Bourg-d'Oisans à La Garde, puis à Huez ; les allers-retours des lacets sur la limite ne comptent pas.
    expect(entries('entry-fr')).toEqual([
      ['La Garde', 'Le Bourg-d’Oisans'],
      ['Huez', 'La Garde'],
    ]);
    // Sur la 117, panneaux verts du Québec : de Mont-Tremblant à La Conception, puis à Labelle.
    expect(entries('entry-qc')).toEqual([
      ['La Conception', 'Mont-Tremblant'],
      ['Labelle', 'La Conception'],
    ]);
  });

  it('les tronçons d’une route ne se chevauchent pas, et restent sur elle', () => {
    const byEdge = new Map<string, Stretch[]>();
    for (const l of stretches) byEdge.set(l.edge, [...(byEdge.get(l.edge) ?? []), l]);
    for (const [id, list] of byEdge) {
      const sorted = [...list].sort((a, b) => a.from - b.from);
      for (let i = 0; i < sorted.length; i++) {
        expect(sorted[i]!.to).toBeGreaterThan(sorted[i]!.from);
        expect(sorted[i]!.to).toBeLessThanOrEqual(edge(id).lengthM);
        if (i) expect(sorted[i]!.from).toBeGreaterThanOrEqual(sorted[i - 1]!.to - 1);
      }
    }
  });
});
