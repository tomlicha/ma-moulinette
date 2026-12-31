import { describe, expect, it, vi } from 'vitest';
import { posterPlatform } from './poster-platform';

const file = new File(['png'], 'affiche.png', { type: 'image/png' });

function env(over: { touch?: boolean; native?: boolean; share?: () => Promise<void>; canShare?: boolean } = {}) {
  const link = { href: '', download: '', click: vi.fn() };
  const nav = { share: vi.fn(over.share ?? (async () => undefined)), canShare: vi.fn(() => over.canShare ?? true) };
  const platform = posterPlatform({ nav, doc: { createElement: () => link } as unknown as Document, touch: () => over.touch ?? true, native: () => over.native ?? false });
  return { platform, nav, link };
}

describe('posterPlatform', () => {
  it('la feuille de partage : sur un écran tactile qui sait partager un fichier', () => {
    expect(env().platform.canShare(file)).toBe(true);
    expect(env({ touch: false }).platform.canShare(file)).toBe(false);
    expect(env({ canShare: false }).platform.canShare(file)).toBe(false);
    const bare = posterPlatform({ nav: {}, doc: {} as Document, touch: () => true, native: () => false });
    expect(bare.canShare(file)).toBe(false);
  });

  it('partage le fichier seul, et dit s’il a été refermé ou refusé', async () => {
    const ok = env();
    expect(await ok.platform.share(file)).toBe('shared');
    expect(ok.nav.share).toHaveBeenCalledWith({ files: [file] });
    const fail = (name: string) => env({ share: async () => Promise.reject(Object.assign(new Error(), { name })) }).platform.share(file);
    expect(await fail('AbortError')).toBe('cancelled');
    expect(await fail('NotAllowedError')).toBe('refused');
    // La feuille est déjà ouverte : surtout pas un fichier en plus.
    expect(await fail('InvalidStateError')).toBe('busy');
    expect(await env({ share: async () => Promise.reject(undefined) }).platform.share(file)).toBe('refused');
  });

  it('dans l’application, la feuille de partage sert aussi avec une souris ou un pavé : rien d’autre n’y remet l’image', () => {
    expect(env({ touch: false, native: true }).platform.canShare(file)).toBe(true);
  });

  it('télécharge sous son nom', () => {
    const { platform, link } = env();
    expect(platform.save(file)).toBe(true);
    expect(link.download).toBe('affiche.png');
    expect(link.href).toMatch(/^blob:/);
    expect(link.click).toHaveBeenCalledTimes(1);
  });

  it('dans l’application, un lien ne télécharge rien : on ne le prétend pas', () => {
    const { platform, link } = env({ native: true });
    expect(platform.save(file)).toBe(false);
    expect(link.click).not.toHaveBeenCalled();
  });
});
