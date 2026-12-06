import { describe, expect, it } from 'vitest';
import { scenarioGroupsOf } from '../../../../../src/model/judgements/project/migration/scenario-groups';
import type { IncompleteScenario } from '../../../../../src/model/judgements/project/migration/incomplete-scenarios';

const DECLARED = ['Place an order'];
const BACK = { front: false };
const FRONT = { front: true };

function flagged(key: string, ...kinds: IncompleteScenario['problems'][number]['kind'][]): IncompleteScenario {
  return { key, problems: kinds.map((kind) => ({ kind, line: 3 })) };
}

describe('the groups a scenario sits in beside its use cases', () => {
  it('holds in a group exactly the scenarios the incomplete view flags with that problem, one playing a use case included', () => {
    const scenarios = [
      { key: 'raw', actions: ['POST /orders'] },
      { key: 'played', actions: ['Place an order'] },
      { key: 'unknown when', actions: [] },
    ];
    const incomplete = [flagged('raw', 'noUseCase'), flagged('played', 'undefinedStep', 'classicGiven'), flagged('unknown when', 'undefinedStep')];

    expect(Object.fromEntries(scenarioGroupsOf(scenarios, DECLARED, incomplete, BACK))).toEqual({
      raw: ['noUseCase'],
      played: ['undefinedStep'],
      'unknown when': ['undefinedStep'],
    });
  });

  it('sets apart as gestures only a scenario of a front that plays no use case and that the incomplete view does not flag', () => {
    const scenarios = [
      { key: 'gestures', actions: [] },
      { key: 'gestures and a classic given', actions: [] },
    ];

    expect(Object.fromEntries(scenarioGroupsOf(scenarios, DECLARED, [flagged('gestures and a classic given', 'classicGiven')], FRONT))).toEqual({
      gestures: ['gesturesOnly'],
      'gestures and a classic given': ['gesturesOnly'],
    });
  });

  it('sets apart among the other scenarios one of a back that plays no use case and that the incomplete view does not flag', () => {
    expect(Object.fromEntries(scenarioGroupsOf([{ key: 'checks only', actions: [] }], DECLARED, [], BACK))).toEqual({ 'checks only': ['otherScenarios'] });
  });

  it('puts in no group a scenario that plays a declared use case and has neither problem', () => {
    const groups = scenarioGroupsOf([{ key: 'played', actions: ['Place an order'] }], DECLARED, [flagged('played', 'classicThen', 'unassertedEffect')], FRONT);

    expect(groups.get('played')).toEqual([]);
  });

  it('gives a scenario of a front without use case whose step is unrecognized to that group alone, not to the gestures', () => {
    expect(scenarioGroupsOf([{ key: 'typo', actions: [] }], DECLARED, [flagged('typo', 'undefinedStep')], FRONT).get('typo')).toEqual(['undefinedStep']);
  });
});
