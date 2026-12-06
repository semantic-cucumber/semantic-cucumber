import { camelCase, wordsOf } from './naming';

/** Articles, which a name reads as well without, in the languages a description is usually written in. */
const SMALL_WORDS = new Set(['a', 'an', 'the', 'of', 'le', 'la', 'les', 'l', 'un', 'une', 'des', 'du', 'de', 'd']);

export const USE_CASE_NAME = /^[A-Za-z_$][\w$]*$/;

/** `Passer une commande` → `passerCommande`: a proposal, which the person accepts or types over. */
export function useCaseNameOf(description: string): string {
  const words = wordsOf(withoutAccents(description)).filter((word) => !SMALL_WORDS.has(word));
  const firstLetter = words.findIndex((word) => /^[a-z]/.test(word));
  return firstLetter === -1 ? '' : camelCase(words.slice(firstLetter).join(' '));
}

function withoutAccents(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '');
}
