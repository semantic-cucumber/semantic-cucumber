/** A message whose wording depends on a `count` parameter, chosen by `Intl.PluralRules`. */
export type PluralMessage = Readonly<Partial<Record<Intl.LDMLPluralRule, string>>> & { readonly other: string };

export type Message = string | PluralMessage;

export type Catalog<Key extends string = string> = Readonly<Record<Key, Message>>;

const PLACEHOLDER = /\{\{|\}\}|\{(\w+)\}/g;

export function isPluralMessage(message: Message): message is PluralMessage {
  return typeof message !== 'string';
}

export function placeholderNames(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].flatMap((match) => (match[1] === undefined ? [] : [match[1]]));
}

/** Every wording of a message: one for a plain message, one per plural category otherwise. */
export function wordingsOf(message: Message): string[] {
  return isPluralMessage(message) ? Object.values(message).filter((text): text is string => text !== undefined) : [message];
}
