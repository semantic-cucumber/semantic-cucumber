import { isPluralMessage, placeholderNames, wordingsOf, type Catalog, type Message } from './message';

/**
 * What a translation lacks or adds compared with the reference catalog. The compiler already
 * catches a missing key; it cannot see a placeholder dropped or misspelled inside a wording.
 */
export function catalogDifferences(reference: Catalog, translation: Catalog): string[] {
  const referenceKeys = Object.keys(reference);
  const translationKeys = new Set(Object.keys(translation));
  return [
    ...referenceKeys.filter((key) => !translationKeys.has(key)).map((key) => `"${key}" is missing`),
    ...[...translationKeys].filter((key) => !(key in reference)).map((key) => `"${key}" is unknown to the reference`),
    ...referenceKeys
      .filter((key) => translationKeys.has(key))
      .flatMap((key) => messageDifferences(key, reference[key] as Message, translation[key] as Message)),
  ];
}

function messageDifferences(key: string, reference: Message, translation: Message): string[] {
  if (isPluralMessage(reference) !== isPluralMessage(translation)) {
    return [`"${key}" is ${isPluralMessage(reference) ? 'plural' : 'not plural'} in the reference`];
  }
  const expected = placeholdersOf(reference);
  const actual = placeholdersOf(translation);
  const missing = [...expected].filter((name) => !actual.has(name));
  const unknown = [...actual].filter((name) => !expected.has(name));
  return [
    ...missing.map((name) => `"${key}" lacks the placeholder {${name}}`),
    ...unknown.map((name) => `"${key}" has the unknown placeholder {${name}}`),
  ];
}

function placeholdersOf(message: Message): Set<string> {
  return new Set(wordingsOf(message).flatMap(placeholderNames));
}
