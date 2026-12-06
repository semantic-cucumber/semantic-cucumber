import { describe, expect, it } from 'vitest';
import { withCheckVerb } from '../../../src/authoring/source/written-checks';

const STEPS = `import { Then, within } from '@semantic-cucumber/cucumber';
import { shopStorage } from '../semantics/storage';

Then.Fact('the browser keeps {quantity:int} {sku:string} in the cart').holdsIn(shopStorage.keys.cart, within('5s'), (lines, { quantity, sku }) =>
  lines.should.contain({ sku, quantity }),
);

Then.Fact('the browser keeps {quantity:int} {sku:string} for later')
  .holdsIn(shopStorage.keys.savedForLater, within('5s'), (lines, { quantity, sku }) => lines.should.contain({ sku, quantity }))
  .holdsIn(shopStorage.keys.cart, (lines) => lines);
`;

describe('the verb of a check of a definition, written anew', () => {
  it('changes the verb of the check that reads the place named, in the definition of the phrase given', () => {
    const written = withCheckVerb(STEPS, { phrase: 'the browser keeps {quantity:int} {sku:string} in the cart', verb: 'holdsIn', observes: 'shopStorage.keys.cart' }, 'changedIn');

    expect(written).toBe(STEPS.replace(".holdsIn(shopStorage.keys.cart, within('5s')", ".changedIn(shopStorage.keys.cart, within('5s')"));
  });

  it('leaves the other checks of the definition as they are', () => {
    const written = withCheckVerb(STEPS, { phrase: 'the browser keeps {quantity:int} {sku:string} for later', verb: 'holdsIn', observes: 'shopStorage.keys.cart' }, 'changedIn');

    expect(written).toBe(STEPS.replace('.holdsIn(shopStorage.keys.cart, (lines) => lines)', '.changedIn(shopStorage.keys.cart, (lines) => lines)'));
  });

  it('writes nothing when the definition of that phrase has no such check, or no definition has that phrase', () => {
    expect(withCheckVerb(STEPS, { phrase: 'the browser keeps {quantity:int} {sku:string} in the cart', verb: 'holdsIn', observes: 'shopStorage.keys.savedForLater' }, 'changedIn')).toBeUndefined();
    expect(withCheckVerb(STEPS, { phrase: 'the browser keeps a cart', verb: 'holdsIn', observes: 'shopStorage.keys.cart' }, 'changedIn')).toBeUndefined();
  });

  it('takes for no check the same words written in a comment or in a phrase', () => {
    const commented = `// Then.Fact('kept').holdsIn(shopStorage.keys.cart, () => 1);\nThen.Fact('say .holdsIn(shopStorage.keys.cart) aloud').holdsIn(other, () => 1);\n`;

    expect(withCheckVerb(commented, { phrase: 'kept', verb: 'holdsIn', observes: 'shopStorage.keys.cart' }, 'changedIn')).toBeUndefined();
    expect(withCheckVerb(commented, { phrase: 'say .holdsIn(shopStorage.keys.cart) aloud', verb: 'holdsIn', observes: 'shopStorage.keys.cart' }, 'changedIn')).toBeUndefined();
  });

  // Found by its phrase, never by where it stood when the run was read: the file may have been written since.
  it('changes the definition of the phrase among others that read the same place, on the same line or moved since', () => {
    const sideBySide = `Then.Fact('first').holdsIn(cart, (a) => a); Then.Fact('second').holdsIn(cart, (b) => b);\nThen.Fact('third').holdsIn(cart, (c) => c);\n`;

    expect(withCheckVerb(sideBySide, { phrase: 'second', verb: 'holdsIn', observes: 'cart' }, 'changedIn')).toBe(sideBySide.replace("('second').holdsIn", "('second').changedIn"));
    expect(withCheckVerb(sideBySide, { phrase: 'third', verb: 'holdsIn', observes: 'cart' }, 'changedIn')).toBe(sideBySide.replace("('third').holdsIn", "('third').changedIn"));
  });

  it('writes nothing when two definitions have that phrase', () => {
    const twice = `Then.Fact('kept').holdsIn(cart, (a) => a);\nThen.Fact('kept').holdsIn(cart, (b) => b);\n`;

    expect(withCheckVerb(twice, { phrase: 'kept', verb: 'holdsIn', observes: 'cart' }, 'changedIn')).toBeUndefined();
  });

  // A change is given time by within: held over a window, the check written would be refused when the steps load.
  it('writes nothing for a check that holds over a window, which no verb of a change takes', () => {
    const held = `Then.Fact('kept').holdsIn(cart, throughout('3s'), (lines) => lines);\n`;

    expect(withCheckVerb(held, { phrase: 'kept', verb: 'holdsIn', observes: 'cart' }, 'changedIn')).toBeUndefined();
  });

  it('writes nothing when two checks of the definition read the same place with that verb, none being the one meant', () => {
    const twice = `Then.Fact('kept').holdsIn(cart, (a) => a).holdsIn(cart, (b) => b);\n`;

    expect(withCheckVerb(twice, { phrase: 'kept', verb: 'holdsIn', observes: 'cart' }, 'changedIn')).toBeUndefined();
  });
});
