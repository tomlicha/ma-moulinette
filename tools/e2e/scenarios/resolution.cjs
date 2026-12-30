'use strict';
// Résolution dynamique : après un passage lent, la vue de la route retrouve sa netteté quand les images arrivent de nouveau
// à l'heure, à 30 par seconde. En peloton (8 coureurs virtuels), un appareil lent allège d'abord les ombres ; resté lent au
// plancher, il les perd, et s'en souvient au rechargement. L'horloge des images est truquée (`requestAnimationFrame` avance
// d'un pas choisi) : un runner sans GPU n'a aucune cadence stable.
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
        virtual = (virtual || ts) + step;
        last = ts;
      }
      callback(virtual);
    });
}

module.exports = async function resolution({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 }, fullResolution: true }, url);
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

  // Sans GPU, construire la vue prend des minutes sous WebKit : jusqu'à 298 s mesurées sur iPad en CI, et la limite d'alors
  // (300 s) a été dépassée sur `main`. D'où la marge, et la durée écrite au journal.
  const BUILD_MS = 600_000;
  async function built(label) {
    const t0 = Date.now();
    const ok = await waitFor(ready, BUILD_MS);
    if (ok) console.log(`    resolution : vue ${label} prête en ${Math.round((Date.now() - t0) / 1000)} s`);
    return ok;
  }

  if (!(await built('au lancement'))) return { trace: { errors }, failures: [`la vue 3D ne s’est pas construite en ${BUILD_MS / 1000} s`] };
  await sleep(1000);
  const start = await ratio();

  // Un peloton autour de soi (réglage des comptes de développement, offert par le serveur de dev).
  await page.evaluate(() => {
    const e = document.getElementById('virtual');
    e.value = '8';
    e.dispatchEvent(new Event('input'));
  });

  // 20 images par seconde : la vue passe à 30 régulières, puis baisse la résolution.
  await page.evaluate(() => (window.__frameStep = 50));
  if (!(await waitFor(async () => (await ratio()) < start, 120_000))) failures.push(`images lentes : la densité est restée à ${await ratio()}`);
  const low = await ratio();

  // Toujours lente : les ombres s'allègent d'abord ; la résolution finit au plancher, puis au bout d'une minute d'images elles
  // sont retirées. Des images de 100 ms : deux fois moins à dessiner pour le même temps d'horloge.
  const logged = (text) => page.evaluate((t) => (document.getElementById('log')?.textContent ?? '').includes(t), text);
  const dropped = () => logged('ombres : retirées');
  await page.evaluate(() => (window.__frameStep = 100));
  if (!(await waitFor(() => logged('ombres : allégées'), 300_000))) failures.push('images lentes en peloton : les ombres sont restées entières');
  else if (await dropped()) failures.push('les ombres ont été retirées sans passer par le premier palier');
  if (!(await waitFor(dropped, 300_000))) failures.push('images lentes au plancher : les ombres sont restées');

  // Chaque image à l'heure à 30 par seconde : la netteté revient, sans saut de plusieurs minutes.
  await page.evaluate(() => (window.__frameStep = 33.4));
  if (!(await waitFor(async () => (await ratio()) >= start, 240_000))) failures.push(`images à l’heure : la densité est restée à ${await ratio()}, ${start} attendue`);

  const end = await ratio();
  await page.reload();
  // Un rechargement revient à l’accueil : sans rouvrir la sortie, l’écran de chargement ne s’efface jamais.
  await page.evaluate(() => (location.hash = '#sortie'));
  if (!(await built('après rechargement'))) failures.push(`après rechargement : la vue 3D ne s’est pas construite en ${BUILD_MS / 1000} s`);
  else if (!(await waitFor(dropped, 10_000))) failures.push('après rechargement : les ombres ne sont pas restées retirées');

  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  return { trace: { errors, start, low, end }, failures };
};
