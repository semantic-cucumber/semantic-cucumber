import { describe, expect, it } from 'vitest';
import { scenariosWithPlainSteps, unusedLegacyBodies } from '../../../src/analysis/declarations/legacy-bodies';
import type { StepOccurrence } from '../../../src/analysis/sources/feature-corpus';
import { StepMatcher } from '../../../src/analysis/phrases/matcher';
import type { StepDeclaration } from '../../../src/analysis/declarations/step-declarations';
import { scenarioKey } from '../../../src/vocabulary/scenario-identity';

const matcher = new StepMatcher([], ['customer']);

const restricted: StepDeclaration = {
  pattern: 'the {customer} email is unconfirmed',
  source: 'the {customer} email is unconfirmed',
  role: 'context',
  operation: 'ActorHasRoles',
  legacy: { deps: [] },
  file: 'steps/user.steps.ts',
  line: 135,
};
const plain: StepDeclaration = { pattern: /^the customer is not enabled$/, source: 'the customer is not enabled', role: 'context', file: 'steps/user.steps.ts', line: 140 };

function step(text: string, scenario: string): StepOccurrence {
  return { text, role: 'context', feature: 'f.feature', scenario, line: 1, scenarioLine: 1, key: scenarioKey('f.feature', 1, scenario) };
}

describe('scenariosWithPlainSteps', () => {
  it('holds the scenarios keeping a step no semantic phrase plays, a regex one included', () => {
    const plainScenarios = scenariosWithPlainSteps(
      [step('the customer email is unconfirmed', 'migrated'), step('the customer email is unconfirmed', 'legacy'), step('the customer is not enabled', 'legacy')],
      [restricted, plain],
      matcher,
    );

    expect([...plainScenarios]).toEqual([scenarioKey('f.feature', 1, 'legacy')]);
  });
});

describe('unusedLegacyBodies', () => {
  it('keeps quiet while a scenario still plays the former body', () => {
    const occurrences = [step('the customer email is unconfirmed', 'legacy'), step('the customer is not enabled', 'legacy')];

    expect(unusedLegacyBodies([restricted, plain], occurrences, matcher)).toEqual([]);
  });

  it('names the former body once every scenario using its phrase is semantic', () => {
    const occurrences = [step('the customer email is unconfirmed', 'migrated'), step('the customer is not enabled', 'elsewhere')];

    expect(unusedLegacyBodies([restricted, plain], occurrences, matcher)).toEqual([
      { source: 'the {customer} email is unconfirmed', file: 'steps/user.steps.ts', line: 135 },
    ]);
  });

  // `check` advised deleting former bodies still played by three scenarios.
  it('keeps quiet on a former body whose phrase uses a built-in type', () => {
    const listing: StepDeclaration = {
      pattern: 'a shipment booked {bookedAt:instant}',
      source: 'a shipment booked {bookedAt:instant}',
      role: 'context',
      operation: 'State',
      legacy: { deps: [] },
      file: 'steps/shipment.steps.ts',
      line: 12,
    };

    expect(unusedLegacyBodies([listing, plain], [step('a shipment booked 8 days ago', 'legacy'), step('the customer is not enabled', 'legacy')], matcher)).toEqual([]);
  });
});
