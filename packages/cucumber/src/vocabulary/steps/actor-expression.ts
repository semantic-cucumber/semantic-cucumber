// Built in one place because Cucumber at run time and the static analysis must match sentences exactly alike.

/**
 * A named actor starts with a capital, like "Alice". Narrow on purpose: a wider expression swallowed half the sentence
 * (`customer with access to order` was taken for an actor).
 */
export const NAMED_ACTOR = '[A-Z][A-Za-z0-9_-]*';

/** Declared types first, longest first ("internal service" must win over "service"), then proper names. */
export function actorExpression(typeNames: readonly string[]): string {
  return [...actorTypeAlternation(typeNames).split('|').filter(Boolean), NAMED_ACTOR].join('|');
}

export function actorTypeAlternation(typeNames: readonly string[]): string {
  return [...typeNames]
    .sort((a, b) => b.length - a.length)
    .map(escape)
    .join('|');
}

function escape(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
