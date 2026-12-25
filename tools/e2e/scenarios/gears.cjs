'use strict';
// Vitesses virtuelles du Zwift Cog : sa déclaration et son plateau au garage (affiche du trainer et fenêtre), le sélecteur
// et le clavier de la sortie, la manette Zwift Click (faux Bluetooth) essayée au garage, utilisée en roulant, perdue puis
// revenue, retrouvée au rechargement, et « Je n'ai plus de Cog ». Fenêtre en plein écran sur téléphone, sans défilement.
// Captures dans `.e2e/gears-<profil>-*.png`.
const path = require('node:path');
const { ROOT, openPage, sleep, screenshot, activeProfile, Steps } = require('../lib.cjs');

module.exports = async function gears({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  const profile = activeProfile()?.name ?? 'desktop';
  const shot = (name) => screenshot(page, path.join(ROOT, '.e2e', `gears-${profile}-${name}.png`));
  await page.addInitScript(() => {
    const uuid = (n) => `0000000${n}-19ca-4651-86e5-fa29dcdd09d1`;
    const char = () => {
      const c = new EventTarget();
      c.properties = { writeWithoutResponse: true };
      c.startNotifications = async () => c;
      c.say = (bytes) => {
        c.value = new DataView(Uint8Array.from(bytes).buffer);
        c.dispatchEvent(new Event('characteristicvaluechanged'));
      };
      return c;
    };
    const data = char();
    const response = char();
    const control = char();
    control.writeValueWithoutResponse = async () => void setTimeout(() => response.say([0x52, 0x69, 0x64, 0x65, 0x4f, 0x6e]), 20);
    const chars = { [uuid(2)]: data, [uuid(3)]: control, [uuid(4)]: response };
    const service = { uuid: uuid(1), getCharacteristic: async (id) => chars[id] };
    const device = Object.assign(new EventTarget(), { id: 'click-1', name: 'Zwift Click' });
    device.gatt = {
      connect: async () => {
        if (window.clickAsleep) throw new Error('manette endormie');
        return { getPrimaryServices: async () => [service] };
      },
      disconnect: () => device.dispatchEvent(new Event('gattserverdisconnected')),
    };
    Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: { requestDevice: async () => device, getDevices: async () => [device], getAvailability: async () => true } });
    // La manette s'endort (liaison coupée, plus de réponse) puis se réveille.
    window.dropClick = () => {
      window.clickAsleep = true;
      device.dispatchEvent(new Event('gattserverdisconnected'));
    };
    window.wakeClick = () => void (window.clickAsleep = false);
    // Un appui puis le relâchement ; `plus` et `minus` à 0 : appuyé.
    window.pressClick = (plus, minus) => {
      data.say([0x37, 0x08, plus, 0x10, minus]);
      data.say([0x37, 0x08, 1, 0x10, 1]);
    };
  });

  await page.reload();
  await sleep(1500);

  const go = async (hash) => {
    await page.evaluate((h) => (location.hash = h), hash);
    await sleep(400);
  };
  // Pas de clic de Playwright : la 3D de la Sortie, dessinée par le processeur en CI, rend les images si lentes qu'il juge
  // les boutons « instables ». La taille et la place des cibles sont vérifiées à part.
  const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);
  const waitFor = async (fn, ms = 12_000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await page.evaluate(fn)) return true;
      await sleep(200);
    }
    return false;
  };

  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const el = (id) => document.getElementById(id);
      const t = (id) => el(id)?.textContent?.trim() ?? null;
      const shown = (id) => !!el(id)?.checkVisibility();
      const phone = matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 600px)').matches;
      const dialog = el('cog-dialog');
      const card = dialog.open ? dialog.querySelector('.rider-card').getBoundingClientRect() : null;
      const body = dialog.querySelector('.cog-body');
      const scope = dialog.open ? dialog : document.querySelector('.garage');
      const small = [...scope.querySelectorAll('button')]
        .filter((e) => e.checkVisibility() && (dialog.open || !e.closest('dialog')))
        .filter((e) => {
          const b = e.getBoundingClientRect();
          return b.height < 43.5 || b.width < 43.5;
        })
        .map((e) => e.id || e.textContent.trim().slice(0, 24));
      const posters = [...document.querySelectorAll('.poster')].filter((p) => p.checkVisibility());
      const inside = (b) => b.top >= -0.5 && b.left >= -0.5 && b.bottom <= innerHeight + 0.5 && b.right <= innerWidth + 0.5;
      const lost = el('click-lost-retry').getBoundingClientRect();
      return {
        label,
        declareShown: shown('cog-declare'),
        // Le lien tient à l'écran et ne recouvre ni le sélecteur Vélo / Course ni une affiche (pastille sous le sélecteur sur téléphone).
        declareClear: (() => {
          const d = el('cog-declare');
          if (!d.checkVisibility()) return null;
          const b = d.getBoundingClientRect();
          const apart = (o) => b.bottom <= o.top + 0.5 || b.top >= o.bottom - 0.5 || b.right <= o.left + 0.5 || b.left >= o.right - 0.5;
          const sport = el('garage-sport').getBoundingClientRect();
          return inside(b) && apart(sport) && b.height >= 43.5;
        })(),
        posterHasDeclare: !!document.querySelector('.poster #cog-declare'),
        rowShown: shown('cog-row'),
        rowTitle: t('cog-row-title'),
        rowClick: t('cog-row-click'),
        dialogOpen: dialog.open,
        dialogFits: !card || (inside(card) && body.scrollHeight <= body.clientHeight + 1),
        dialogFull: phone && card ? Math.round(card.width) === innerWidth && Math.round(card.height) === innerHeight : null,
        // Chaque plaque tient dans son affiche : la ligne du Cog ne pousse rien hors de l'écran.
        platesFit: posters.every((p) => inside(p.getBoundingClientRect()) && p.querySelector('.poster-plate').getBoundingClientRect().bottom <= p.getBoundingClientRect().bottom + 0.5),
        small: small.join(', '),
        ring: t('cog-ring'),
        moreDisabled: el('cog-ring-more').disabled,
        lessDisabled: el('cog-ring-less').disabled,
        status: t('click-status'),
        connect: shown('click-connect') ? t('click-connect') : null,
        disconnectShown: shown('click-disconnect'),
        forgetShown: shown('click-forget'),
        shifterHidden: el('ride-gears').hidden,
        gear: t('gear-out'),
        upDisabled: el('gear-up').disabled,
        downDisabled: el('gear-down').disabled,
        lostShown: !el('click-lost').hidden,
        lostFits: el('click-lost').hidden || !el('click-lost').checkVisibility() || (inside(lost) && lost.height >= 43.5),
        menuHasCog: !!document.querySelector('#rm-cog-t, #cog-toggle'),
        remembered: localStorage.getItem('mamoulinette.shifters'),
      };
    }, label),
  );
  const garage = { platesFit: true, small: '' };
  const window_ = { dialogOpen: true, dialogFits: true, dialogFull: (v) => v === null || v === true, small: '' };

  await go('#appareils');
  // Le lien du Cog apparaît avec l'écran Appareils (affiches en place) : sur un runner chargé, 400 ms ne suffisent pas.
  await page.waitForFunction(() => { const d = document.getElementById('cog-declare'); return !!d && d.checkVisibility() && d.getAnimations({ subtree: true }).length === 0; }, null, { timeout: 20_000 }).catch(() => {});
  await steps.mark('au départ : sans Cog', { ...garage, declareShown: true, declareClear: true, posterHasDeclare: false, rowShown: false, shifterHidden: true, menuHasCog: false });

  // Course à pied : le Cog ne concerne que le vélo, son lien disparaît ; il revient avec le vélo.
  await page.evaluate(() => document.querySelector('#garage-sport [data-sport="run"]').click());
  await sleep(300);
  await steps.mark('course à pied : pas de lien Cog', { ...garage, declareShown: false, declareClear: null });
  await page.evaluate(() => document.querySelector('#garage-sport [data-sport="bike"]').click());
  await sleep(300);
  await steps.mark('retour au vélo : le lien revient', { ...garage, declareShown: true, declareClear: true });

  // Un trainer branché : l'affiche la plus chargée, avec la ligne du Cog.
  await click('connect-sim');
  await waitFor(() => document.getElementById('state').textContent === 'Connecté');
  await click('cog-declare');
  await sleep(300);
  await steps.mark('Cog déclaré : sa fenêtre s’ouvre', { ...window_, ring: '34', shifterHidden: false, connect: 'Connecter un Zwift Click', disconnectShown: false, forgetShown: false });
  await shot('fenetre');

  for (let i = 0; i < 30; i++) await click('cog-ring-more');
  await steps.mark('plateau en butée haute', { ring: '60', moreDisabled: true });
  for (let i = 0; i < 45; i++) await click('cog-ring-less');
  await steps.mark('plateau en butée basse', { ring: '22', lessDisabled: true });
  for (let i = 0; i < 18; i++) await click('cog-ring-more');
  await steps.mark('plateau 40', { ring: '40' });

  // La manette : connectée au garage, ses appuis l'essaient sans changer de vitesse.
  await click('click-connect');
  await waitFor(() => /Click connecté/.test(document.getElementById('cog-row-click').textContent));
  await steps.mark('Click connecté', { ...window_, rowClick: /Click connecté/, connect: 'Ajouter la 2ᵉ manette', disconnectShown: true, forgetShown: true, remembered: /click-1/ });
  const gearBefore = await page.evaluate(() => document.getElementById('gear-out').textContent);
  const lit = await page.evaluate(() => (window.pressClick(0, 1), document.getElementById('cog-try-up').hasAttribute('data-lit')));
  if (!lit) steps.fail('essai de la manette : le bouton + ne s’allume pas');
  await steps.mark('essai de la manette : la vitesse ne bouge pas', { gear: gearBefore });
  await shot('manette');
  await page.evaluate(() => document.querySelector('#cog-dialog [data-close]').click());
  await sleep(300);
  await steps.mark('garage avec Cog', { ...garage, dialogOpen: false, declareShown: false, rowShown: true, rowTitle: 'Zwift Cog · plateau 40' });
  await shot('garage');

  // Sur la sortie : les boutons, la manette, le clavier et les butées.
  await go('#sortie');
  const start = Number(gearBefore);
  await click('gear-up');
  await click('gear-up');
  await click('gear-down');
  await steps.mark('boutons de la vue : une vitesse de plus', { gear: String(start + 1), lostShown: false });
  await page.evaluate(() => (window.pressClick(0, 1), window.pressClick(0, 1), window.pressClick(1, 0)));
  await steps.mark('Click en roulant : deux fois +, une fois −', { gear: String(start + 2) });
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('+');
  await page.keyboard.press('ArrowDown');
  await steps.mark('clavier : + une', { gear: String(start + 3) });
  await go('#accueil');
  await page.keyboard.press('ArrowUp');
  await steps.mark('clavier hors de la Sortie : rien', { gear: String(start + 3) });
  await go('#sortie');
  for (let i = 0; i < 30; i++) await click('gear-down');
  await steps.mark('butée basse', { downDisabled: true, gear: '1' });
  for (let i = 0; i < 40; i++) await click('gear-up');
  await steps.mark('butée haute', { upDisabled: true, gear: '24' });

  // Manette perdue : rappel à côté du sélecteur ; elle revient seule.
  await page.evaluate(() => window.dropClick());
  await sleep(600);
  await steps.mark('manette perdue', { lostShown: true, lostFits: true });
  await shot('perdue');
  await page.evaluate(() => window.wakeClick());
  if (!(await waitFor(() => document.getElementById('click-lost').hidden))) steps.fail('la manette réveillée ne revient pas');
  await steps.mark('manette revenue', { lostShown: false });

  // Au rechargement : Cog, plateau et manette retrouvés sans clic.
  await page.reload();
  await sleep(1500);
  await go('#appareils');
  // Le texte de la ligne se met à jour même sur un écran caché : sur un runner chargé, l'écran Appareils peut arriver après lui.
  await waitFor(() => document.getElementById('cog-row').checkVisibility() && /Click connecté/.test(document.getElementById('cog-row-click').textContent), 30_000);
  await steps.mark('après rechargement', { ...garage, rowShown: true, rowTitle: 'Zwift Cog · plateau 40', rowClick: /Click connecté/, shifterHidden: false });

  await click('cog-row');
  await sleep(300);
  await click('click-disconnect');
  await sleep(300);
  await steps.mark('manette déconnectée, encore retenue', { ...window_, connect: 'Reconnecter la manette', disconnectShown: false, forgetShown: true });
  await click('cog-remove');
  await sleep(300);
  await steps.mark('plus de Cog', { ...garage, dialogOpen: false, declareShown: true, rowShown: false, shifterHidden: true, remembered: '[]' });

  const raw = await page.evaluate(() => document.getElementById('log')?.textContent ?? '');
  const log = raw
    .split('\n')
    .filter(Boolean)
    .map((l) => l.replace(/^\d\d:\d\d:\d\d\s+/, ''));
  const failures = [...steps.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  await page.context().close();
  return { trace: { errors, steps: steps.list, log }, failures };
};
