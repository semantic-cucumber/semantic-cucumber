import { describe, expect, it } from 'vitest';
import { describeMistypedValues, describeUnknownKeys, mistypedValues, unknownKeys } from '../../../../src/configuration/project/schema/configuration-problems';
import { CATALOGS, createTranslator } from '../../../../src/i18n';

const en = createTranslator(CATALOGS.en, 'en');
const linesOf = (text: string): string[] => text.split('\n').slice(1);
const mistyped = (configuration: unknown): string[] => linesOf(describeMistypedValues(mistypedValues(configuration), en, 'semantic-cucumber.json'));

describe('what is said of a configuration', () => {
  it('advises quotes for a number or a boolean where a string is expected', () => {
    expect(mistyped({ env: { vars: { PORT: 3001, DEBUG: true } } })).toEqual([
      '  env.vars.PORT must be a string, and it is a number. Write the value between quotes.',
      '  env.vars.DEBUG must be a string, and it is a boolean (true or false). Write the value between quotes.',
    ]);
  });

  it('advises no quotes where no string is expected', () => {
    expect(mistyped({ env: 3 })).toEqual(['  env must be an object, and it is a number.']);
  });

  it('names the key of the project a misspelt one meant', () => {
    expect(linesOf(describeUnknownKeys(unknownKeys({ project: { id: 'orders', nmae: 'Orders' } }), en))).toEqual(['  project.nmae is not read. Did you mean project.name?']);
  });

  it('lists the keys accepted there when none is close to the one written', () => {
    expect(linesOf(describeUnknownKeys(unknownKeys({ mocks: { address: 'http://localhost' } }), en))).toEqual(['  mocks.address is not read. The keys accepted there are seenByApp and mountPoints.']);
  });
});
