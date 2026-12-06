import { describe, expect, it } from 'vitest';
import { parsePhrase } from '../../../src/vocabulary/steps/phrase';
import { closestType, unknownSlotTypesError, type KnownSlotType, type UnknownSlot } from '../../../src/vocabulary/slots/unknown-slot-types';

const known: KnownSlotType[] = [
  { name: 'int', origin: 'built in' },
  { name: 'word', origin: 'built in' },
  { name: 'customer', origin: 'declared in initSemantics' },
];

function unknownIn(phrase: string, index = 0, location?: string): UnknownSlot {
  const slot = parsePhrase(phrase).slots[index];
  if (slot === undefined) throw new Error('no such slot');
  return { slot, phrase, operation: 'When.ActorPerforms', ...(location === undefined ? {} : { location }) };
}

describe('unknownSlotTypesError', () => {
  it('teaches the rule, locates the placeholder and offers the remedies without guessing one', () => {
    const error = unknownSlotTypesError([unknownIn('{customer} opens warehouse {warehouseId}', 1, 'steps/order.steps.ts:42')], known);

    expect(error.message).toBe(
      [
        'No type named "warehouseId", in placeholder {warehouseId}',
        '  steps/order.steps.ts:42',
        "  When.ActorPerforms('{customer} opens warehouse {warehouseId}', …)",
        '',
        '"{warehouseId}" is shorthand for "{warehouseId:warehouseId}": it needs a type named',
        '"warehouseId", built in or declared in initSemantics.',
        '',
        'Write the type it holds:',
        '  {warehouseId:word}     one word, as in: opens warehouse W-0042',
        '  {warehouseId:string}   a quoted string, as in: opens warehouse "W-0042"',
        '  {warehouseId:text}     any text, up to the next word of the phrase',
        'Or, if warehouseId is an entity of your domain, declare it in initSemantics.',
      ].join('\n'),
    );
  });

  it('offers the nearby type first when the name looks like a typo', () => {
    const error = unknownSlotTypesError([unknownIn('the {custmer} leaves')], known);

    expect(error.message).toContain('Did you mean {customer}? ("customer" is declared in initSemantics)');
  });

  it('keeps the placeholder name when its type is the misspelled part', () => {
    const error = unknownSlotTypesError([unknownIn('after {delay:integer} seconds')], known);

    expect(error.message).toContain('Did you mean {delay:int}? ("int" is built in)');
    expect(error.message).not.toContain('is shorthand');
  });

  it('lists all unknown placeholders in a single error', () => {
    const error = unknownSlotTypesError([unknownIn('opens {warehouseId}'), unknownIn('closes {orderId}')], known);

    expect(error.message.startsWith('2 placeholders name a type that does not exist. Nothing is played.')).toBe(true);
    expect(error.message).toContain('in placeholder {warehouseId}');
    expect(error.message).toContain('in placeholder {orderId}');
  });
});

describe('closestType', () => {
  it('suggests nothing without a close name', () => {
    expect(closestType('warehouseId', known)).toBeUndefined();
  });

  it('recognizes an abbreviation of a longer name', () => {
    expect(closestType('integer', known)?.name).toBe('int');
  });
});
