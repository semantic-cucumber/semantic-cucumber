import { describe, expect, it } from 'vitest';
import { CHECK_VERBS, NEGATABLE_VERBS, NEGATIONS, negationOf } from '../../../src/vocabulary/steps/fact-verbs';
import { withOperations } from '../../../src/runtime/steps/semantic-operations';
import { stepHarness } from '../../runtime/steps/play-step';

describe('the verbs of a fact', () => {
  it('names the negation each verb has under .not, the one the library checks', () => {
    expect(negationOf('createdIn')).toBe('notCreatedIn');
    expect(negationOf('changedIn')).toBe('unchangedIn');
    expect(negationOf('appears')).toBe('notAppears');
    expect(negationOf('shown')).toBe('notShown');
    expect(negationOf('holdsIn')).toBeUndefined();
  });

  it('are the verbs a fact chain offers, and the ones it offers under .not', () => {
    const harness = stepHarness();
    const chain = (withOperations(harness.define, { phrases: harness.phrases }) as unknown as { Fact: (phrase: string) => Record<string, unknown> }).Fact('a fact');
    const offered = Object.keys(chain).filter((key) => key !== 'not' && key !== 'forLegacyScenarios');

    expect(offered.sort()).toEqual(CHECK_VERBS.filter((verb) => !NEGATIONS.includes(verb)).sort());
    expect(Object.keys(chain['not'] as object).sort()).toEqual([...NEGATABLE_VERBS].sort());
  });
});
