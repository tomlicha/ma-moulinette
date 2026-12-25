// Un clic dont le texte change entre l'appui et le relâché : est-il perdu ? Branche jetable.
const { webkit, chromium, devices } = require('playwright');
(async () => {
  for (const [nom, moteur] of [['webkit', webkit], ['chromium', chromium]]) {
    const b = await moteur.launch();
    const page = await (await b.newContext({ viewport: { width: 1194, height: 834 }, hasTouch: true })).newPage();
    for (const css of ['', '#p span { pointer-events: none }']) for (const geste of ['rien', 'textContent identique', 'textContent change', 'nodeValue change']) {
      await page.setContent(`<style>#p{padding:20px;font-size:20px} ${css}</style><button id="p"><i></i><span>Départ 3:44 · 2 coureurs</span></button>`);
      await page.evaluate(() => { window.n = 0; document.getElementById('p').addEventListener('click', () => n++); });
      const r = await page.locator('#p span').boundingBox();
      let ok = 0;
      for (let i = 0; i < 5; i++) {
        await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
        await page.mouse.down();
        await page.evaluate(([g, i]) => { const s = document.querySelector('#p span'); if (g === 'textContent identique') s.textContent = s.textContent; if (g === 'textContent change') s.textContent = `Départ 3:4${i} · 2 coureurs`; if (g === 'nodeValue change') s.firstChild.nodeValue = `Départ 3:4${i} · 2 coureurs`; }, [geste, i]);
        await page.mouse.up();
      }
      ok = await page.evaluate(() => n);
      console.log(`DIAG clic ${nom} | ${css ? 'span transparent' : 'span normal'} | ${geste} | ${ok}/5`);
    }
    await b.close();
  }
})();
