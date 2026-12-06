import type { Slot } from '../steps/phrase';

export type SlotTypeOrigin = 'built in' | 'declared in initSemantics' | 'declared by defineParameterType';

export interface KnownSlotType {
  readonly name: string;
  readonly origin: SlotTypeOrigin;
}

/** A placeholder whose type no one declares, where it is written. */
export interface UnknownSlot {
  readonly slot: Slot;
  readonly phrase: string;
  /** `When.ActorPerforms`, as the step is written. */
  readonly operation: string;
  readonly location?: string;
}

/**
 * The single error listing every placeholder without a type.
 *
 * It teaches the rule and offers the remedies without guessing one: at definition time the
 * library does not see the features, so it cannot tell a word from a quoted string. "Did you
 * mean" is kept for typos only, a name close to a known type.
 */
export function unknownSlotTypesError(unknown: readonly UnknownSlot[], known: readonly KnownSlotType[]): Error {
  const blocks = unknown.map((entry) => describe(entry, known));
  const title = unknown.length === 1 ? '' : `${unknown.length} placeholders name a type that does not exist. Nothing is played.\n\n`;
  return new Error(`${title}${blocks.join('\n\n')}`);
}

function describe({ slot, phrase, operation, location }: UnknownSlot, known: readonly KnownSlotType[]): string {
  const typeName = slot.type.kind === 'named' ? slot.type.name : '';
  const shorthand = slot.written === `{${slot.name}}`;
  const lines = [`No type named "${typeName}", in placeholder ${slot.written}`];
  if (location !== undefined) lines.push(`  ${location}`);
  lines.push(`  ${operation}('${phrase}', …)`, '');

  if (shorthand) {
    lines.push(
      `"{${slot.name}}" is shorthand for "{${slot.name}:${slot.name}}": it needs a type named`,
      `"${slot.name}", built in or declared in initSemantics.`,
      '',
    );
  }

  const near = closestType(typeName, known);
  if (near !== undefined) lines.push(`Did you mean {${shorthand ? near.name : `${slot.name}:${near.name}`}}? ("${near.name}" is ${near.origin})`);

  const before = wordsBefore(phrase, slot.written);
  lines.push(
    'Write the type it holds:',
    `  {${slot.name}:word}     one word, as in: ${before}W-0042`,
    `  {${slot.name}:string}   a quoted string, as in: ${before}"W-0042"`,
    `  {${slot.name}:text}     any text, up to the next word of the phrase`,
    `Or, if ${typeName} is an entity of your domain, declare it in initSemantics.`,
  );
  return lines.join('\n');
}

/** The two words written before the placeholder, to show a value in its place. */
function wordsBefore(phrase: string, written: string): string {
  const head = phrase.slice(0, phrase.indexOf(written)).replace(/\{[^}]*\}/g, '…').trimEnd();
  const words = head.split(/\s+/).filter(Boolean).slice(-2);
  return words.length === 0 ? '' : `${words.join(' ')} `;
}

/** A known type the name is a typo of: within two edits, or the start of a longer name (`integer` → `int`). */
export function closestType(name: string, known: readonly KnownSlotType[]): KnownSlotType | undefined {
  const lowered = name.toLowerCase();
  const scored = known
    .map((type) => ({ type, distance: editDistance(lowered, type.name.toLowerCase()) }))
    .filter(({ type, distance }) => distance <= 2 || isAbbreviationOf(type.name.toLowerCase(), lowered))
    .sort((a, b) => a.distance - b.distance);
  return scored[0]?.type;
}

function isAbbreviationOf(short: string, long: string): boolean {
  return short.length >= 3 && long.length > short.length && long.startsWith(short);
}

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let row = 1; row <= a.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= b.length; column += 1) {
      const substitution = (previous[column - 1] ?? 0) + (a[row - 1] === b[column - 1] ? 0 : 1);
      current.push(Math.min((previous[column] ?? 0) + 1, (current[column - 1] ?? 0) + 1, substitution));
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
}
