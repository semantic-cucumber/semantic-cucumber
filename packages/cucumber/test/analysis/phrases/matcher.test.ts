import { describe, expect, it } from 'vitest';
import { parameterNames, phraseSlots, StepMatcher } from '../../../src/analysis/phrases/matcher';

describe('StepMatcher — operation sentences', () => {
  it('matches a typed slot and reads its value', () => {
    const matcher = new StepMatcher();

    expect(matcher.match('retrieves the products of order test-order-001', 'retrieves the products of order {orderId:word}')?.values).toEqual([
      'test-order-001',
    ]);
  });

  it('reads a quoted string without its quotes, as the callback receives it', () => {
    expect(new StepMatcher().match('the label is "a b"', 'the label is {label:string}')?.values).toEqual(['a b']);
  });

  // `{duration}` was known to the run and not to `check`: every built-in type is known to both.
  it('knows the built-in types, as the run does', () => {
    const matcher = new StepMatcher();

    expect(matcher.match('the request was opened 8 days ago', 'the request was opened {openedAt:instant}')?.values).toEqual(['8 days ago']);
    expect(matcher.match('the order was placed just now', 'the order was placed {placedAt:instant}')?.values).toEqual(['just now']);
    expect(matcher.match('an address kept for 3 days', 'an address kept for {keptFor:duration}')?.values).toEqual(['3 days']);
    expect(matcher.matches('the request was opened 8 dayz ago', 'the request was opened {openedAt:instant}')).toBe(false);
    expect(matcher.match('order "o-1" holds "hash-2"', 'order {order:scope} holds {hash:resource}')?.values).toEqual(['o-1', 'hash-2']);
    expect(matcher.unknownTypes('order {order:scope} holds {hash:resource} since {d:duration}, {at:instant}')).toEqual([]);
  });

  // The editor underlines the misspelt instant alone, not the whole step no definition reads.
  it('tells where a step writes the instants of a phrase, and whether each reads as one', () => {
    const matcher = new StepMatcher();
    const phrase = 'the order {orderId:string} was placed {placedAt:instant}, and paid {paidAt:instant}';

    expect(matcher.writtenInstants('the order "o-1" was placed 8 dayz ago, and paid just now', phrase)).toEqual([
      { start: 27, end: 37, written: '8 dayz ago', readable: false },
      { start: 48, end: 56, written: 'just now', readable: true },
    ]);
    expect(matcher.writtenInstants('nothing like it', phrase)).toBeUndefined();
    expect(matcher.writtenInstants('the order "o-1" was placed', 'the order {orderId:string} was placed')).toBeUndefined();
  });

  // A suite's own instant reads its own grammar: the library's advice on how to write one would be wrong there.
  it('leaves the instants of a phrase alone when the suite declared its own instant type', () => {
    const matcher = new StepMatcher([{ name: 'instant', regexp: '\\d{4}-\\d{2}-\\d{2}' }]);

    expect(matcher.writtenInstants('the order was placed 2026-1-27', 'the order was placed {placedAt:instant}')).toBeUndefined();
  });

  it('gives way to a type of the same name the suite declared', () => {
    const matcher = new StepMatcher([{ name: 'duration', regexp: '\\d+h' }]);

    expect(matcher.matches('opened 3h ago', 'opened {d:duration} ago')).toBe(true);
    expect(matcher.matches('opened 8 days ago', 'opened {d:duration} ago')).toBe(false);
  });

  it('matches a choice written in the sentence', () => {
    const matcher = new StepMatcher();
    const phrase = "the order history of {account:(customer's|another)} account";

    expect(matcher.match("the order history of customer's account", phrase)?.values).toEqual(["customer's"]);
    expect(matcher.matches('the order history of my account', phrase)).toBe(false);
  });

  it('recognises an actor by its type designation or by an introduced name', () => {
    const matcher = new StepMatcher([], ['customer', 'merchandiser']);

    expect(matcher.match('the merchandiser leaves', 'the {who:actor} leaves')?.values).toEqual(['merchandiser']);
    expect(matcher.match('customer opens', '{customer} opens')?.values).toEqual(['customer']);
    expect(matcher.match('Bob opens', '{customer} opens')?.values).toEqual(['Bob']);
    expect(matcher.isActorType('customer')).toBe(true);
    expect(matcher.isActorType('word')).toBe(false);
  });

  it('keeps the regex the suite declared for a named type', () => {
    const matcher = new StepMatcher([{ name: 'verb', regexp: 'GET|POST' }]);

    expect(matcher.matches('calls GET', 'calls {verb}')).toBe(true);
    expect(matcher.matches('calls DELETE', 'calls {verb}')).toBe(false);
  });

  it('still matches a bare Cucumber step with {}', () => {
    expect(new StepMatcher().matches('anything goes', '{} goes')).toBe(true);
  });
});

describe('StepMatcher — a type nobody defines', () => {
  it('in analysis, does not compile the sentence and names the missing type', () => {
    const matcher = new StepMatcher();

    expect(matcher.matches('the order history of Acme Store is empty', 'the order history of {shop} is empty')).toBe(false);
    expect(matcher.unknownTypes('the order history of {shop} is empty')).toEqual(['shop']);
  });

  it('at run time, matches the sentence anyway, over several words', () => {
    const matcher = new StepMatcher([], [], 'lenient');

    expect(matcher.matches('the order history of Acme Store is empty', 'the order history of {shop} is empty')).toBe(true);
    expect(matcher.unknownTypes('the order history of {shop} is empty')).toEqual(['shop']);
  });

  it('the lenient fallback does not replace a type the project defined', () => {
    const matcher = new StepMatcher([{ name: 'shop', regexp: '[A-Z]\\w+ Store' }], [], 'lenient');

    expect(matcher.matches('the order history of Acme Store is empty', 'the order history of {shop} is empty')).toBe(true);
    expect(matcher.matches('the order history of acme is empty', 'the order history of {shop} is empty')).toBe(false);
    expect(matcher.unknownTypes('the order history of {shop} is empty')).toEqual([]);
  });

  it('a guessed type stays reported for later sentences using it', () => {
    const matcher = new StepMatcher([], [], 'lenient');
    matcher.matches('the order history of Acme is empty', 'the order history of {shop} is empty');

    expect(matcher.unknownTypes('{shop} owns an order history')).toEqual(['shop']);
  });
});

describe('phraseSlots', () => {
  it('returns the name and type of each slot, no type for a choice', () => {
    expect(phraseSlots('{who:actor} gives {count:int} to {account:(a|b)}')).toEqual([
      { name: 'who', typeName: 'actor' },
      { name: 'count', typeName: 'int' },
      { name: 'account' },
    ]);
  });

  it('names the slots, the callback keys', () => {
    expect(parameterNames('{customer} opens {warehouseId:word}')).toEqual(['customer', 'warehouseId']);
  });
});
