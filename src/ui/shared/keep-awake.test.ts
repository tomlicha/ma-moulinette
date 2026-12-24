import { describe, expect, it, vi } from 'vitest';
import { createKeepAwake, type WakeEnv } from './keep-awake';

function fakeDoc() {
  const listeners: Record<string, (() => void)[]> = {};
  const doc = {
    visibilityState: 'visible' as DocumentVisibilityState,
    addEventListener: (t: string, f: () => void) => void (listeners[t] ??= []).push(f),
    show(state: DocumentVisibilityState) {
      doc.visibilityState = state;
      listeners['visibilitychange']?.forEach((f) => f());
    },
    touch() {
      listeners['pointerdown']?.forEach((f) => f());
    },
  };
  return doc;
}

function fakeWakeLock() {
  const live: { released: boolean; fire(): void }[] = [];
  return {
    live,
    request: vi.fn(async () => {
      let onRelease = () => {};
      const s = {
        released: false,
        release: async () => { s.released = true; onRelease(); },
        addEventListener: (_t: 'release', f: () => void) => void (onRelease = f),
        fire: () => { s.released = true; onRelease(); },
      };
      live.push(s);
      return s;
    }),
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('createKeepAwake', () => {
  it('navigateur : retrait en boucle par le système, trois reprises puis on attend un geste', async () => {
    const doc = fakeDoc();
    const wl = fakeWakeLock();
    const k = createKeepAwake({ wakeLock: wl, document: doc } as unknown as WakeEnv);
    await k.set(true);
    for (let i = 0; i < 6; i++) {
      wl.live.at(-1)!.fire();
      await flush();
    }
    expect(wl.request).toHaveBeenCalledTimes(4);
    doc.touch();
    await flush();
    expect(wl.request).toHaveBeenCalledTimes(5);
  });

  it("navigateur : l'événement de retrait arrive après le retour au premier plan, le verrou est quand même repris", async () => {
    const doc = fakeDoc();
    const wl = fakeWakeLock();
    const k = createKeepAwake({ wakeLock: wl, document: doc } as unknown as WakeEnv);
    await k.set(true);
    doc.show('hidden');
    doc.show('visible');
    await flush();
    wl.live[0]!.fire(); // retrait tardif de l'ancien verrou : le nouveau ne doit pas être perdu
    await flush();
    expect(wl.request).toHaveBeenCalledTimes(2);
    expect(wl.live[1]!.released).toBe(false);
  });

  it('coquille native : passe par le plugin', async () => {
    const native = { keepAwake: vi.fn(async () => {}) };
    const k = createKeepAwake({ native, document: fakeDoc() } as unknown as WakeEnv);
    await k.set(true);
    await k.set(true);
    await k.set(false);
    expect(native.keepAwake.mock.calls).toEqual([[{ on: true }], [{ on: false }]]);
  });

  it('navigateur : prend le verrou, le reprend au retour au premier plan, le rend à la demande', async () => {
    const doc = fakeDoc();
    const wl = fakeWakeLock();
    const k = createKeepAwake({ wakeLock: wl, document: doc } as unknown as WakeEnv);
    await k.set(true);
    expect(wl.request).toHaveBeenCalledTimes(1);
    // Page en arrière-plan : le navigateur relâche le verrou ; au retour, on le reprend.
    doc.visibilityState = 'hidden';
    wl.live[0]!.fire();
    doc.show('visible');
    await flush();
    expect(wl.request).toHaveBeenCalledTimes(2);
    await k.set(false);
    expect(wl.live[1]!.released).toBe(true);
    doc.show('hidden');
    doc.show('visible');
    await flush();
    expect(wl.request).toHaveBeenCalledTimes(2);
  });

  it('navigateur : verrou retiré par le système page visible, redemandé au prochain toucher', async () => {
    const doc = fakeDoc();
    const wl = fakeWakeLock();
    const k = createKeepAwake({ wakeLock: wl, document: doc } as unknown as WakeEnv);
    await k.set(true);
    wl.live[0]!.fire(); // économie d'énergie : la page reste visible, le verrou est redemandé aussitôt
    await flush();
    expect(wl.request).toHaveBeenCalledTimes(2);
    doc.touch(); // verrou tenu : rien à redemander
    await flush();
    expect(wl.request).toHaveBeenCalledTimes(2);
    await k.set(false);
    doc.touch();
    await flush();
    expect(wl.request).toHaveBeenCalledTimes(2);
  });

  it('navigateur : retrait en boucle par le système, trois reprises puis on attend un geste', async () => {
    const doc = fakeDoc();
    const wl = fakeWakeLock();
    const k = createKeepAwake({ wakeLock: wl, document: doc } as unknown as WakeEnv);
    await k.set(true);
    for (let i = 0; i < 6; i++) {
      wl.live.at(-1)!.fire();
      await flush();
    }
    expect(wl.request).toHaveBeenCalledTimes(4);
    doc.touch();
    await flush();
    expect(wl.request).toHaveBeenCalledTimes(5);
  });

  it("navigateur : l'événement de retrait arrive après le retour au premier plan, le verrou est quand même repris", async () => {
    const doc = fakeDoc();
    const wl = fakeWakeLock();
    const k = createKeepAwake({ wakeLock: wl, document: doc } as unknown as WakeEnv);
    await k.set(true);
    doc.show('hidden');
    doc.show('visible');
    await flush();
    wl.live[0]!.fire(); // retrait tardif de l'ancien verrou : le nouveau ne doit pas être perdu
    await flush();
    expect(wl.request).toHaveBeenCalledTimes(2);
    expect(wl.live[1]!.released).toBe(false);
  });

  it('coquille native : pas de Wake Lock web en doublon', async () => {
    const doc = fakeDoc();
    const wl = fakeWakeLock();
    const native = { keepAwake: vi.fn(async () => {}) };
    const k = createKeepAwake({ native, wakeLock: wl, document: doc } as unknown as WakeEnv);
    await k.set(true);
    doc.show('visible');
    doc.touch();
    await flush();
    expect(wl.request).not.toHaveBeenCalled();
  });

  it('Bluefy : garde l’écran par son appel, le redemande au retour et au toucher, le rend, sans signaler le verrou refusé', async () => {
    const doc = fakeDoc();
    const screenDim = { setScreenDimEnabled: vi.fn() };
    const wakeLock = { request: vi.fn(async () => { throw new Error('Permission was denied'); }) };
    const log = vi.fn();
    const k = createKeepAwake({ wakeLock, screenDim, document: doc, log } as unknown as WakeEnv);
    await k.set(true);
    doc.show('hidden');
    doc.show('visible');
    doc.touch();
    await flush();
    await k.set(false);
    doc.touch();
    expect(screenDim.setScreenDimEnabled.mock.calls).toEqual([[false], [false], [false], [true]]);
    expect(log.mock.calls).toEqual([['écran allumé : demandé à Bluefy']]);
  });

  it('Bluefy qui refuse son propre appel : le journal le dit', async () => {
    const log = vi.fn();
    const screenDim = { setScreenDimEnabled: async () => { throw new Error('non'); } };
    const k = createKeepAwake({ screenDim, document: fakeDoc(), log } as unknown as WakeEnv);
    await k.set(true);
    expect(log).toHaveBeenCalledWith('écran allumé : refusé par Bluefy (non)', 'info');
  });

  it('un verrou refusé par le navigateur est noté sans valoir un rapport', async () => {
    const log = vi.fn();
    const wakeLock = { request: async () => { throw new Error('The requesting page is not visible'); } };
    const k = createKeepAwake({ wakeLock, document: fakeDoc(), log } as unknown as WakeEnv);
    await k.set(true);
    expect(log).toHaveBeenCalledWith('écran allumé : refusé (The requesting page is not visible)', 'info');
  });

  it('sans API : ne fait rien, sans erreur', async () => {
    const k = createKeepAwake({ document: fakeDoc() } as unknown as WakeEnv);
    await k.set(true);
    expect(k.wanted).toBe(true);
  });
});
