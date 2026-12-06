import { describe, expect, it } from 'vitest';
import { inferPhrase, inferPhraseAmong, openToAnyActor, phrasePattern, retype } from '../../../src/authoring/planning/phrase-inference';

const patternOf = (step: string, actorTypes: readonly string[] = []) => phrasePattern(inferPhrase(step, actorTypes));

describe('the phrase a definition takes from a step as written', () => {
  it('makes a value of a quoted text and of a number, named neutrally rather than after a word nearby', () => {
    expect(patternOf('the notification toast remains visible for "7" seconds')).toBe('the notification toast remains visible for {value:string} seconds');
    expect(patternOf('the cart holds 3 orders')).toBe('the cart holds {value:int} orders');
  });

  it('makes a single float of a decimal number, and keeps an integer that ends a sentence an int', () => {
    expect(patternOf('the catalog sells "mug-blue" at 12.90')).toBe('the catalog sells {value:string} at {value2:float}');
    expect(inferPhrase('the order is recorded at 12.90 per unit', []).slots).toEqual([{ name: 'value', type: 'float', value: '12.90' }]);
    expect(patternOf('the cart holds 3.')).toBe('the cart holds {value:int}.');
  });

  it('reads an apostrophe inside a word as text, not as the quote of a value', () => {
    const phraseOf = (step: string) => phrasePattern(inferPhrase(step, []));

    expect(phraseOf(`le catalogue vend l'article "mug-blue" à l'unité`)).toBe("le catalogue vend l'article {value:string} à l'unité");
    expect(phraseOf("the customer's cart holds the item's price")).toBe("the customer's cart holds the item's price");
    expect(phraseOf("l'article n'est pas vendu")).toBe("l'article n'est pas vendu");
  });

  it('reads it so after a letter whose accent is written apart', () => {
    const step = "the cafe\u0301's cart holds the customers' orders";

    expect(phrasePattern(inferPhrase(step, []))).toBe(step);
  });

  it('still reads a text between single quotes as a value, an apostrophe elsewhere in the step or not', () => {
    const phraseOf = (step: string) => phrasePattern(inferPhrase(step, []));

    expect(phraseOf("the label 'gift' is set")).toBe('the label {value:string} is set');
    expect(phraseOf("the customer's label 'gift' is set")).toBe("the customer's label {value:string} is set");
    expect(phraseOf("l'étiquette 'cadeau' est posée sur l'article")).toBe("l'étiquette {value:string} est posée sur l'article");
    expect(phraseOf("the label is ''")).toBe('the label is {value:string}');
  });

  it('numbers the values in the order of the step', () => {
    const phrase = inferPhrase('the order "o-1" ships 2 parcels to "Lyon"', []);

    expect(phrasePattern(phrase)).toBe('the order {value:string} ships {value2:int} parcels to {value3:string}');
    expect(phrase.slots.map((slot) => slot.value)).toEqual(['o-1', '2', 'Lyon']);
  });

  it('retypes the values the author points at: the resource, the scope', () => {
    expect(phrasePattern(retype(inferPhrase('a pending request "h-1" on order "o-1"', []), { 0: 'resource', 1: 'scope' }))).toBe('a pending request {value:resource} on order {value2:scope}');
  });

  it('reads a declared actor type as the actor, whatever its neighbours', () => {
    expect(patternOf('the customer pays "12" euros', ['customer'])).toBe('the {customer} pays {value:string} euros');
  });

  it('leaves the rest of the step as text, escaped where an expression reads syntax', () => {
    expect(patternOf('the total (with taxes) is shown')).toBe('the total \\(with taxes\\) is shown');
  });
});

describe('the phrase of a step whose actors are told by where the step names them', () => {
  const alice = (step: string) => ({ start: step.indexOf('Alice'), end: step.indexOf('Alice') + 'Alice'.length, typeName: 'customer' });

  it('reads the first actor named outside a value as the slot of its type', () => {
    const step = 'the order "o-1" of Alice is placed';

    expect(phrasePattern(inferPhraseAmong(step, [alice(step)]))).toBe('the order {value:string} of {customer} is placed');
  });

  it('never reads as the actor a name a value holds', () => {
    const step = 'the order is placed by "Alice"';

    expect(phrasePattern(inferPhraseAmong(step, [alice(step)]))).toBe('the order is placed by {value:string}');
  });
});

describe('the slot of the actor of a step', () => {
  it('is named after its type, so that its callback reads the actor as that type', () => {
    expect(phrasePattern(inferPhrase('the customer pays', ['customer']))).toBe('the {customer} pays');
  });

  it('keeps the name actor for a type of several words, which cannot name a slot', () => {
    expect(phrasePattern(inferPhrase('the support agent answers', ['support agent']))).toBe('the {actor} answers');
  });

  it('opens to any actor when asked, its values untouched: the scenario says who acts, a refused one included', () => {
    const open = openToAnyActor(inferPhrase('the customer pays "12" euros', ['customer']));

    expect(phrasePattern(open)).toBe('the {actor} pays {value:string} euros');
    expect(open.slots).toEqual([
      { name: 'actor', type: 'actor', value: 'customer' },
      { name: 'value', type: 'string', value: '12' },
    ]);
  });
});
