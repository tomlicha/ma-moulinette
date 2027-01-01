/** Un texte venu d'ailleurs (nom de coureur, d'appareil) avant de l'écrire dans du HTML, contenu ou attribut entre guillemets. */
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
