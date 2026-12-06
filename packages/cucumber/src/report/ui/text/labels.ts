/** Code identifier to display label: split camelCase/snake/kebab, then sentence-case. */
export function readableLabel(identifier: string): string {
  return String(identifier)
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/^./, (character) => character.toUpperCase());
}

/** A variable scope is shown as its phrase, never its value: its parameters read named, not as Cucumber writes them. */
export function phraseWithNamedParameters(phrase: string): string {
  return phrase.replace(/\{([^{}:]+)(?::[^{}]*)?\}/g, '‹$1›');
}
