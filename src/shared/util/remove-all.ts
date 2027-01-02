/** Retire `pattern` (drapeau `g`) jusqu'à ce qu'il n'en reste rien : un retrait peut faire réapparaître le motif. */
export function removeAll(text: string, pattern: RegExp): string {
  let left = text;
  let before: string;
  do {
    before = left;
    left = left.replace(pattern, '');
  } while (left !== before);
  return left;
}
