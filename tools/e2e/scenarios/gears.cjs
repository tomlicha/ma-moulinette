'use strict';
// Vitesses virtuelles du Zwift Cog : l'interrupteur et le plateau du menu de la sortie, les boutons et le clavier du
// sélecteur, le journal, la mémoire des réglages d'un chargement à l'autre, puis la manette Zwift Click (faux Bluetooth).
const { openPage, sleep, Steps } = require('../lib.cjs');

module.exports = async function gears({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  await sleep(1500);

  const go = (hash) => page.evaluate((h) => (location.hash = h), hash);
  const snapshot = (label) =>
    page.evaluate((label) => {
      const t = (id) => document.getElementById(id)?.textContent?.trim() ?? null;
      const el = (id) => document.getElementById(id);
      return {
        label,
        toggle: el('cog-toggle')?.checked ?? null,
        ringRowHidden: el('cog-ring-row')?.hidden ?? null,
        ring: el('cog-ring')?.value ?? null,
        shifterHidden: el('ride-gears')?.hidden ?? null,
        gear: t('gear-out'),
        title: el('gear-out')?.title ?? null,
        upDisabled: el('gear-up')?.disabled ?? null,
        downDisabled: el('gear-down')?.disabled ?? null,
      };
    }, label);
  const steps = new Steps(snapshot);
  const setChecked = (id, on) =>
    page.evaluate(
      ({ id, on }) => {
        const e = document.getElementById(id);
        e.checked = on;
        e.dispatchEvent(new Event('change'));
      },
      { id, on },
    );
  const setValue = (id, v) =>
    page.evaluate(
      ({ id, v }) => {
        const e = document.getElementById(id);
        e.value = v;
        e.dispatchEvent(new Event('change'));
      },
      { id, v },
    );
  const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);

  await steps.mark('au départ : sans Cog', { toggle: false, shifterHidden: true, ringRowHidden: true, ring: '34' });

  await setChecked('cog-toggle', true);
  await steps.mark('Cog monté', { toggle: true, shifterHidden: false, ringRowHidden: false });

  await click('gear-up');
  await click('gear-up');
  await steps.mark('deux vitesses de plus', {});
  await click('gear-down');
  await steps.mark('une de moins', {});

  // Au clavier : seulement sur l'écran Sortie, hors boîte de dialogue.
  await go('#accueil');
  await sleep(300);
  await page.keyboard.press('ArrowUp');
  await steps.mark('flèche haut hors de la Sortie : rien', {});
  await go('#sortie');
  await sleep(300);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('+');
  await steps.mark('flèche haut et + sur la Sortie : deux vitesses', {});
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('-');
  await steps.mark('flèche bas et − : deux de moins', {});

  // Butées.
  for (let i = 0; i < 30; i++) await click('gear-down');
  await steps.mark('butée basse', { downDisabled: true, gear: '1' });
  for (let i = 0; i < 40; i++) await click('gear-up');
  await steps.mark('butée haute', { upDisabled: true, gear: '24' });

  // Plateau.
  await setValue('cog-ring', '52');
  await steps.mark('plateau 52', { ring: '52' });
  await setValue('cog-ring', '99');
  await steps.mark('plateau hors bornes : on garde 52', { ring: '52' });
  await setValue('cog-ring', '39.6');
  await steps.mark('plateau 39,6 arrondi à 40', { ring: '40' });

  // Manette Zwift Click : un faux Bluetooth qui répond « RideOn » et émet les trames du premier modèle.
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
      connect: async () => ({ getPrimaryServices: async () => [service] }),
      disconnect: () => device.dispatchEvent(new Event('gattserverdisconnected')),
    };
    Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: { requestDevice: async () => device } });
    // Un appui puis le relâchement ; `plus` et `minus` à 0 : appuyé.
    window.pressClick = (plus, minus) => {
      data.say([0x37, 0x08, plus, 0x10, minus]);
      data.say([0x37, 0x08, 1, 0x10, 1]);
    };
  });

  // Mémoire : un rechargement retrouve le Cog et le plateau.
  await page.reload();
  await sleep(1500);
  await steps.mark('après rechargement : Cog et plateau retrouvés', { toggle: true, ring: '40', shifterHidden: false });

  await setChecked('cog-toggle', false);
  await steps.mark('Cog démonté', { toggle: false, shifterHidden: true });

  // Manette Zwift Click (le faux Bluetooth est en place depuis le rechargement).
  const clickState = () =>
    page.evaluate(() => ({
      status: document.getElementById('click-status').textContent,
      connect: document.getElementById('click-connect').textContent,
      disconnectHidden: document.getElementById('click-disconnect').hidden,
    }));

  // Dans le menu de la sortie. Pas de clic de Playwright ici : la 3D de la Sortie, dessinée par le processeur en CI, rend
  // les images si lentes qu'il juge le bouton « instable ». On vérifie qu'il est atteignable (au premier plan, assez grand),
  // puis on clique, comme le reste du scénario.
  await page.emulateMedia({ reducedMotion: 'reduce' }); // la feuille du menu s'ouvre sans glisser
  await go('#sortie');
  await sleep(300);
  const reach = async (id) => {
    const r = await page.evaluate((id) => {
      const e = document.getElementById(id);
      e.scrollIntoView({ block: 'center' });
      const b = e.getBoundingClientRect();
      return { onTop: e.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)), height: Math.round(b.height) };
    }, id);
    if (!r.onTop || r.height < 40) steps.fail(`${id} : hors d'atteinte ou trop petit : ${JSON.stringify(r)}`);
    await click(id);
  };

  await click('ride-menu-open');
  await sleep(300);
  await reach('click-connect');
  await sleep(500);
  const connected = await clickState();
  if (!/Manette connectée/.test(connected.status) || connected.connect !== 'Ajouter la 2ᵉ manette' || connected.disconnectHidden) {
    steps.fail(`manette connectée : ${JSON.stringify(connected)}`);
  }
  await steps.mark('Click connecté : les vitesses virtuelles s’activent', { toggle: true, shifterHidden: false });
  await click('ride-menu-close');

  const before = Number(await page.evaluate(() => document.getElementById('gear-out').textContent));
  await page.evaluate(() => (window.pressClick(0, 1), window.pressClick(0, 1), window.pressClick(1, 0)));
  await steps.mark('Click : deux fois +, une fois −', { gear: String(before + 1) });

  await click('ride-menu-open');
  await sleep(300);
  await reach('click-disconnect');
  await sleep(300);
  const gone = await clickState();
  if (gone.connect !== 'Connecter un Zwift Click' || !gone.disconnectHidden) steps.fail(`manette déconnectée : ${JSON.stringify(gone)}`);
  await click('ride-menu-close');

  const raw = await page.evaluate(() => document.getElementById('log')?.textContent ?? '');
  const log = raw
    .split('\n')
    .filter(Boolean)
    .map((l) => l.replace(/^\d\d:\d\d:\d\d\s+/, ''));
  if (errors.length) steps.fail(`erreurs de la page : ${errors.join(' | ')}`);

  return { trace: { errors, steps: steps.list, log }, failures: steps.failures };
};
