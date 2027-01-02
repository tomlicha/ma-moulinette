'use strict';
// Décor de Noël : aucun sapin, décor ni poteau de guirlande sur une chaussée. Le placement est recalculé dans le navigateur
// du profil, avec le code que l'application charge (le serveur de dev sert le module).
const { openPage, Steps } = require('../lib.cjs');

module.exports = async function noel({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);

  const found = await page.evaluate(async () => {
    const { COL_DES_ERABLES } = await import('/src/domain/course/courses/col-des-erables.ts');
    const { WorldLayout, ROAD_HALF } = await import('/src/render/world/world-layout.ts');
    const { christmasLayout } = await import('/src/render/world/christmas-layout.ts');
    await (await import('/src/render/world/real-terrain.ts')).loadRealTerrain();
    const layout = new WorldLayout(COL_DES_ERABLES);
    const { trees, canes, snowmen, gifts, garlands } = christmasLayout(layout);
    const onRoad = (list) => list.filter((p) => layout.nearestRoad(p.x, p.z).dist < ROAD_HALF + 0.3).length;
    return {
      trees: trees.length,
      onRoad: { sapins: onRoad(trees), sucresDOrge: onRoad(canes), bonshommes: onRoad(snowmen), cadeaux: onRoad(gifts), poteaux: onRoad(garlands.flatMap((g) => [g.a, g.b])) },
    };
  });

  const steps = new Steps((label) => Promise.resolve({ label, ...found }));
  await steps.mark('décor de Noël placé', {});
  if (!(found.trees > 600)) steps.fail(`sapins : ${found.trees}, attendu plus de 600`);
  for (const [kind, n] of Object.entries(found.onRoad)) if (n) steps.fail(`${kind} sur la chaussée : ${n}`);
  if (errors.length) steps.fail(`erreurs de la page : ${errors.join(' | ')}`);

  return { trace: { errors, steps: steps.list }, failures: steps.failures };
};
