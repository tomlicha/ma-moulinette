/** Des lettres carrées de trois colonnes sur cinq rangées, pour les panneaux et les enseignes : des cases seules. */

const LETTERS: Record<string, string> = {
  A: '010101111101101',
  C: '111100100100111',
  D: '110101101101110',
  E: '111100110100111',
  F: '111100110100100',
  I: '111010010010111',
  N: '110101101101101',
  O: '111101101101111',
  P: '111101111100100',
  R: '110101110101101',
  S: '111100111001111',
  T: '111010010010010',
  U: '101101101101111',
  V: '101101101101010',
};
/** Accents : leurs cases au-dessus de la lettre (rangées -2 et -1). */
const ACCENTS: Record<string, readonly (readonly [number, number])[]> = {
  É: [[1, -1], [2, -2]],
  Ê: [[0, -1], [1, -2], [2, -1]],
};

/** Les cases peintes de `text` (colonne vers la droite, rangée vers le bas) et sa largeur en colonnes. */
export function blockText(text: string): { cells: [number, number][]; width: number } {
  const cells: [number, number][] = [];
  [...text].forEach((char, k) => {
    const bits = LETTERS[char === 'É' || char === 'Ê' ? 'E' : char];
    if (!bits) throw new Error(`lettre inconnue : ${char}`);
    [...bits].forEach((bit, i) => bit === '1' && cells.push([k * 4 + (i % 3), Math.floor(i / 3)]));
    for (const [c, r] of ACCENTS[char] ?? []) cells.push([k * 4 + c, r]);
  });
  return { cells, width: text.length * 4 - 1 };
}
