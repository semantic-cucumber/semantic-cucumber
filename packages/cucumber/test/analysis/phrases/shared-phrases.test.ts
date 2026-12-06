import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { describeSharedPhraseCollisions, sharedPhraseCollisions } from '../../../src/analysis/phrases/shared-phrases';
import type { KnownDefinition } from '../../../src/vocabulary/steps/suite-definitions';

const en = createTranslator(CATALOGS.en, 'en');

function definition(source: string, semantic: boolean, line: number, matches: RegExp): KnownDefinition {
  return { site: { source, file: 'steps/user.steps.ts', line }, semantic, matches: (text) => matches.test(text) };
}

const semantic = definition('the {customer} email is unconfirmed', true, 135, /^the customer email is unconfirmed$/);
const old = definition('/^the customer email is unconfirmed$/', false, 140, /^the customer email is unconfirmed$/);
const unrelated = definition('/^the customer is not enabled$/', false, 150, /^the customer is not enabled$/);

describe('sharedPhraseCollisions', () => {
  it('names a step that a semantic phrase and an old definition both match', () => {
    const collisions = sharedPhraseCollisions(['the customer email is unconfirmed', 'the customer is not enabled'], [semantic, old, unrelated]);

    expect(collisions).toEqual([{ text: 'the customer email is unconfirmed', semantic: semantic.site, old: [old.site] }]);
  });

  it('says it once per semantic phrase, whatever the number of steps that show it', () => {
    const phrase = definition('the {customer} adds {warehouse:string}', true, 1, /^the customer adds ".*"$/);
    const regex = definition('/^the customer adds "(.*)"$/', false, 2, /^the customer adds ".*"$/);

    expect(sharedPhraseCollisions(['the customer adds "a"', 'the customer adds "b"'], [phrase, regex])).toHaveLength(1);
  });

  it('leaves alone two old definitions, which are not a migration', () => {
    const twin = definition('/^the customer is not .*$/', false, 160, /^the customer is not .*$/);

    expect(sharedPhraseCollisions(['the customer is not enabled'], [unrelated, twin])).toEqual([]);
  });
});

describe('describeSharedPhraseCollisions', () => {
  it('shows both definitions and says to move the old body into .forLegacyScenarios', () => {
    const lines = describeSharedPhraseCollisions([{ text: 'the customer email is unconfirmed', semantic: semantic.site, old: [old.site] }], en);

    expect(lines.join('\n')).toContain('semantic  steps/user.steps.ts:135  the {customer} email is unconfirmed');
    expect(lines.join('\n')).toContain('old       steps/user.steps.ts:140  /^the customer email is unconfirmed$/');
    expect(lines.at(-1)).toContain('.forLegacyScenarios(…)');
  });

  it('says nothing when no phrase collides', () => {
    expect(describeSharedPhraseCollisions([], en)).toEqual([]);
  });
});
