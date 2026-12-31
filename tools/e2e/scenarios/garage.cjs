'use strict';
// Le garage de l'accueil (docs/design/accueil-garage.md) : la scène 3D et ses objets touchables (penderie, tableau,
// affiche, ordinateur, enveloppe, personnage, vélo, chaussures), la vitrine des défis (ses places, les flèches), le mur des
// sorties que la porte ouvre, les panneaux que les objets ouvrent (bord à bord sur téléphone, sans défiler), Échap et le focus rendu à l'objet, l'ancien menu (scène détruite, rien du garage au rechargement) et le retour, la séance écrite au tableau, l'appareil cherché au placard (recherche
// annulée : il revient les mains vides), le trainer connecté qui fait choisir le vélo, puis « Rouler » : « Annuler » pendant l'attente, le départ jusqu'à l'écran Sortie (blanc qui monte et redescend), et le départ de l'ancien menu. L'appareil est
// celui du profil demandé (lib.cjs). Sur un GPU logiciel (runner de CI), la scène ne s'anime pas : les trajets se jouent
// d'un coup : c'est le chemin SANS trajet du départ qui est vérifié ici (monde prêt, blanc, Sortie) ;  la marche elle-même l'est par les tests unitaires et sur l'appareil.
const path = require('node:path');
const { ROOT, openPage, sleep, screenshot, activeProfile, Steps } = require('../lib.cjs');

module.exports = async function garage({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  // La porte allumée sans carte graphique (ci-dessous), le monde se dessine au processeur : sur le runner mac, la page reste
  // parfois plus de 15 s sans répondre, et un clic pourtant parti expirait. Aucun cycliste n'a ce cas (`liveDoor`).
  page.setDefaultTimeout(60_000);
  // La porte sur le monde est éteinte sans carte graphique (`liveDoor`) : ce scénario la teste, il l'allume.
  await page.addInitScript(() => void (window.__moulinetteDoorOnSoftware = true));
  // Les dessins de la route derrière la porte (le canevas #view de la Sortie) : appels de dessin WebGL2 ou images WebGPU.
  await page.addInitScript(() => {
    window.__worldDraws = 0;
    for (const fn of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'clear']) {
      const orig = WebGL2RenderingContext.prototype[fn];
      WebGL2RenderingContext.prototype[fn] = function (...a) {
        if (this.canvas?.id === 'view') window.__worldDraws++;
        return orig.apply(this, a);
      };
    }
    const tex = window.GPUCanvasContext?.prototype.getCurrentTexture;
    if (tex)
      window.GPUCanvasContext.prototype.getCurrentTexture = function () {
        if (this.canvas?.id === 'view') window.__worldDraws++;
        return tex.call(this);
      };
  });
  // Une sortie au carnet, partie à 5 h : le défi « L’aube » est réussi, la vitrine en montre un sur 22.
  await page.evaluate(() => {
    let startMs = Date.now() - 2 * 86_400_000;
    // Un 25 ou un 31 décembre, un 29 février, la même sortie réussirait un deuxième défi : la veille, alors.
    if (['12-25', '12-31', '02-29'].includes(new Date(startMs).toISOString().slice(5, 10))) startMs -= 86_400_000;
    const ride = {
      v: 1, id: 'aube1', startMs, endMs: startMs + 3_600_000, updatedAt: startMs, day: new Date(startMs).toISOString().slice(0, 10), startMinute: 300,
      movingS: 3600, pedalingS: 3500, distanceM: 28_000, climbM: 60, workKj: 540, load: 60, ftpW: 200, massKg: 75, best: { s5: 20, s60: 15, s300: 10, s1200: 5 },
      maxSpeedKmh: 52, spinS: 0, togetherS: 0, courseId: 'col', roads: [], workouts: [], simulated: false,
    };
    localStorage.setItem(`mamoulinette.ride.${ride.id}`, JSON.stringify(ride));
    localStorage.setItem('mamoulinette.rides', JSON.stringify({ owner: null, rev: 0, ids: [ride.id], dirty: [] }));
  });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('[data-view="accueil"] .home')?.dataset.garage, null, { timeout: 60_000 });
  await sleep(800);

  const waitFor = async (fn, arg, ms = 15_000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await page.evaluate(fn, arg)) return true;
      await sleep(150);
    }
    return false;
  };
  const tap = (spot) => page.locator(`[data-spot="${spot}"]`).click();
  /** La fin réelle du glissement d'un panneau : quand la scène 3D occupe la page, un délai fixe le mesurait en route. */
  const panelSettled = (id) =>
    waitFor((id) => {
      const panel = document.getElementById(id);
      const r = panel.getBoundingClientRect();
      return panel.hasAttribute('data-open') && r.left >= -1 && r.right <= innerWidth + 1 && panel.getAnimations().length === 0;
    }, id);

  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const vis = (el) => {
        if (!el) return false;
        const r = el.getBoundingClientRect();
        const st = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && st.display !== 'none' && st.visibility !== 'hidden';
      };
      const inScreen = (el) => {
        const r = el.getBoundingClientRect();
        return r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
      };
      const spot = (id) => document.querySelector(`[data-spot="${id}"]`);
      const open = [...document.querySelectorAll('.garage-panel[data-open], .home-seances[data-open]')].map((e) => e.id);
      const panel = open.length ? document.getElementById(open[0]) : null;
      const stage = globalThis.__moulinetteGarage;
      const sidePanel = document.querySelector('dialog[open] .cal-panel, .garage-panel[data-open], .home-seances[data-open]');
      const head = sidePanel?.querySelector('.cal-head, .garage-panel-head, .home-seances-head');
      return {
        label,
        garage: document.querySelector('.home').dataset.garage,
        // Les objets qui ouvrent un panneau : visibles, assez grands pour un doigt, dans l'écran.
        spots: ['wardrobe', 'board', 'showcase', 'records', 'poster', 'computer', 'rider'].filter((id) => {
          const el = spot(id);
          if (!vis(el) || !inScreen(el)) return false;
          const r = el.getBoundingClientRect();
          return Math.min(r.width, r.height) >= 44;
        }).join(','),
        ride: vis(document.getElementById('home-ride')) && inScreen(document.getElementById('home-ride')),
        rideDisabled: document.getElementById('home-ride').disabled,
        // L'accueil porte ces pastilles dans la scène (enveloppe, porte, vélo).
        headerChips: ['home-news-chip', 'home-online-chip', 'home-devices-chip', 'open-hall'].filter((id) => vis(document.getElementById(id))).join(','),
        noScroll: document.scrollingElement.scrollHeight <= innerHeight + 1 && document.scrollingElement.scrollWidth <= innerWidth + 1,
        open: open.join(','),
        // Face au mur des sorties (la porte, « Amis », un nom), et ce que dit sa barre.
        wall: document.querySelector('.home').dataset.wall !== undefined,
        barTitle: document.querySelector('#garage-wall .wall-bar:not([hidden]) .wall-bar-title')?.textContent ?? '',
        barActs: [...document.querySelectorAll('#garage-wall .wall-bar:not([hidden]) .wall-btn')].map((b) => b.dataset.act).join(),
        // Un panneau ouvert tient dans l'écran, sa croix aussi, et rien n'y défile qu'une liste.
        panelFits: !panel || (inScreen(panel) && [...panel.querySelectorAll('.garage-panel-close, .home-seances-close')].every((b) => !vis(b) || (inScreen(b) && b.getBoundingClientRect().height >= 44))),
        focus: document.activeElement?.dataset?.spot ?? document.activeElement?.id ?? document.activeElement?.className ?? null,
        homeTitle: document.getElementById('home-title')?.textContent?.trim() ?? null,
        // Le matériel du sport touché (vélo, chaussures) : ses lignes montrées, dans l'ordre ; et l'état de tous les appareils.
        lockerRows: [...document.querySelectorAll('#garage-gear .locker-row')].filter((r) => !r.hidden).sort((a, b) => Number(a.style.order) - Number(b.style.order)).map((r) => `${r.dataset.item}:${r.dataset.state}`).join(','),
        gearStates: [...document.querySelectorAll('#garage-gear .locker-row')].map((r) => `${r.dataset.item}:${r.dataset.state}`).join(','),
        gearTitle: document.getElementById('garage-gear-title').textContent,
        lockerFits: (() => {
          const list = document.getElementById('garage-gear-list');
          const rows = [...list.querySelectorAll('.locker-row:not([hidden]) button')];
          return !open.includes('garage-gear') || (list.scrollHeight <= list.clientHeight + 1 && rows.every((b) => inScreen(b) && b.getBoundingClientRect().height >= 44));
        })(),
        // Le vestiaire : le panneau sans défilement, sans voile ; où est le personnage ; la tenue gardée.
        wardrobeFits: (() => {
          const body = document.getElementById('garage-wardrobe-body');
          return !open.includes('garage-wardrobe') || body.scrollHeight <= body.clientHeight + 1;
        })(),
        // Les cases du vestiaire : chacune finit avec la photo de sa pièce (ou son dessin si la photo échoue), aucune n'attend encore.
        tilesDone: [...document.querySelectorAll('#garage-wardrobe .gw-art')].every((a) => !a.classList.contains('gw-wait') && !!a.querySelector('img, svg')),
        photos: document.querySelectorAll('#garage-wardrobe .gw-art img').length,
        scrim: document.getElementById('garage-scrim').hasAttribute('data-open'),
        dressed: (() => {
          const f = stage?.frame;
          return !!f && f.act === 'model' && Math.abs(f.x + 2.09) < 0.05 && Math.abs(f.z + 1.16) < 0.05;
        })(),
        worn: Object.values(JSON.parse(localStorage.getItem('mamoulinette.wardrobe') ?? '{"outfit":{}}').outfit).join(','),
        figure: JSON.parse(localStorage.getItem('mamoulinette.wardrobe') ?? '{}').figure ?? 'm',
        slotOn: document.querySelector('#garage-wardrobe .gw-slot[aria-pressed="true"]')?.dataset.slot ?? '',
        tiles: [...document.querySelectorAll('#garage-wardrobe .gw-piece')].map((b) => b.dataset.piece).join(','),
        // La fiche du coureur : son étiquette au repos, qui ne couvre aucune autre ; le panneau, sans défilement.
        riderTag: spot('rider')?.querySelector('.garage-spot-tag')?.textContent ?? '',
        tagClear: (() => {
          const own = spot('rider')?.querySelector('.garage-spot-tag');
          if (!own || !vis(own)) return true;
          const a = own.getBoundingClientRect();
          const others = [...document.querySelectorAll('.garage-spot:not([data-spot="rider"]) .garage-spot-tag')].filter((t) => vis(t) && getComputedStyle(t).opacity !== '0');
          return inScreen(own) && others.every((t) => { const b = t.getBoundingClientRect(); return a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1; });
        })(),
        riderFits: (() => {
          if (!open.includes('garage-rider')) return true;
          const body = document.getElementById('garage-rider-body');
          const bottom = document.getElementById('garage-rider').getBoundingClientRect().bottom;
          // Jusqu'à sept zones cardiaques, leur colonne ne défile pas.
          const hearts = [...body.querySelectorAll('.gr-heart')].filter(vis).every((l) => l.children.length > 7 || l.scrollHeight <= l.clientHeight + 1);
          return hearts && body.scrollHeight <= body.clientHeight + 1 && [...body.querySelectorAll('button, input, li')].filter(vis).every((e) => inScreen(e) && e.getBoundingClientRect().bottom <= bottom + 1);
        })(),
        riderFtp: document.querySelector('#garage-rider [data-r="ftp"]')?.value ?? '',
        riderPace: document.querySelector('#garage-rider [data-r="pace"]')?.value ?? '',
        bikeLabel: spot('bike')?.getAttribute('aria-label') ?? null,
        homeSport: document.querySelector('#home-sport [aria-pressed="true"]')?.dataset.sport ?? null,
        rideLabel: document.getElementById('home-ride-label').textContent.trim(),
        // L'interrupteur Vélo | Course : visible et entier dans l'écran.
        sportSwitch: vis(document.getElementById('home-sport')) && inScreen(document.getElementById('home-sport')),
        board: stage?.frame?.board?.key ?? null,
        atHome: stage?.frame?.atHome ?? null,
        doorShut: stage?.frame ? stage.frame.doorOpen === 0 : null,
        catcher: vis(document.getElementById('garage-dress-catcher')),
        busy: stage?.frame?.busy ?? null,
        loading: !document.getElementById('garage-loading').hidden,
        // La barre « ta sortie » : ce que dit chaque case, rien de coupé, assez grandes pour un doigt.
        slots: ['course', 'workout', 'device'].map((id) => [...document.querySelectorAll(`#trip-${id} [data-t]`)].map((e) => e.textContent).join('|')).join(' ; '),
        slotsReady: [...document.querySelectorAll('.trip-slot')].map((e) => e.hasAttribute('data-ready')).join(','),
        slotsFit: [...document.querySelectorAll('.trip-slot, #home-ride')].every((e) => vis(e) && inScreen(e) && Math.min(e.offsetWidth, e.offsetHeight) >= 44),
        tripCut: [...document.querySelectorAll('.trip-slot [data-t]')].some((e) => e.scrollWidth > e.clientWidth + 1),
        // Le menu du haut : ses entrées, assez grandes pour un doigt, dans l'écran, sans toucher la marque ; aucune étiquette au repos.
        menu: vis(document.getElementById('garage-menu')) ? [...document.querySelectorAll('#garage-menu [data-menu]')].map((b) => b.dataset.menu).join(',') : '',
        menuNames: [...document.querySelectorAll('#garage-menu [data-menu]')].map((b) => b.getAttribute('aria-label')).join(' ; '),
        menuFits: [...document.querySelectorAll('#garage-menu [data-menu]')].every((b) => {
          const r = b.getBoundingClientRect();
          const brand = document.querySelector('.home > .home-top .home-brand').getBoundingClientRect();
          return vis(b) && inScreen(b) && Math.min(r.width, r.height) >= 44 && b.scrollWidth <= b.clientWidth + 1 && (r.left >= brand.right || r.top >= brand.bottom);
        }),
        tagsShown: [...document.querySelectorAll('.garage-spot-tag')].filter((t) => vis(t) && getComputedStyle(t).opacity !== '0' && !t.parentElement.matches(':hover, :focus-visible')).length,
        menuFocus: document.activeElement?.dataset?.menu ?? '',
        // Le panneau de droite ouvert : son titre, sa largeur, et sa croix (depuis la droite, depuis le haut, taille).
        panelTitle: head?.querySelector('h2').textContent ?? '',
        panelWidth: head ? Math.round(sidePanel.getBoundingClientRect().width) : 0,
        cross: (() => {
          const r = head?.querySelector('.cal-close, .garage-panel-close, .home-seances-close').getBoundingClientRect();
          return r ? [innerWidth - r.right, r.top, r.width].map(Math.round).join(',') : '';
        })(),
        oldChips: ['home-style-chip', 'home-rider-open'].filter((id) => vis(document.getElementById(id))).join(','),
        // Le bouton du son ne couvre pas la vitrine, à aucune taille.
        soundClear: ['showcase', 'records'].every((spot) => {
          const sound = document.getElementById('home-sound');
          const object = document.querySelector(`[data-spot="${spot}"]`);
          if (!vis(sound) || !object || !vis(object)) return true;
          const [a, b] = [sound.getBoundingClientRect(), object.getBoundingClientRect()];
          return a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;
        }),
        rideBlocked: document.getElementById('home-ride').getAttribute('aria-disabled') === 'true',
        attached: stage?.attached ?? null,
        dialog: [...document.querySelectorAll('dialog[open]')].map((d) => d.id || d.className).join(','),
        hash: location.hash,
        visitors: [...document.querySelectorAll('.garage-visitor')].filter(vis).map((b) => b.textContent).join(','),
        visitorsFit: [...document.querySelectorAll('.garage-visitor, .garage-sign')].filter(vis).every((b) => inScreen(b)),
        // Le texte de chaque étiquette est au milieu d'elle (à 2 px près), pas collé en haut.
        namesCentred: [...document.querySelectorAll('.garage-visitor-pill')].filter(vis).every((p) => {
          const r = document.createRange();
          r.selectNodeContents(p);
          const t = r.getBoundingClientRect();
          const b = p.getBoundingClientRect();
          return Math.abs(t.top + t.bottom - b.top - b.bottom) <= 4;
        }),
        // Aucun nom sur un autre, ni sur « Moi », ni sur l'enseigne.
        visitorsClear: (() => {
          const boxes = [...document.querySelectorAll('.garage-visitor, .garage-sign, [data-spot="rider"] .garage-spot-tag')].filter(vis).map((e) => e.getBoundingClientRect());
          return boxes.every((a, i) => boxes.slice(i + 1).every((b) => a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5));
        })(),
        // « Avec les amis » : une tuile par ami, « ▸ » quand on peut le rejoindre.
        mates: [...document.querySelectorAll('#calendar-panel[open] .cal-friend')].map((t) => t.querySelector('.cal-friend-name').textContent + (t.querySelector('button') ? '▸' : '')).join(','),
        // La vitrine des défis : le compte au titre, la place choisie, et ses places posées dans l'écran.
        showcaseCount: document.getElementById('garage-showcase-kicker').textContent,
        showcaseCard: document.querySelector('#garage-showcase-body .gs-name')?.textContent ?? '',
        places: [...document.querySelectorAll('#garage-places .gs-place')].filter((b) => vis(b) && inScreen(b)).length,
        placeOn: document.querySelector('#garage-places .gs-place[aria-pressed="true"]')?.dataset.defi ?? '',
        placesShown: !document.getElementById('garage-places').hidden,
        // ‹ › du panneau : la voie du doigt sur téléphone, où les places sont petites ; entières, assez grandes, dans l'écran.
        stepsFit: [...document.querySelectorAll('#garage-showcase .gs-step')].map((b) => vis(b) && inScreen(b) && b.getBoundingClientRect().height >= 40).join(','),
        placeAt: document.querySelector('#garage-showcase .gs-at')?.textContent ?? '',
        focused: document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.id ?? '',
      };
    }, label),
  );

  await steps.mark('accueil', { garage: /^(ready|failed)$/, loading: false, tripCut: false, spots: 'wardrobe,board,showcase,records,poster,computer,rider', ride: true, headerChips: '', noScroll: true, open: '', soundClear: true, bikeLabel: 'Le vélo : home trainer à brancher', sportSwitch: true, homeSport: 'bike' });

  // La barre dit quoi faire : rien n'est branché, le grand bouton y mène d'un toucher, le second lance la recherche.
  await steps.mark('barre au premier lancement', { slots: /^Parcours\|.+\|\d+,\d km.* ; Séance\|Sortie libre\|sans consigne ; Home trainer\|À brancher\|en Bluetooth$/, slotsReady: 'true,true,false', slotsFit: true, rideLabel: 'Brancher', rideBlocked: false });
  await page.locator('#home-ride').click();
  await panelSettled('garage-gear');
  await steps.mark('« Brancher » ouvre le home trainer', { open: 'garage-gear', gearTitle: 'Ton home trainer', panelFits: true, lockerRows: /^trainer:disconnected/ });
  await page.keyboard.press('Escape');
  await sleep(400);
  await steps.mark('le focus revient à « Brancher »', { open: '', focus: 'home-ride' });
  // Chaque case ouvre ce qu'ouvre son objet, et reprend le focus.
  await page.locator('#trip-device').click();
  await panelSettled('garage-gear');
  await page.keyboard.press('Escape');
  await sleep(400);
  await steps.mark('case « Home trainer »', { open: '', focus: 'trip-device' });
  await page.locator('#trip-workout').click();
  await panelSettled('home-seances');
  await steps.mark('case « Séance »', { open: 'home-seances', panelFits: true });
  await page.locator('#home-seances-close').click();
  await sleep(400);
  await steps.mark('case « Séance » refermée', { open: '', focus: 'trip-workout' });
  await page.locator('#trip-course').click();
  await waitFor(() => !!document.querySelector('#world-map[open] .wm-go'));
  await steps.mark('case « Parcours »', { dialog: 'world-map' });
  await page.keyboard.press('Escape');
  await sleep(400);
  await steps.mark('case « Parcours » refermée', { dialog: '', focus: 'trip-course' });

  // Le menu du haut : chaque entrée ouvre ce qu'ouvre son objet, puis reprend le focus.
  const scene3d = await page.evaluate(() => document.querySelector('.home').dataset.garage === 'ready');
  await steps.mark('menu au repos', { menu: 'friends,challenges,records,outfit,me,settings', menuNames: /^Amis.* ; Défis ; Records ; Tenue.* ; Moi.* ; Réglages/, menuFits: true, oldChips: '', ...(scene3d ? { tagsShown: 0 } : {}) });
  const entry = async (name, opened, expected) => {
    await page.locator(`[data-menu="${name}"]`).click();
    await opened();
    await steps.mark(`menu : ${name}`, expected);
    await page.keyboard.press('Escape');
    await waitFor(() => !document.querySelector('.garage-panel[data-open], dialog[open], .home[data-wall]'));
    await sleep(400);
    await steps.mark(`menu : ${name}, refermé`, { open: '', dialog: '', wall: false, menuFocus: name });
  };
  // Au garage, « Amis » mène au mur des sorties ; sans la scène 3D, au panneau.
  if (scene3d) await entry('friends', () => waitFor(() => !!document.querySelector('.home[data-wall] #garage-wall .wall-bar:not([hidden])'), undefined, 30_000), { wall: true, dialog: '' });
  else await entry('friends', () => waitFor(() => !!document.querySelector('#calendar-panel[open]') && document.querySelector('.cal-panel').getAnimations().length === 0, undefined, 30_000), { dialog: /calendar-panel/ });
  if (scene3d) {
    await entry('challenges', () => panelSettled('garage-showcase'), { open: 'garage-showcase', menu: '' });
    await entry('outfit', () => panelSettled('garage-wardrobe'), { open: 'garage-wardrobe', menu: '' });
    await entry('me', () => panelSettled('garage-rider'), { open: 'garage-rider', menu: '', riderFits: true });
    // Le niveau, en tête de la fiche, mène à la progression.
    await waitFor(() => /^Niveau \d+/.test(document.querySelector('#garage-rider-level b').textContent), undefined, 30_000);
    await page.locator('[data-menu="me"]').click();
    await panelSettled('garage-rider');
    await page.locator('#garage-rider-level').click();
    await waitFor(() => !!document.querySelector('.progress-screen[open]'), undefined, 30_000);
    await steps.mark('niveau : la progression', { open: '', dialog: /progress-screen/ });
    await page.keyboard.press('Escape');
    await sleep(400);
  }
  // « Records » : le Hall of fame en fenêtre (ici pour un visiteur ; connecté, dans le scénario des segments).
  await entry('records', () => waitFor(() => !!document.querySelector('#hall[open] .hall-message'), undefined, 30_000), { dialog: 'hall' });
  if (scene3d) {
    // Et son objet, l'étage de la vitrine.
    await page.locator('[data-spot="records"]').click();
    await waitFor(() => !!document.querySelector('#hall[open] .hall-message'), undefined, 30_000);
    await steps.mark('objet : le Hall of fame', { dialog: 'hall' });
    await page.keyboard.press('Escape');
    await waitFor(() => !document.querySelector('dialog[open]'));
  }
  await entry('settings', () => panelSettled('garage-settings'), { open: 'garage-settings', menu: '', panelFits: true });
  // Les panneaux de droite se ressemblent : le titre dit la fonction, la croix ne bouge pas, une même largeur (les amis, plus large).
  const looks = [...(scene3d ? ['challenges', 'outfit', 'me'] : ['friends']), 'settings'].map((name) => ({ name, ...steps.byLabel(`menu : ${name}`) }));
  const titles = { friends: 'Avec les amis', challenges: 'Tes défis', outfit: 'Ta tenue', me: 'Ta fiche', settings: 'Réglages' };
  const settings = looks.at(-1);
  for (const l of looks) {
    if (l.panelTitle !== titles[l.name]) steps.fail(`${l.name} : titre « ${l.panelTitle} »`);
    if (l.cross !== settings.cross) steps.fail(`${l.name} : croix en ${l.cross}, attendue en ${settings.cross}`);
    if (l.name !== 'friends' && l.panelWidth !== settings.panelWidth) steps.fail(`${l.name} : large de ${l.panelWidth}, attendu ${settings.panelWidth}`);
  }
  // « Comptes reliés » : l'écran de l'ordinateur prend la place du panneau ; le focus revient à « Réglages ».
  await page.locator('[data-menu="settings"]').click();
  await panelSettled('garage-settings');
  await page.locator('[data-row="accounts"]').click();
  await waitFor(() => !!document.querySelector('#garage-computer[data-arrived]'), undefined, 30_000);
  await steps.mark('réglages : comptes reliés', { open: 'garage-computer' });
  await page.keyboard.press('Escape');
  await sleep(400);
  await steps.mark('comptes reliés refermés', { open: '', menuFocus: 'settings' });
  await waitFor(() => !globalThis.__moulinetteGarage?.frame || (globalThis.__moulinetteGarage.frame.atHome && !globalThis.__moulinetteGarage.frame.busy), undefined, 30_000);

  // Les modèles demandés d'avance servent au chargeur : chacun n'est téléchargé qu'une fois, sur chaque moteur.
  const twice = await page.evaluate(() => {
    // Le fichier exact : ni l'autre personnage (`garage-f.glb`), ni l'import du serveur de dev (`garage.glb?import&url`).
    const names = performance.getEntriesByType('resource').map((e) => /\/(garage|bike)(?:-[\w-]{8})?\.glb$/.exec(e.name)?.[1]).filter(Boolean);
    return ['garage', 'bike'].filter((n) => names.filter((x) => x === n).length > 1);
  });
  if (twice.length) steps.fail(`modèle téléchargé deux fois : ${twice.join(', ')}`);

  // Au repos, sans rien toucher : les amis dehors (factices en développement) sont nommés à la porte.
  const scene = await page.evaluate(() => document.querySelector('.home').dataset.garage === 'ready');
  if (scene) {
    await waitFor(() => document.querySelectorAll('.garage-visitor').length === 3 && [...document.querySelectorAll('.garage-visitor')].every((b) => b.offsetWidth > 0), undefined, 30_000);
    await sleep(800);
    await steps.mark('les amis nommés à la porte', (s) =>
      s.visitors === 'Léa▸Sortie libre,Marc▸En séance,ZoéÀ l’arrêt' && s.visitorsFit && s.visitorsClear && s.namesCentred ? undefined : `amis : ${s.visitors}, dans l’écran : ${s.visitorsFit}, sans recouvrement : ${s.visitorsClear}, centrés : ${s.namesCentred}`,
    );
  }

  // L'affiche : la carte des parcours (scénario `carte`) ; on en choisit un autre, le focus revient à l'affiche.
  const openMap = async () => {
    await tap('poster');
    await waitFor(() => !!document.querySelector('#world-map[open] .wm-go'));
  };
  await openMap();
  const first = await steps.mark('affiche ouverte', { dialog: 'world-map', open: '' });
  await page.locator('#world-map .wm-pin[aria-pressed="false"]').first().click();
  await page.locator('#world-map .wm-go').click();
  await sleep(400);
  await steps.mark('autre parcours', (s) => (s.homeTitle && s.homeTitle !== first.homeTitle && s.dialog === '' && s.focus === 'poster' ? undefined : `titre ${s.homeTitle}, fenêtre « ${s.dialog} », focus ${s.focus}`));
  await openMap();
  await page.keyboard.press('Escape');
  await sleep(400);
  await steps.mark('affiche fermée', { dialog: '', focus: 'poster' });
  // La carte se regarde sans quitter le mur : le personnage n'a pas bougé.
  await waitFor(() => globalThis.__moulinetteGarage?.frame?.atHome && !globalThis.__moulinetteGarage.frame.busy, undefined, 30_000);
  await steps.mark('resté au mur', { atHome: true, busy: false });
  await page.locator('.course-thumb').first().evaluate((b) => b.click()); // le parcours d'origine

  // Les flèches de l'affiche changent de parcours sans ouvrir le panneau.
  const title = () => page.evaluate(() => document.getElementById('home-title').textContent.trim());
  const before = await title();
  await tap('posterNext');
  await sleep(300);
  await steps.mark('flèche suivante', (s) => (s.open === '' && s.homeTitle !== before ? undefined : `parcours ${s.homeTitle}, panneau « ${s.open} »`));
  await tap('posterPrev');
  await sleep(300);
  await steps.mark('flèche précédente', { open: '', homeTitle: before });

  // Le tableau : les séances ; celle qu'on choisit s'écrit au tableau.
  await tap('board');
  await panelSettled('home-seances');
  await steps.mark('tableau ouvert', { open: 'home-seances', panelFits: true });
  await page.locator('[data-wo="sample:sweet-spot"]').first().click();
  await sleep(300);
  await page.locator('#home-seances-close').click();
  await waitFor(() => globalThis.__moulinetteGarage?.frame?.board?.key === 'sample:sweet-spot' && !globalThis.__moulinetteGarage.frame.busy, undefined, 30_000);
  await steps.mark('séance au tableau', { open: '', board: 'sample:sweet-spot', busy: false });
  await steps.mark('la barre dit la séance', { slots: /Séance\|2 x 8 min sweet spot\|30 min/, tripCut: false });
  // La barre laisse voir le vélo (à la béquille près) et le personnage ; sur téléphone elle couvre les chaussures, dont le bouton s'efface.
  const covered = await page.evaluate(() => {
    const top = document.querySelector('.home-trip').getBoundingClientRect().top;
    return ['bike', 'rider', 'shoes'].filter((id) => {
      const el = document.querySelector(`[data-spot="${id}"]`);
      const r = el.getBoundingClientRect();
      return getComputedStyle(el).visibility !== 'hidden' && r.bottom - top > r.height * 0.12;
    });
  });
  for (const id of covered) steps.fail(`barre « ta sortie » sur ${{ bike: 'le vélo', rider: 'le personnage', shoes: 'les chaussures' }[id]}`);

  // La vitrine des défis : son repère dit le compte. La toucher l'ouvre dans le garage, la caméra monte vers elle ; ses
  // places sont de vrais boutons, les flèches passent de l'une à l'autre, un toucher à côté la ferme. Sans la scène
  // (garage « failed »), l'ancien écran des défis s'ouvre à la place.
  const ready = await page.evaluate(() => document.querySelector('.home').dataset.garage === 'ready');
  await waitFor(() => document.querySelector('[data-spot="showcase"]').getAttribute('aria-label') === 'La vitrine : 1 défi sur 22');
  const showcaseLabel = await page.evaluate(() => document.querySelector('[data-spot="showcase"]').getAttribute('aria-label'));
  if (showcaseLabel !== 'La vitrine : 1 défi sur 22') steps.fail(`vitrine : libellé « ${showcaseLabel} »`);
  // Tant que la sortie ne commence pas, rien n'est redessiné derrière la porte : la route est une image fixe (une fois posée).
  if (ready && (await waitFor(() => !!document.querySelector('.ride-underlay'), undefined, 60_000))) {
    await sleep(2000);
    // Sur un poste chargé, le cadrage du garage se pose parfois après coup et demande une image de plus : on attend un
    // moment calme. Une route qui s'anime n'en a aucun.
    let idle;
    for (let essai = 0; essai < 4 && idle !== 0; essai++) {
      await page.evaluate(() => (window.__worldDraws = 0));
      await sleep(2500);
      idle = await page.evaluate(() => window.__worldDraws);
    }
    if (idle !== 0) steps.fail(`accueil au repos : la route a été redessinée ${idle} fois derrière la porte (aucune attendue)`);
    // Le canevas de la route change de taille sans que la fenêtre bouge (un pixel d’arrondi sur un écran à densité
    // fractionnaire, comme le Pixel 9) : il est effacé, la route doit se redessiner.
    await page.evaluate(() => {
      const view = document.getElementById('view');
      window.__worldDraws = 0;
      view.style.width = `${view.clientWidth - 1}px`;
    });
    if (!(await waitFor(() => window.__worldDraws > 0, undefined, 30_000))) steps.fail('canevas de la route redimensionné : plus rien derrière la porte');
    await page.evaluate(() => (document.getElementById('view').style.width = ''));
    await sleep(1000);
  }
  await tap('showcase');
  if (!ready) {
    await waitFor(() => !!document.querySelector('dialog.closet-screen[open]'));
    await steps.mark('vitrine sans scène : ancien écran', { dialog: /closet-screen/ });
    await page.keyboard.press('Escape');
    await sleep(400);
    await steps.mark('défis fermés', { dialog: '' });
  } else {
    await panelSettled('garage-showcase');
    await waitFor(() => [...document.querySelectorAll('#garage-places .gs-place')].filter((b) => !b.hidden).length === 22, undefined, 30_000);
    await sleep(800);
    await steps.mark('vitrine ouverte', { open: 'garage-showcase', panelFits: true, scrim: false, dialog: '', showcaseCount: '1 sur 22', places: 22, placesShown: true, stepsFit: 'true,true' });
    // Caméra de près : rien n'est redessiné derrière la porte, même quand le garage bouge (la place change, la vitrine s'éclaire).
    await page.locator('#garage-showcase .gs-step[aria-label="Défi suivant"]').click();
    await sleep(200);
    await page.locator('#garage-showcase .gs-step[aria-label="Défi précédent"]').click();
    await sleep(1500);
    await page.evaluate(() => (window.__worldDraws = 0));
    await page.locator('#garage-showcase .gs-step[aria-label="Défi suivant"]').click();
    await sleep(1500);
    const drawnZoomed = await page.evaluate(() => window.__worldDraws);
    if (drawnZoomed !== 0) steps.fail(`vitrine ouverte : la route a été redessinée ${drawnZoomed} fois derrière la porte (aucune attendue)`);
    // La caméra a bougé : l'image suit la porte (à la première image du garage, lente à venir sur un poste chargé).
    await waitFor(() => !document.querySelector('.ride-underlay') || !!document.getElementById('view').style.transform);
    if ((await page.evaluate(() => !!document.querySelector('.ride-underlay') && !document.getElementById('view').style.transform)) === true) steps.fail('vitrine ouverte : l’image derrière la porte n’a pas suivi la caméra');
    await page.locator('#garage-showcase .gs-step[aria-label="Défi précédent"]').click();
    await sleep(300);
    // « Défi suivant » : la place d'à côté, le compteur suit, le focus reste sur la flèche (on enchaîne sans le chercher).
    const at = await page.evaluate(() => document.querySelector('#garage-showcase .gs-at').textContent);
    const n = Number(at.split('/')[0]);
    await page.locator('#garage-showcase .gs-step[aria-label="Défi suivant"]').click();
    await sleep(300);
    await steps.mark('vitrine : défi suivant', { placeAt: `${n + 1} / 22`, focused: 'Défi suivant', stepsFit: 'true,true' });
    await page.locator('#garage-showcase .gs-step[aria-label="Défi suivant"]').click();
    await page.locator('#garage-showcase .gs-step[aria-label="Défi précédent"]').click();
    await sleep(300);
    await steps.mark('vitrine : défi précédent', { placeAt: `${n + 1} / 22`, focused: 'Défi précédent' });
    await page.locator('#garage-places .gs-place[data-defi="aube"]').click();
    await sleep(300);
    await steps.mark('vitrine : L’aube', { placeOn: 'aube', showcaseCard: 'L’aube', open: 'garage-showcase' });
    await page.keyboard.press('ArrowRight');
    await sleep(300);
    const next = await page.evaluate(() => {
      const all = [...document.querySelectorAll('#garage-places .gs-place')];
      return all[all.findIndex((b) => b.dataset.defi === 'aube') + 1]?.dataset.defi ?? '';
    });
    await steps.mark('vitrine : place suivante', { placeOn: next, showcaseCard: (c) => !!c && c !== 'L’aube' });
    await page.mouse.click(8, Math.round((await page.evaluate(() => innerHeight)) * 0.75));
    await sleep(400);
    await steps.mark('vitrine fermée', { open: '', placesShown: false, catcher: false });
    await waitFor(() => globalThis.__moulinetteGarage?.frame?.atHome && !globalThis.__moulinetteGarage.frame.busy, undefined, 30_000);
    await steps.mark('retour au mur après la vitrine', { atHome: true, busy: false });
    // L'écran Sortie pendant que la vitrine est ouverte : au retour, elle est fermée et plus rien ne capte les touchers.
    await tap('showcase');
    await panelSettled('garage-showcase');
    await steps.mark('vitrine rouverte', { open: 'garage-showcase', placesShown: true });
    await page.evaluate(() => (location.hash = '#sortie'));
    await waitFor(() => document.querySelector('[data-view="accueil"]').hidden);
    await sleep(500);
    await page.evaluate(() => (location.hash = '#accueil'));
    await waitFor(() => !document.querySelector('[data-view="accueil"]').hidden && !!document.querySelector('.home').dataset.garage, undefined, 60_000);
    await waitFor(() => { const f = globalThis.__moulinetteGarage?.frame; return !!f?.atHome && !f.busy && f.doorOpen === 0; }, undefined, 30_000);
    await steps.mark('vitrine quittée par la sortie', { open: '', placesShown: false, catcher: false, atHome: true, busy: false, doorShut: true });
  }

  // Le vélo : son matériel (trainer, ceinture), sans défiler. « Ajouter » ouvre la recherche Bluetooth (ici annulée) : il revient bredouille.
  await tap('bike');
  await panelSettled('garage-gear');
  await steps.mark('matériel du vélo', { open: 'garage-gear', gearTitle: 'Ton home trainer', panelFits: true, lockerFits: true, scrim: true, lockerRows: 'trainer:disconnected,hr:disconnected' });
  await page.evaluate(() => {
    if (navigator.bluetooth) navigator.bluetooth.requestDevice = () => Promise.reject(new DOMException('User cancelled the requestDevice() chooser.', 'NotFoundError'));
  });
  await page.locator('#garage-gear .locker-row[data-item="hr"] button').click();
  await sleep(300);
  await waitFor(() => globalThis.__moulinetteGarage?.frame && !globalThis.__moulinetteGarage.frame.busy, undefined, 30_000);
  await steps.mark('recherche annulée', { open: '', busy: false, lockerRows: /hr:(disconnected|error)/ });

  // Les chaussures : le matériel de la course (sur téléphone, sous la barre : l'interrupteur et la case « Tapis » les remplacent).
  const shoes = await page.evaluate(() => getComputedStyle(document.querySelector('[data-spot="shoes"]')).visibility !== 'hidden');
  if (shoes) await tap('shoes');
  else {
    await page.locator('#home-sport [data-sport="run"]').click();
    await waitFor(() => /^Tapis/.test(document.querySelector('#trip-device [data-t]').textContent));
    await page.locator('#trip-device').click();
  }
  await panelSettled('garage-gear');
  await steps.mark('matériel de la course', { open: 'garage-gear', gearTitle: 'Ton tapis', panelFits: true, lockerFits: true, lockerRows: /^treadmill:disconnected,footpod:disconnected,hr:(disconnected|error)$/ });
  await page.keyboard.press('Escape');
  await sleep(300);
  if (!shoes) await page.locator('#home-sport [data-sport="bike"]').click();

  // La penderie : le vestiaire dans le garage. Il reste devant elle, face à la caméra ; le panneau, sans voile ni défilement.
  // Sans la scène (garage « failed »), l'ancien écran du vestiaire s'ouvre à la place.
  await tap('wardrobe');
  if (!ready) {
    await waitFor(() => !!document.querySelector('dialog.closet-screen[open]'));
    await steps.mark('penderie sans scène : ancien écran', { dialog: /closet-screen/ });
    await page.keyboard.press('Escape');
    await sleep(400);
  } else {
    await panelSettled('garage-wardrobe');
    await waitFor(() => { const f = globalThis.__moulinetteGarage?.frame; return f?.act === 'model'; }, undefined, 30_000);
    await steps.mark('vestiaire ouvert', { visitors: '', open: 'garage-wardrobe', panelFits: true, wardrobeFits: true, scrim: false, dressed: true, slotOn: 'jersey' });
    // Les cases montrent les vraies pièces, photographiées seules d'après les modèles.
    await waitFor(() => [...document.querySelectorAll('#garage-wardrobe .gw-art')].every((a) => !a.classList.contains('gw-wait')), undefined, 60_000);
    await steps.mark('vestiaire : photos des pièces', { tilesDone: true, photos: (n) => n >= 8 });
    // Une pièce portée est gardée (vérifiée encore après le rechargement de la fin).
    await page.locator('#garage-wardrobe .gw-slot[data-slot="glove"]').click();
    await page.locator('#garage-wardrobe .gw-piece[data-piece="gants-gris"]').click();
    await sleep(300);
    await steps.mark('gants portés', { worn: /gants-gris/, wardrobeFits: true });
    // Homme / Femme, puis Vélo / Course : l'interrupteur de l'accueil suit.
    await page.locator('#garage-wardrobe .gw-switch[aria-label="Personnage"] button[data-key="f"]').click();
    await sleep(300);
    await steps.mark('vestiaire : femme', { figure: 'f', open: 'garage-wardrobe' });
    await page.locator('#garage-wardrobe .gw-switch[aria-label="Personnage"] button[data-key="m"]').click();
    await page.locator('#garage-wardrobe .gw-switch[aria-label="Sport"] button[data-key="run"]').click();
    await sleep(300);
    // Changer de sport réécrit le tableau sur place : il ne quitte pas la penderie.
    await steps.mark('vestiaire : course', { homeSport: 'run', slotOn: 'jersey', wardrobeFits: true, dressed: true, busy: false });
    await page.locator('#garage-wardrobe .gw-switch[aria-label="Sport"] button[data-key="bike"]').click();
    await sleep(300);
    await steps.mark('vestiaire : retour au vélo', { homeSport: 'bike', dressed: true, busy: false });
    // Deux sous-menus à vélo : Tenue et Vélo ; le second s'ouvre sur le modèle. Un joueur neuf y a déjà le vélo de triathlon.
    await page.locator('#garage-wardrobe .gw-switch[aria-label="Partie"] button[data-key="bike"]').click();
    await sleep(300);
    // La Classique, à vendre à la boutique, se propose après.
    await steps.mark('vestiaire : le modèle', { homeSport: 'bike', slotOn: 'bike', tiles: 'origine,velo-triathlon,velo-classique', wardrobeFits: true });
    await page.waitForFunction(() => [...document.querySelectorAll('#garage-wardrobe .gw-piece .gw-art')].every((a) => !a.classList.contains('gw-wait')), null, { timeout: 60_000 });
    await screenshot(page, path.join(ROOT, '.e2e', `garage-${activeProfile()?.name ?? 'desktop'}-modeles.png`));
    await page.locator('#garage-wardrobe .gw-slot[data-slot="frame"]').click();
    await sleep(300);
    await steps.mark('vestiaire : le cadre', { slotOn: 'frame', wardrobeFits: true });
    await page.locator('#garage-wardrobe .gw-slot[data-slot="saddle"]').click();
    await sleep(300);
    await steps.mark('vestiaire : la selle', { slotOn: 'saddle', wardrobeFits: true });
    // Un toucher bref sur la scène, loin du personnage, ferme : il retourne au mur.
    await page.mouse.click(8, Math.round((await page.evaluate(() => innerHeight)) / 2));
    await sleep(400);
    await steps.mark('vestiaire fermé', { open: '', figure: 'm' });
    await waitFor(() => globalThis.__moulinetteGarage?.frame?.atHome && !globalThis.__moulinetteGarage.frame.busy, undefined, 30_000);
    await steps.mark('retour au mur après le vestiaire', { atHome: true, busy: false });
    // L'écran Sortie pendant que le vestiaire est ouvert (ici par l'adresse) : au retour, le panneau est fermé, plus rien ne capte les touchers, il est au mur, la penderie fermée.
    await tap('wardrobe');
    await panelSettled('garage-wardrobe');
    await waitFor(() => globalThis.__moulinetteGarage?.frame?.act === 'model', undefined, 30_000);
    await steps.mark('vestiaire rouvert', { open: 'garage-wardrobe', catcher: true });
    await page.evaluate(() => (location.hash = '#sortie'));
    await waitFor(() => document.querySelector('[data-view="accueil"]').hidden);
    await sleep(500);
    await page.evaluate(() => (location.hash = '#accueil'));
    await waitFor(() => !document.querySelector('[data-view="accueil"]').hidden && !!document.querySelector('.home').dataset.garage, undefined, 60_000);
    await waitFor(() => { const f = globalThis.__moulinetteGarage?.frame; return !!f?.atHome && !f.busy && f.doorOpen === 0; }, undefined, 30_000);
    await steps.mark('vestiaire quitté par la sortie', { open: '', catcher: false, atHome: true, busy: false, doorShut: true });
  }

  // L'interrupteur passe en course sans rien de branché : la barre demande le tapis.
  await page.locator('#home-sport [data-sport="run"]').click();
  await sleep(500);
  await steps.mark('interrupteur : course', { homeSport: 'run', rideLabel: 'Brancher', slots: /Course libre\|sans consigne ; Tapis\|À brancher\|ou capteur de foulée$/ });

  // Le trainer simulé (écran Appareils) : le garage repasse à vélo, la pastille du vélo s'allume, il est choisi pour la sortie ; « Rouler » s'ouvre.
  await page.evaluate(() => (location.hash = '#appareils'));
  await sleep(300);
  await page.evaluate(() => document.getElementById('connect-sim').click());
  await waitFor(() => document.getElementById('state')?.textContent?.trim() === 'Connecté');
  await page.evaluate(() => (location.hash = '#accueil'));
  await waitFor(() => !document.querySelector('[data-view="accueil"]').hidden);
  await sleep(1500);
  await steps.mark('trainer installé', { gearStates: /^trainer:connected/, bikeLabel: 'Le vélo : ton matériel', rideDisabled: false, rideBlocked: false, homeSport: 'bike', rideLabel: 'Rouler', slots: /Home trainer\|Connecté\|.+$/, slotsReady: 'true,true,true', tripCut: false });

  // Un tapis qui se connecte met le garage en course ; l'interrupteur ramène au vélo, tapis toujours branché.
  await page.evaluate(() => document.getElementById('connect-treadmill-sim').click());
  await waitFor(() => document.querySelector('#home-sport [aria-pressed="true"]')?.dataset.sport === 'run', undefined, 30_000);
  await steps.mark('tapis connecté : course', { homeSport: 'run', rideLabel: 'Courir', sportSwitch: true });
  await page.locator('#home-sport [data-sport="bike"]').click();
  await page.evaluate(() => document.getElementById('disconnect-treadmill').click());
  await sleep(500);
  await steps.mark('retour au vélo', { homeSport: 'bike', rideLabel: 'Rouler' });

  // L'ordinateur : le compte (visiteur : le bouton Strava).
  await tap('computer');
  await panelSettled('garage-computer');
  await steps.mark('ordinateur ouvert', { open: 'garage-computer', panelFits: true });
  if (!(await page.locator('#garage-computer .account .strava-connect').isVisible())) steps.fail('ordinateur : bouton Strava invisible');
  await page.keyboard.press('Escape');
  await sleep(400);

  // Le personnage ouvre sa fiche dans le garage (sans scène 3D : la fenêtre « Mon coureur ») ; au survol, son étiquette la résume.
  // D'abord la caméra revenue de l'ordinateur : en chemin, les étiquettes se croisent.
  await waitFor(() => !globalThis.__moulinetteGarage?.frame || (globalThis.__moulinetteGarage.frame.atHome && !globalThis.__moulinetteGarage.frame.busy), undefined, 30_000);
  await steps.mark('étiquette du coureur', { riderTag: /^Moi · \d+ W · \d+,\d\d W\/kg$/, tagClear: true });
  await tap('rider');
  const sheetInGarage = await page.evaluate(() => document.querySelector('.home').dataset.garage === 'ready');
  console.log(`  fiche du coureur : ${sheetInGarage ? 'au garage' : 'fenêtre (sans scène)'}`);
  if (sheetInGarage) {
    await panelSettled('garage-rider');
    await steps.mark('fiche au garage', { open: 'garage-rider', panelFits: true, riderFits: true, scrim: false, ride: false, catcher: true, dialog: '', riderFtp: '200', atHome: true, busy: false }); // sa fiche ne le déplace pas
    await screenshot(page, path.join(ROOT, '.e2e', `garage-fiche-velo-${activeProfile()?.name ?? 'desktop'}.png`));
    await page.locator('#garage-rider [data-step="ftp"][data-dir="1"]').click();
    await steps.mark('FTP plus un watt, enregistrée', { riderFtp: '201', riderTag: /201 W/ });
    await page.locator('#garage-rider [data-step="ftp"][data-dir="-1"]').click();
    // Au tactile, la FTP se choisit sur la roulette.
    if (activeProfile()?.touch) {
      await page.locator('#garage-rider [data-r="ftp"]').click();
      await waitFor(() => !!document.getElementById('wheel-dialog')?.open);
      await steps.mark('roulette de la FTP', { dialog: /wheel-dialog/ });
      await page.keyboard.press('Escape');
      await sleep(300);
      await steps.mark('roulette fermée, la fiche reste', { dialog: '', open: 'garage-rider' });
    }
    await page.locator('#garage-rider [data-sport="run"]').click();
    await sleep(500); // le temps qu'il se mette en route, s'il partait écrire au tableau
    await steps.mark('onglet Course : le garage change de sport', { homeSport: 'run', riderPace: '5:00', riderTag: 'Moi · 5:00 /km', riderFits: true, atHome: true, busy: false });
    await screenshot(page, path.join(ROOT, '.e2e', `garage-fiche-course-${activeProfile()?.name ?? 'desktop'}.png`));
    await page.locator('#garage-rider [data-sport="bike"]').click();
    await page.keyboard.press('Escape');
    await sleep(500);
    await steps.mark('fiche fermée', { open: '', focus: 'rider', ride: true, homeSport: 'bike', catcher: false });
  } else {
    await waitFor(() => !!document.querySelector('dialog[open]'));
    await steps.mark('fiche du coureur', { dialog: /rider-dialog/ });
    await page.keyboard.press('Escape');
    await sleep(300);
  }
  await tap('envelope');
  await waitFor(() => !!document.querySelector('dialog[open]'));
  await steps.mark('nouveautés', { dialog: /whatsnew/ });
  await page.keyboard.press('Escape');
  await sleep(300);

  // « Qui est en ligne », sur la porte : la liste de tous les coureurs, sans passer par le mur ; le focus revient au bouton.
  if (scene3d) {
    const clear = await page.evaluate(() => {
      const r = document.querySelector('.garage-online').getBoundingClientRect();
      const hit = [...document.querySelectorAll('.garage-visitor, .garage-sign, [data-spot="computer"], #garage-menu')].some((e) => {
        const o = e.getBoundingClientRect();
        return o.width && r.left < o.right && o.left < r.right && r.top < o.bottom && o.top < r.bottom;
      });
      return !hit && r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth && r.top >= 0;
    });
    if (!clear) steps.fail('« Qui est en ligne » : trop petit, hors de l’écran ou par-dessus un nom');
    await page.locator('.garage-online').click();
    await waitFor(() => !!document.getElementById('online-panel')?.open);
    await steps.mark('« Qui est en ligne » : la liste', { dialog: /online-panel/, wall: false });
    await page.keyboard.press('Escape');
    await waitFor(() => document.activeElement?.classList.contains('garage-online'));
    await steps.mark('liste refermée', { dialog: '', focus: 'garage-online' });
  }

  // La porte touchée : au garage, le mur des sorties (le scénario `calendar` en joue les gestes) ; sans la scène, « Avec les
  // amis ». Échap ferme et rend le focus à la porte. Un nom touché : sa barre au mur, sans lancer de départ.
  await tap('door');
  if (scene) {
    await waitFor(() => !!document.querySelector('.home[data-wall] #garage-wall .wall-bar:not([hidden])'), undefined, 30_000);
    await sleep(800);
    await steps.mark('porte touchée : le mur des sorties', { wall: true, dialog: '', open: '' });
  } else {
    await waitFor(() => document.querySelectorAll('#calendar-panel[open] .cal-friend').length === 3, undefined, 30_000);
    await sleep(400);
    await steps.mark('porte touchée : « Avec les amis »', (s) => (s.mates === 'Léa▸,Marc▸,Zoé' && s.dialog === 'calendar-panel' ? undefined : `tuiles : ${s.mates}, fenêtre : ${s.dialog}`));
  }
  await screenshot(page, path.join(ROOT, '.e2e', `garage-porte-${activeProfile()?.name ?? 'desktop'}.png`));
  await page.keyboard.press('Escape');
  await sleep(400);
  // Face au mur, la porte est hors champ : son bouton reprend le focus quand la caméra revient (1 s de glissé).
  await waitFor(() => document.activeElement?.dataset?.spot === 'door', undefined, 30_000);
  await steps.mark('porte refermée', { dialog: '', wall: false, focus: 'door' });
  if (scene) {
    await page.locator('.garage-visitor[aria-label^="Léa"]').click();
    await waitFor(() => document.querySelector('#garage-wall .wall-bar:not([hidden]) .wall-bar-title')?.textContent === 'Léa', undefined, 30_000);
    await steps.mark('nom touché : la barre parle de l’amie', { wall: true, barTitle: 'Léa', barActs: 'join-friend', dialog: '' });
    const phase = await page.evaluate(() => globalThis.__moulinetteDeparture?.phase ?? 'idle');
    if (phase !== 'idle') steps.fail(`un nom touché a lancé un départ : ${phase}`);
    await page.keyboard.press('Escape');
    await sleep(400);
    // Le nom touché a pu être redessiné entre-temps : le focus revient à lui, ou à la porte, la caméra revenue.
    await waitFor(() => document.activeElement?.dataset?.spot === 'door' || !!document.activeElement?.classList.contains('garage-visitor'), undefined, 30_000);
    await steps.mark('nom touché : le mur, puis fermé', { dialog: '', wall: false, focus: /^(door|garage-visitor)$/ });
  }

  // « Annuler » pendant l'attente : tout dans un seul evaluate (le relais ne peut pas partir entre le toucher et l'annulation,
  // même si le trainer simulé pédale en continu). Rien ne part, même 1,5 s après.
  const cancelled = await page.evaluate(async () => {
    const ride = document.getElementById('home-ride');
    ride.click();
    // Pendant le départ, les flèches de l'affiche ne changent plus de parcours.
    const title = document.getElementById('home-title').textContent;
    document.querySelector('[data-spot="posterNext"]').click();
    const kept = document.getElementById('home-title').textContent === title;
    const during = { names: getComputedStyle(document.querySelector('.garage-visitors-host')).visibility, departing: ride.hasAttribute('data-departing'), label: document.getElementById('home-ride-departing').textContent.trim(), cancel: !document.getElementById('departure-cancel').hidden };
    document.getElementById('departure-cancel').click();
    return { kept, during, after: { departing: ride.hasAttribute('data-departing'), disabled: ride.disabled, label: document.getElementById('home-ride-label').textContent.trim(), labelHidden: document.getElementById('home-ride-label').hidden, cancelHidden: document.getElementById('departure-cancel').hidden, phase: globalThis.__moulinetteDeparture?.phase ?? null } };
  });
  if (!cancelled.during.departing || !/Départ/.test(cancelled.during.label) || !cancelled.during.cancel) steps.fail(`annuler : barre pendant l'attente ${JSON.stringify(cancelled.during)}`);
  if (cancelled.during.names !== 'hidden') steps.fail('départ : les noms et l’enseigne flottent encore');
  if (!cancelled.kept) steps.fail('départ : la flèche de l’affiche a changé le parcours');
  const af = cancelled.after;
  if (af.departing || af.disabled || af.labelHidden || af.label !== 'Rouler' || !af.cancelHidden || (af.phase !== null && af.phase !== 'idle')) steps.fail(`annuler : barre non remise à zéro ${JSON.stringify(af)}`);
  await sleep(1500);
  await steps.mark('départ annulé', { hash: '#accueil', garage: /^(ready|failed)$/ });

  // Derrière la porte, le monde du parcours : le canevas de la sortie reste sous l'accueil, au rectangle du garage, sans
  // changer d'écran ni décharger le garage. Sans carte graphique, le monde met longtemps à se préparer.
  const rectOf = (sel) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, sel);
  const sameRect = (a, b) => ['x', 'y', 'w', 'h'].every((k) => Math.abs(a[k] - b[k]) <= 1);
  const worldBehind = () => document.querySelector('[data-view="sortie"]').classList.contains('ride-underlay');
  await waitFor(worldBehind, undefined, 150_000);
  const under = await rectOf('#view');
  const garageRect = await rectOf('#garage-canvas');
  const seenBehind = await page.evaluate(() => ({ view: getComputedStyle(document.getElementById('view')).visibility, hash: location.hash, garage: document.querySelector('.home').dataset.garage }));
  if (seenBehind.view !== 'visible' || seenBehind.hash === '#sortie') steps.fail(`porte : la route sous l'accueil ${JSON.stringify(seenBehind)}`);
  if (seenBehind.garage !== 'ready' && seenBehind.garage !== 'failed') steps.fail(`porte : le garage a été déchargé par la route dessous (${seenBehind.garage})`);
  if (!sameRect(under, garageRect)) steps.fail(`porte : route ${JSON.stringify(under)} ≠ garage ${JSON.stringify(garageRect)}`);
  // La route ne se calcule que dans l'ouverture de la porte : les murs cachent le reste (docs/performance.md).
  const opening = await page.evaluate(() => {
    const view = document.getElementById('view');
    const at = view.getBoundingClientRect();
    const d = document.querySelector('[data-spot="door"]').getBoundingClientRect();
    return { clip: view.dataset.clip?.split(',').map(Number) ?? null, door: [d.left - at.left, d.top - at.top, d.width, d.height], area: at.width * at.height };
  });
  if (!opening.clip) steps.fail('porte : la route sous l’accueil se calcule en entier');
  else {
    const [x, y, w, h] = opening.clip;
    const [dx, dy, dw, dh] = opening.door;
    // Le bouton de la porte est son volume, un peu plus grand à l'écran que le trou du mur.
    const near = 16;
    if (x > dx + near || y > dy + near || x + w < dx + dw - near || y + h < dy + dh - near) steps.fail(`porte : la découpe ${opening.clip} ne couvre pas la porte ${opening.door.map(Math.round)}`);
    if (w * h > opening.area / 2) steps.fail(`porte : la découpe ${opening.clip} prend plus de la moitié de l’écran`);
  }
  // Un autre parcours : la porte se referme, puis se relève sur lui.
  await tap('posterNext');
  await sleep(1500);
  await waitFor(worldBehind, undefined, 150_000);
  await tap('posterPrev');
  await sleep(1500);
  await waitFor(worldBehind, undefined, 150_000);

  // Le départ : « Départ… », puis l'écran Sortie, par le blanc (repli) ou par la porte ouverte sur la route.
  await page.evaluate(() => {
    const white = document.getElementById('departure-white');
    const seen = (globalThis.__whitePeak = { max: 0 });
    new MutationObserver(() => (seen.max = Math.max(seen.max, Number(white.style.opacity) || 0))).observe(white, { attributes: true, attributeFilter: ['style'] });
    // L'interface de l'accueil, effacée au départ, ne reparaît jamais avant que l'écran Sortie l'ait remplacée.
    const home = document.querySelector('.home');
    globalThis.__homeBack = false;
    new MutationObserver(() => {
      if (!home.hasAttribute('data-leaving') && location.hash === '#sortie' && !document.querySelector('[data-view="accueil"]').hidden) globalThis.__homeBack = true;
    }).observe(home, { attributes: true, attributeFilter: ['data-leaving'] });
  });
  await page.locator('#home-ride').click();
  await waitFor(() => document.getElementById('home-ride').hasAttribute('data-departing'), undefined, 5_000);
  const departingLabel = await page.evaluate(() => document.getElementById('home-ride-departing').textContent.trim());
  if (!/Départ/.test(departingLabel)) steps.fail(`départ : libellé « ${departingLabel} »`);
  // Un second toucher sur « Rouler » ne relance rien.
  await page.evaluate(() => document.getElementById('home-ride').click());
  await waitFor(() => location.hash === '#sortie', undefined, 90_000);
  await waitFor(() => document.getElementById('ride-toggle').textContent.trim() === 'Arrêter la sortie', undefined, 30_000);
  await waitFor(() => globalThis.__moulinetteDeparture.phase === 'idle' && Number(document.getElementById('departure-white').style.opacity) === 0, undefined, 30_000);
  await steps.mark('rouler', (s) => (s.hash === '#sortie' ? undefined : `hash ${s.hash}`));
  const end = await page.evaluate(() => ({
    toggle: document.getElementById('ride-toggle').textContent.trim(),
    loadingHidden: document.getElementById('ride-loading').hidden,
    phase: globalThis.__moulinetteDeparture.phase,
    peak: globalThis.__whitePeak.max,
    line: document.getElementById('departure-line').hidden,
  }));
  if (end.toggle !== 'Arrêter la sortie') steps.fail(`rouler : bouton ${end.toggle}`);
  if (await page.evaluate(() => document.getElementById('view').dataset.clip !== undefined)) steps.fail('rouler : l’écran Sortie reste découpé à l’ouverture de la porte');
  if (!end.loadingHidden) steps.fail('rouler : écran de chargement encore visible après le blanc');
  if (end.phase !== 'idle') steps.fail(`rouler : phase ${end.phase}`);
  // Par la porte, pas de blanc du tout ; sans trajet (rendu logiciel), le fondu complet. Rien entre les deux.
  if (end.peak > 0 && end.peak < 0.9) steps.fail(`rouler : le blanc n'est monté qu'à ${end.peak}`);
  const onRide = await rectOf('#view');
  if (!sameRect(onRide, under)) steps.fail(`porte : route en sortie ${JSON.stringify(onRide)} ≠ sous l'accueil ${JSON.stringify(under)}`);
  console.log(`  départ par ${end.peak ? 'le blanc' : 'la porte'}`);
  if (!end.line) steps.fail('rouler : la ligne d’attente est restée');
  if (await page.evaluate(() => globalThis.__homeBack)) steps.fail('rouler : l’interface de l’accueil a reparu avant l’écran Sortie');
  // Le trainer simulé pédale : parti du départ, il ne reste aucune phrase d'attente.
  if (!(await page.evaluate(() => document.getElementById('ride-start-prompt').hidden))) steps.fail('rouler : « Pédale pour partir » est resté');
  // En sortie, la scène du garage sort de la mémoire ; au retour à l'accueil, elle se refait sur un canevas neuf.
  await waitFor(() => !document.querySelector('.home').dataset.garage && !globalThis.__moulinetteGarage?.attached);
  await steps.mark('garage libéré', (s) => (s.garage === undefined && s.attached === false ? undefined : `garage : ${s.garage}, scène branchée : ${s.attached}`));
  await page.evaluate(() => (location.hash = '#accueil'));
  await waitFor(() => !!document.querySelector('.home').dataset.garage, undefined, 60_000);
  await sleep(800);
  // La sortie roule encore : pas d'interrupteur, on ne change pas de sport en route.
  await steps.mark('retour au garage', { garage: /^(ready|failed)$/, spots: 'wardrobe,board,showcase,records,poster,computer,rider', noScroll: true, sportSwitch: false, rideLabel: 'Reprendre' });

  // « Démarrer la séance » prend le même chemin que « Rouler » : on reste au garage le temps du trajet, la séance part sur la route.
  await page.evaluate(() => (location.hash = '#sortie'));
  await waitFor(() => document.getElementById('ride-toggle').textContent.trim() === 'Arrêter la sortie');
  await page.evaluate(() => document.getElementById('ride-toggle').click());
  await waitFor(() => document.getElementById('ride-toggle').textContent.trim() !== 'Arrêter la sortie');
  await page.evaluate(() => (location.hash = '#accueil'));
  await waitFor(() => !!document.querySelector('.home').dataset.garage, undefined, 60_000);
  await page.evaluate(() => document.querySelector('[data-wo="sample:sweet-spot"]')?.click());
  await sleep(500);
  const leftHome = await page.evaluate(() => {
    document.querySelector('.wo-start').click();
    return location.hash === '#sortie';
  });
  if (leftHome) steps.fail('démarrer la séance : écran Sortie tout de suite, sans le trajet dans le garage');
  await waitFor(() => location.hash === '#sortie', undefined, 90_000);
  await waitFor(() => document.getElementById('wo-start')?.hidden === true, undefined, 30_000);
  await steps.mark('séance depuis le garage', { hash: '#sortie' });
  await page.evaluate(() => document.getElementById('wo-stop').click());
  await sleep(500);
  await page.evaluate(() => (location.hash = '#accueil'));
  await waitFor(() => !!document.querySelector('.home').dataset.garage, undefined, 60_000);
  await sleep(800);

  // « Ancien menu » : la page d'avant le garage, et la scène détruite en entier ; au rechargement, rien du garage n'est demandé.
  const classic = () =>
    page.evaluate(() => {
      const seen = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return false;
        const r = el.getBoundingClientRect();
        const st = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && st.display !== 'none' && st.visibility !== 'hidden' && r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
      };
      const phone = matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 600px)').matches;
      const need = ['#home-style-chip', '#home-ride', '#home-title', ...(phone ? ['#home-course-next', '#home-seance-card', '.home-devices-card'] : ['#course-thumbs', '#home-seances', '#home-news-chip', '#home-devices-chip', '[data-view="accueil"] .home-top .account'])];
      const kit = performance.getEntriesByType('resource').filter((e) => /garage-(kit|view)/.test(e.name)).length;
      return {
        missing: need.filter((sel) => !seen(sel)).join(','),
        garageLeft: ['.garage-canvas', '.garage-spots', '.garage-loading', '#garage-menu', '#garage-settings', '#garage-gear', '#garage-wardrobe', '#garage-showcase', '.garage-places', '#garage-computer'].filter((sel) => seen(sel)).join(','),
        scene: !!document.querySelector('.home').dataset.garage || !!globalThis.__moulinetteGarage?.attached,
        noScroll: document.scrollingElement.scrollHeight <= innerHeight + 1 && document.scrollingElement.scrollWidth <= innerWidth + 1,
        kit,
      };
    });
  const expectClassic = async (label, more = {}) => {
    const s = await classic();
    const wrong = Object.entries({ missing: '', garageLeft: '', scene: false, noScroll: true, ...more }).filter(([k, v]) => s[k] !== v);
    if (wrong.length) steps.fail(`${label} : ${wrong.map(([k]) => `${k} = ${s[k]}`).join(', ')}`);
  };
  await page.locator('[data-menu="settings"]').click();
  await panelSettled('garage-settings');
  await page.locator('[data-row="classic"]').click();
  await sleep(600);
  await expectClassic('ancien menu');
  // Ancien menu : pas de scène, donc pas de trajet ; « Rouler » attend le monde, puis le blanc et la sortie. La sortie en cours est arrêtée d'abord.
  await page.evaluate(() => (location.hash = '#sortie'));
  await waitFor(() => document.getElementById('ride-toggle').textContent.trim() === 'Arrêter la sortie');
  await page.evaluate(() => document.getElementById('ride-toggle').click());
  await waitFor(() => document.getElementById('ride-toggle').textContent.trim() !== 'Arrêter la sortie');
  await page.evaluate(() => (location.hash = '#accueil'));
  await waitFor(() => !document.querySelector('[data-view="accueil"]').hidden);
  // Une séance choisie : « Rouler » la lance au coup de pédale ; et le trajet repart du départ.
  await page.evaluate(() => document.querySelector('[data-wo="sample:sweet-spot"]')?.click());
  await sleep(500);
  await page.locator('#home-ride').click();
  await waitFor(() => location.hash === '#sortie', undefined, 90_000);
  await waitFor(() => document.getElementById('ride-toggle').textContent.trim() === 'Arrêter la sortie', undefined, 30_000);
  await sleep(1500);
  if ((await page.evaluate(() => document.getElementById('wo-start')?.hidden)) !== true) steps.fail('rouler avec une séance choisie : la séance n’a pas démarré');
  await waitFor(() => Number(document.getElementById('departure-white').style.opacity) === 0 && !document.getElementById('home-ride').hasAttribute('data-departing'), undefined, 30_000);
  await steps.mark('ancien menu : rouler', { hash: '#sortie' });
  await page.evaluate(() => document.getElementById('wo-stop').click());
  await sleep(500);
  // La distance se lit en sortie libre, la séance arrêtée : en mode séance, le HUD ne l'écrit pas.
  const dist = Number(await page.evaluate(() => document.querySelector('#hud [data-h="dist"]')?.textContent?.replace(',', '.')));
  if (!(dist < 0.2)) steps.fail(`second départ : distance ${dist} km, pas au départ du parcours`);
  await page.evaluate(() => document.getElementById('ride-toggle').click());
  await sleep(500);
  await page.evaluate(() => (location.hash = '#accueil'));
  await waitFor(() => !document.querySelector('[data-view="accueil"]').hidden);
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.home === 'classic' && !document.querySelector('[data-view="accueil"]').hidden, null, { timeout: 60_000 });
  await sleep(1500);
  await expectClassic('ancien menu au rechargement', { kit: 0 });
  await page.locator('#home-style-chip').click();
  await waitFor(() => !!document.querySelector('.home').dataset.garage, undefined, 60_000);
  await sleep(800);
  // La pièce portée au vestiaire est toujours là après le rechargement.
  await steps.mark('retour au garage depuis l’ancien menu', { garage: /^(ready|failed)$/, loading: false, spots: 'wardrobe,board,showcase,records,poster,computer,rider', headerChips: '', noScroll: true, open: '', ...(ready ? { worn: /gants-gris/ } : {}) });

  const failures = [...steps.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  return { trace: { errors, steps: steps.list, log: [] }, failures };
};
