import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from './courses/col-des-erables';
import { renderCourseProfile, renderCourseSparkline, renderNetworkMap } from './network-map';

describe('renderNetworkMap', () => {
  const { svg, width, height } = renderNetworkMap(COL_DES_ERABLES);

  it('produit un SVG complet aux dimensions annoncées', () => {
    expect(svg.startsWith('<svg ')).toBe(true);
    expect(svg.trimEnd().endsWith('</svg>')).toBe(true);
    expect(svg).toContain(`viewBox="0 0 ${width} ${height}"`);
    expect(width).toBeGreaterThan(1000);
    expect(height).toBeGreaterThan(1000);
  });

  it('ne contient aucune valeur numérique invalide', () => {
    expect(svg).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('nomme le monde, les parcours, les routes et les carrefours', () => {
    const inVelodrome = (x: number, z: number) => COL_DES_ERABLES.velodromes.some((v) => v.covers(x, z));
    for (const name of [
      COL_DES_ERABLES.name,
      ...COL_DES_ERABLES.courses.map((c) => c.name),
      ...[...COL_DES_ERABLES.edges.values()].filter((e) => e.def.surface !== 'track').map((e) => e.name),
      ...[...COL_DES_ERABLES.nodes.values()].filter((n) => !inVelodrome(n.x, n.z)).map((n) => n.name),
    ]) {
      expect(svg).toContain(name);
    }
  });

  it('dessine l’ascenseur par son icône, à son pied, avec les deux altitudes', () => {
    expect(svg).toContain('Ascenseur céleste</text>');
    expect(svg).toContain('100 → 480 m · Gare céleste');
    expect(svg).toContain('stroke="#F5D547"');
  });

  it('dessine le vélodrome comme un lieu : une icône et un nom, sans sa piste ni ses deux nœuds', () => {
    expect(svg).toContain('Vélodrome</text>');
    expect(svg).not.toContain('Vélodrome · porte');
    expect(svg).not.toContain('Vélodrome · arrivée');
    // Pas de nom de route sur la carte : seul le profil du parcours nomme les deux moitiés de la piste.
    expect(svg.split('Piste du vélodrome').length - 1).toBe(2);
    expect(svg).toContain('22 carrefours · 1 vélodrome · 1 ascenseur · 1 téléphérique');
  });

  it("donne la longueur, la montée et la pente maximale de chaque parcours", () => {
    expect(svg).toMatch(/16,0 km · \+3[67]0 m de montée · pente max 8,7 %/);
    expect(svg).toMatch(/9,2 km · \+\d+ m de montée · pente max 1,\d %/);
  });

  it('échappe le texte : une apostrophe ou une esperluette ne casse pas le document', () => {
    expect(svg).not.toMatch(/&(?!amp;|lt;|gt;|quot;)/);
  });
});

describe('renderNetworkMap : variantes pour l\u2019écran', () => {
  it('la carte seule n\u2019a pas la colonne de droite de la planche', () => {
    // Tout le monde, de l'Alpe (à l'ouest) à Labelle (à l'est) : bien plus large que haut.
    const plan = renderNetworkMap(COL_DES_ERABLES, { layout: 'plan', labels: 'nodes' });
    expect(plan.width).toBeGreaterThanOrEqual(820);
    expect(plan.width).toBeLessThan(2400);
    expect(plan.svg).not.toContain('Profil');
    expect(plan.svg).not.toContain('npm run map');
    expect(renderNetworkMap(COL_DES_ERABLES).width).toBe(plan.width + 580);
  });

  it('une miniature n\u2019écrit aucun texte et reste légère', () => {
    const thumb = renderNetworkMap(COL_DES_ERABLES, { layout: 'plan', labels: 'none', stepM: 60, selected: 'rive' });
    expect(thumb.svg).not.toMatch(/<text /);
    expect(thumb.svg.length).toBeLessThan(45_000);
  });

  it('cadre la carte d’un parcours sur le pays inventé et ses propres routes : pas Labelle autour de l’Alpe', () => {
    const all = renderNetworkMap(COL_DES_ERABLES, { layout: 'plan', labels: 'nodes' });
    const col = renderNetworkMap(COL_DES_ERABLES, { layout: 'plan', labels: 'nodes', selected: 'col' });
    const tremblant = renderNetworkMap(COL_DES_ERABLES, { layout: 'plan', labels: 'nodes', selected: 'tremblant' });
    const alpe = renderNetworkMap(COL_DES_ERABLES, { layout: 'plan', labels: 'nodes', selected: 'alpe-dhuez' });
    expect(col.width).toBeLessThan(all.width);
    expect(col.svg).not.toContain('Labelle');
    expect(tremblant.svg).toContain('Labelle');
    expect(tremblant.svg).toContain('Lac-Supérieur');
    expect(tremblant.width).toBeLessThan(all.width);
    expect(alpe.svg).toContain('Le Bourg-d’Oisans');
    expect(alpe.svg).not.toContain('Labelle');
  });

  it('met le parcours choisi en avant : l\u2019autre est en retrait, ses flèches et ses kilomètres disparaissent', () => {
    const all = renderNetworkMap(COL_DES_ERABLES, { layout: 'plan', labels: 'nodes' }).svg;
    const rive = renderNetworkMap(COL_DES_ERABLES, { layout: 'plan', labels: 'nodes', selected: 'rive' }).svg;
    expect(all).not.toContain('opacity=".3"');
    expect(rive).toContain('opacity=".3"'); // les routes propres au Col
    // Les kilomètres 10, 12 et 14 n'existent que sur le Col (16 km) ; la Rive du lac s'arrête à 9,2 km.
    expect(rive).not.toMatch(/>(10|12|14)<\/text>/);
    expect(all).toMatch(/>(10|12|14)<\/text>/);
  });

  it('grossit les textes avec fontScale', () => {
    const size = (svg: string) => Number(/font-size="([\d.]+)"[^>]*>Village</.exec(svg)![1]);
    const a = size(renderNetworkMap(COL_DES_ERABLES, { layout: 'plan', labels: 'nodes' }).svg);
    const b = size(renderNetworkMap(COL_DES_ERABLES, { layout: 'plan', labels: 'nodes', fontScale: 2 }).svg);
    expect(b).toBeCloseTo(a * 2, 1);
  });

  it('les noms des routes ne s\u2019écrivent qu\u2019au niveau « all »', () => {
    expect(renderNetworkMap(COL_DES_ERABLES, { layout: 'plan', labels: 'nodes' }).svg).not.toContain('La Descente');
    expect(renderNetworkMap(COL_DES_ERABLES, { layout: 'plan', labels: 'all' }).svg).toContain('La Descente');
  });

  it('la légende des parcours peut être retirée (carte basse d’un téléphone couché)', () => {
    const legend = (opts: { legend?: boolean }) => (renderNetworkMap(COL_DES_ERABLES, { layout: 'plan', labels: 'nodes', selected: 'rive', ...opts }).svg.match(/d="M16 [^"]* H/g) ?? []).length;
    expect(legend({})).toBeGreaterThan(1);
    expect(legend({ legend: false })).toBe(0);
  });
});

describe('renderCourseProfile', () => {
  it('décrit le parcours demandé, avec ses routes', () => {
    const { svg } = renderCourseProfile(COL_DES_ERABLES, 'rive');
    expect(svg).toContain('9,2 km');
    expect(svg).toContain('Les Prés');
    expect(svg).not.toContain('La Descente');
  });

  it('garde la même échelle d\u2019altitude pour tous les parcours', () => {
    const axis = (id: string) => [...renderCourseProfile(COL_DES_ERABLES, id).svg.matchAll(/>(\d+) m</g)].map((m) => m[1]);
    expect(axis('rive')).toEqual(axis('col'));
  });

  it('retombe sur le premier parcours si l\u2019identifiant est inconnu', () => {
    expect(renderCourseProfile(COL_DES_ERABLES, 'inconnu').svg).toContain('16,0 km');
  });

  it('s’aplatit à la demande : la hauteur suit celle du tracé', () => {
    expect(renderCourseProfile(COL_DES_ERABLES, 'rive').height - renderCourseProfile(COL_DES_ERABLES, 'rive', 460, 1, 60).height).toBe(90);
  });
});

describe('renderNetworkMap : les arches', () => {
  const arches = (labels: 'none' | 'nodes' | 'all') =>
    (renderNetworkMap(COL_DES_ERABLES, { layout: 'plan', labels }).svg.match(/stroke-linecap="round"\/>/g) ?? []).length;

  it('ne sont tracées qu’au niveau « all » : sinon elles font des taches autour des carrefours', () => {
    expect(arches('all')).toBeGreaterThan(arches('nodes'));
  });
});

describe('renderCourseSparkline', () => {
  it('ne contient aucun texte et reste minuscule', () => {
    const { svg } = renderCourseSparkline(COL_DES_ERABLES, 'col');
    expect(svg).not.toMatch(/<text/);
    expect(svg.length).toBeLessThan(6_000);
    expect(svg).not.toMatch(/NaN|undefined/);
  });

  it('garde l\u2019échelle commune : le plat reste bas, la montagne monte haut', () => {
    const top = (id: string) => Math.min(...[...renderCourseSparkline(COL_DES_ERABLES, id).svg.matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map((m) => Number(m[2])));
    expect(top('arc-en-ciel')).toBeLessThan(10); // le Zénith (650 m) frôle le haut du cadre
    expect(top('col')).toBeLessThan(30); // le Sommet du col (372 m), à mi-hauteur
    expect(top('rive')).toBeGreaterThan(40); // le plat reste près du bas (cadre de 52)
  });
});
