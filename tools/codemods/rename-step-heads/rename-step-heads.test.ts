import { describe, expect, it } from 'vitest';
import { renameStepHeads } from './rename-step-heads';

const renamed = (source: string) => renameStepHeads(source).content;

describe('renameStepHeads', () => {
  it('gives the three Given heads their new names', () => {
    expect(renamed(`Given.ActorIs('{actorName} is a {actorType}', ({ actorName, actorType }) => createActor(actorName, actorType));`)).toBe(
      `Given.Actor('{actorName} is a {actorType}', ({ actorName, actorType }) => createActor(actorName, actorType));`,
    );
    expect(renamed(`Given.ActorProperty('the {customer} email is unconfirmed', unconfirmedEmail);`)).toBe(`Given.ActorHasProperty('the {customer} email is unconfirmed', unconfirmedEmail);`);
    expect(renamed(`Given.State('the cart holds {sku:word}').applyIn(cartDb, (db, { sku }) => db.seed(sku));`)).toBe(`Given.Fact('the cart holds {sku:word}').applyIn(cartDb, (db, { sku }) => db.seed(sku));`);
  });

  it('moves the two refusals of a screen under Then.UI', () => {
    expect(renamed(`Then.AccessDenied('{actor} is refused the page');\nThen.BusinessRefusal('{actor} is told the cart is empty');`)).toBe(
      `Then.UI.AccessDenied('{actor} is refused the page');\nThen.UI.BusinessRefusal('{actor} is told the cart is empty');`,
    );
  });

  it('renames a head written in a comment or a quoted source as well, since the analysis reads the text', () => {
    expect(renamed('const source = `Given.State("the stock", stockDb, seed);`; // like Given.ActorIs')).toBe('const source = `Given.Fact("the stock", stockDb, seed);`; // like Given.Actor');
  });

  it('renames a head that follows a line break written in a string', () => {
    expect(renamed(String.raw`const source = "Given.State('a');\n\nGiven.State('b');\r\nThen.AccessDenied('c');";`)).toBe(String.raw`const source = "Given.Fact('a');\n\nGiven.Fact('b');\r\nThen.UI.AccessDenied('c');";`);
  });

  it('renames a head written on two lines, and writes it on one', () => {
    expect(renamed(`Given\n  .State('the stock')\n  .applyIn(stockDb, seed);`)).toBe(`Given.Fact('the stock')\n  .applyIn(stockDb, seed);`);
  });

  it('leaves alone a head already renamed and the names that only start alike', () => {
    const untouched = `Then.UI.AccessDenied('…');\nGiven.ActorHasProperty('…', fact);\nGiven.ActorHasRoles('…', roles);\nGiven.Statement('…');\nnew ActorProperty({ name: 'x' });\nstate.Given.Stateful;`;
    expect(renamed(untouched)).toBe(untouched);
  });

  it('counts the heads it renamed', () => {
    expect(renameStepHeads(`Given.State('a');\nGiven.State('b');\nThen.AccessDenied('c');`).renamed).toBe(3);
    expect(renameStepHeads(`When.ActorPerforms('a', act);`).renamed).toBe(0);
  });
});
