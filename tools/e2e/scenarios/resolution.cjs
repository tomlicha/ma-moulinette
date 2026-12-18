'use strict';
// Résolution dynamique : après un passage lent, la vue de la route retrouve sa netteté quand les images arrivent de nouveau
// à l'heure, à 30 par seconde, puis retourne à 60 quand la machine a de la marge. Un appareil qui reste lent au plancher perd les ombres, et s'en souvient au rechargement. L'horloge des images est truquée (`requestAnimationFrame` avance d'un pas choisi) : un
// runner sans GPU n'a aucune cadence stable, et l'interdiction de 5 minutes se passe d'un saut.
const { openPage, sleep } = require('../lib.cjs');

/** Fait avancer l'horloge des images de `window.__frameStep` ms à chaque rafraîchissement, une fois posé. */
function fakeFrames() {
  const native = window.requestAnimationFrame.bind(window);
  let virtual = 0;
  let last = 0;
  window.requestAnimationFrame = (callback) =>
    native((ts) => {
      const step = window.__frameStep;
      if (!step) return callback(ts);
      if (ts !== last) {
        // Toutes les demandes d'un même rafraîchissement reçoivent la même heure.
        virtual = (virtual || ts) + step + (window.__frameJump || 0);
        window.__frameJump = 0;
        last = ts;
      }
      callback(virtual);
    });
}

module.exports = async function resolution({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  const failures = [];
  await page.addInitScript(fakeFrames);
  await page.reload();
  await page.evaluate(() => (location.hash = '#sortie'));

  /** Densité de pixels de la vue : pixels du canevas par point affiché. */
  const ratio = () =>
    page.evaluate(() => {
      const c = document.getElementById('view');
      return c && c.clientWidth ? Math.round((c.width / c.clientWidth) * 100) / 100 : 0;
    });
  const ready = () => page.evaluate(() => document.getElementById('ride-loading')?.hidden === true);
  async function waitFor(pred, ms) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await pred()) return true;
      await sleep(250);
    }
    return false;
  }

  // Sans GPU, construire la vue prend des minutes sous WebKit (voir gpu.cjs).
  if (!(await waitFor(ready, 300_000))) return { trace: { errors }, failures: ['la vue 3D ne s’est pas construite'] };
  await sleep(1000);
  const start = await ratio();

  // 20 images par seconde : la vue passe à 30 régulières, puis baisse la résolution.
  await page.evaluate(() => (window.__frameStep = 50));
  if (!(await waitFor(async () => (await ratio()) < start, 120_000))) failures.push(`images lentes : la densité est restée à ${await ratio()}`);
  const low = await ratio();

  // Toujours lente : la résolution finit au plancher, puis au bout d'une minute d'images les ombres sont retirées.
  const dropped = () => page.evaluate(() => (document.getElementById('log')?.textContent ?? '').includes('ombres : retirées'));
  if (!(await waitFor(dropped, 300_000))) failures.push('images lentes au plancher : les ombres sont restées');

  // Chaque image à l'heure à 30 par seconde ; dix minutes passent, l'interdiction de la pleine densité est levée.
  await page.evaluate(() => {
    window.__frameStep = 33.4;
    window.__frameJump = 600_000;
  });
  if (!(await waitFor(async () => (await ratio()) >= start, 240_000))) failures.push(`images à l’heure : la densité est restée à ${await ratio()}, ${start} attendue`);

  // La machine a de la marge : la vue retente 60, et le garde. Vingt minutes passent : plus long que toute attente.
  // Un essai raté écrit aussi « 60 » : seule la dernière bascule du journal dit où en est la vue.
  const cadence = () =>
    page.evaluate(() => {
      const text = document.getElementById('log')?.textContent ?? '';
      const last = [...text.matchAll(/cadence 3D : (30|60) images/g)];
      return { last: Number(last.at(-1)?.[1] ?? 0), slowed: last.some((m) => m[1] === '30') };
    });
  if (!(await cadence()).slowed) failures.push('images lentes : la vue n’est pas passée à 30 régulières');
  await page.evaluate(() => {
    window.__frameStep = 16.7;
    window.__frameJump = 1_200_000;
  });
  const back = async () => (await cadence()).last === 60;
  // Deux lectures à quelques secondes : un essai à 60 qui tient, pas un essai coupé aussitôt.
  if (!(await waitFor(async () => (await back()) && (await sleep(5000), back()), 420_000))) failures.push('machine à l’aise : la vue est restée à 30 images par seconde');
  const end = await ratio();
  if (end < start) failures.push(`à 60 images par seconde : la densité est retombée à ${end}, ${start} attendue`);

  await page.reload();
  // Un rechargement revient à l’accueil : sans rouvrir la sortie, l’écran de chargement ne s’efface jamais.
  await page.evaluate(() => (location.hash = '#sortie'));
  if (!(await waitFor(ready, 300_000))) failures.push('après rechargement : la vue 3D ne s’est pas construite');
  else if (!(await waitFor(dropped, 10_000))) failures.push('après rechargement : les ombres ne sont pas restées retirées');

  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  return { trace: { errors, start, low, end }, failures };
};
