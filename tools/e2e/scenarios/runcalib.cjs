'use strict';
// Étalonnage de fin de course (docs/design/course-a-pied.md), par l'aperçu `?recap=course` : « Étalonner » ouvre la feuille
// (distance proposée, envoi automatique suspendu), une distance absurde est refusée en clair, une distance plausible corrige la course
// (distance du bilan, coefficient « Étalonné × … » sur le lien), et la feuille tient sur l'écran de chaque appareil sans défiler.
const path = require('node:path');
const { ROOT, openPage, sleep, screenshot, activeProfile, Steps } = require('../lib.cjs');

module.exports = async function runcalib({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, new URL('?recap=course', url).href);
  const profile = activeProfile()?.name ?? 'desktop';
  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const d = [...document.querySelectorAll('dialog.recap')].at(-1);
      const r = (k) => d?.querySelector(`[data-r="${k}"]`);
      const form = r('calib');
      const box = form?.getBoundingClientRect();
      const input = r('calibKm');
      return {
        label,
        open: d?.open ?? false,
        state: r('actions')?.dataset.state ?? null,
        link: r('calibOpen')?.textContent ?? null,
        linkHidden: r('calibOpen')?.hidden ?? null,
        // Absente tant que « Étalonner » n'a pas été touché : son code se charge au premier toucher.
        sheetHidden: !form || form.hidden,
        km: input?.value ?? null,
        msg: r('calibMsg')?.textContent ?? null,
        distance: r('distance')?.textContent ?? null,
        // La feuille est entière dans l'écran, sans défilement.
        fits: !box || form.hidden || (box.top >= -1 && box.bottom <= innerHeight + 1 && box.right <= innerWidth + 1 && form.scrollHeight <= form.clientHeight + 1),
        // Le bouton « Corriger » a une cible d'au moins 44 px.
        target: form && !form.hidden ? (r('calibApply')?.getBoundingClientRect().height ?? 0) >= 44 : true,
      };
    }, label),
  );
  // Comme le scénario `recap` : la page, chargée de rendu 3D, tient mal les attentes de Playwright, on agit dans la page.
  const dlg = '[...document.querySelectorAll("dialog.recap")].at(-1)';
  const click = (k) => page.evaluate(`${dlg}.querySelector('[data-r="${k}"]').click()`);
  const fill = (v) => page.evaluate(`(() => { const i = ${dlg}.querySelector('[data-r="calibKm"]'); i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const submit = () => page.evaluate(`${dlg}.querySelector('[data-r="calib"]').requestSubmit()`);

  await sleep(1500);
  await steps.mark('course arrêtée : compte à rebours, lien proposé', { open: true, state: 'countdown', link: 'Étalonner', linkHidden: false, sheetHidden: true });
  await click('calibOpen');
  const t0 = Date.now();
  try {
    await page.waitForFunction(() => [...document.querySelectorAll('dialog.recap')].at(-1)?.querySelector('[data-r="calib"]:not([hidden])'), null, { timeout: 20_000 });
  } catch (e) {
    const look = () => page.evaluate(() => {
      const d = [...document.querySelectorAll('dialog.recap')];
      const f = d.at(-1)?.querySelector('[data-r="calib"]');
      return JSON.stringify({ now: Math.round(performance.now()), hash: location.hash, dialogs: d.map((x) => [x.open, x.querySelector('[data-r="actions"]')?.dataset.state, x.querySelector('[data-r="calibOpen"]')?.hidden, !!x.querySelector('[data-r="calib"]'), x.querySelector('[data-r="calib"]')?.hidden]), res: performance.getEntriesByType('resource').filter((r) => /recap-calib|recap-demo/.test(r.name)).map((r) => [r.name.split('/').at(-1), Math.round(r.startTime), Math.round(r.responseEnd)]) });
    });
    console.log(`  (diag runcalib) après ${Date.now() - t0} ms : ${await look()}`);
    const t1 = Date.now();
    const rafs = await page.evaluate(() => new Promise((ok) => { let n = 0; const s = performance.now(); const tick = () => { n++; if (performance.now() - s > 3000) ok(n); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); setTimeout(() => ok(n), 8000); }));
    console.log(`  (diag runcalib) images en ~3 s : ${rafs} (mesuré en ${Date.now() - t1} ms) ; puis : ${await look()} ; erreurs : ${errors.join(' | ')}`);
    throw e;
  }
  await steps.mark('feuille ouverte : envoi suspendu, distance proposée', { sheetHidden: false, state: 'manual', km: /^\d+,\d\d$/, fits: true, target: true });
  await screenshot(page, path.join(ROOT, '.e2e', `runcalib-${profile}.png`));
  const shown = await page.evaluate(() => Number([...document.querySelectorAll('dialog.recap')].at(-1).querySelector('[data-r="calibKm"]').value.replace(',', '.')));
  await fill('1,0');
  await submit();
  await steps.mark('distance trop éloignée : refusée en clair', { sheetHidden: false, msg: /20 %/, link: 'Étalonner' });
  await fill('abc');
  await submit();
  await steps.mark('saisie illisible : refusée', { sheetHidden: false, msg: /kilomètres/ });
  await fill(String(Math.round(shown * 0.97 * 100) / 100).replace('.', ','));
  await submit();
  await steps.mark('distance plausible : course corrigée, coefficient retenu', { sheetHidden: true, link: /^Étalonné × 0,9\d\d$/, distance: new RegExp(`^${String(Math.round(shown * 0.97 * 100) / 100).replace('.', ',')}$`) });
  await click('calibOpen');
  await page.evaluate(`${dlg}.querySelector('[data-r="calib"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))`);
  await steps.mark('Échap ferme la feuille sans fermer le bilan', { open: true, sheetHidden: true });

  const failures = [...steps.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  await page.context().close();
  return { trace: { errors, steps: steps.list }, failures };
};
