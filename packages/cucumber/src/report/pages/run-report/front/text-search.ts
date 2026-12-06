/**
 * Whether what a reader typed finds an item of a list: every word of it somewhere in the item's fields,
 * case and accents aside — « panier » finds « Panier », « reserve » finds « réservé ». Nothing typed finds everything.
 */
export function textMatches(query: string, fields: readonly (string | undefined)[]): boolean {
  const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/gu, '').toLowerCase();
  const words = fold(query).split(/\s+/u).filter((word) => word !== '');
  const haystack = fold(fields.filter((field) => field !== undefined).join(' '));
  return words.every((word) => haystack.includes(word));
}
