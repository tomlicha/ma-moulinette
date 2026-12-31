export interface PosterPlatform {
  canShare(file: File): boolean;
  share(file: File): Promise<'shared' | 'cancelled' | 'refused'>;
  /** `false` : rien ici ne sait télécharger. */
  save(file: File): boolean;
}

/** Ce que remettre une image demande au navigateur : la feuille de partage, ou un téléchargement. */
export function posterPlatform(env: {
  nav: Partial<Pick<Navigator, 'share' | 'canShare'>>;
  doc: Document;
  /** Un écran qu'on touche : là, on partage plutôt qu'on ne télécharge. */
  touch(): boolean;
  /** Dans l'application iPhone et iPad. */
  native(): boolean;
}): PosterPlatform {
  return {
    canShare: (file) => env.touch() && typeof env.nav.share === 'function' && env.nav.canShare?.({ files: [file] }) === true,
    share: (file) =>
      env.nav.share!({ files: [file] }).then(
        () => 'shared' as const,
        (e: unknown) => ((e as Error).name === 'AbortError' ? ('cancelled' as const) : ('refused' as const)),
      ),
    save(file) {
      if (env.native()) return false; // la WebView ignore les liens de téléchargement
      const url = URL.createObjectURL(file);
      const a = env.doc.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000); // libérer tout de suite peut interrompre le téléchargement
      return true;
    },
  };
}
