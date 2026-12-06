import { describe, expect, it } from 'vitest';

import { trialFeatureOf } from './trial-feature';

describe('the two scenarios that put a generated definition on trial', () => {
  it('play the act in the first and its withheld twin in the second, the step checked last in both', () => {
    const feature = trialFeatureOf({
      id: 'created-keyed',
      actor: 'Given Olga is an operator',
      given: ['Given the item "i-0" named "Chair" exists'],
      act: 'When the operator creates the item "i-1" named "Lamp"',
      step: 'Then the item "i-1" called "Lamp" is recorded',
    });

    expect(feature).toBe(
      [
        'Feature: created-keyed',
        '',
        '  Background:',
        '    Given Olga is an operator',
        '',
        '  @family:created-keyed @effect',
        '  Scenario: created-keyed, the effect produced',
        '    Given the item "i-0" named "Chair" exists',
        '    When the operator creates the item "i-1" named "Lamp"',
        '    Then the item "i-1" called "Lamp" is recorded',
        '',
        '  @family:created-keyed @withheld',
        '  Scenario: created-keyed, the effect withheld',
        '    Given the item "i-0" named "Chair" exists',
        '    When the operator creates the item "i-1" named "Lamp", which the bench withholds',
        '    Then the item "i-1" called "Lamp" is recorded',
        '',
      ].join('\n'),
    );
  });

  it('for a Given, pose it before the probe in the first scenario and leave it out of the second', () => {
    const feature = trialFeatureOf({
      id: 'state-row',
      actor: 'Given Olga is an operator',
      step: 'Given the item "i-1" named "Lamp" is on the shelf',
      act: 'When the operator looks up the item "i-1"',
      probe: 'Then the operator is shown the item "i-1" named "Lamp"',
    });

    expect(feature).toBe(
      [
        'Feature: state-row',
        '',
        '  Background:',
        '    Given Olga is an operator',
        '',
        '  @family:state-row @effect',
        '  Scenario: state-row, the effect produced',
        '    Given the item "i-1" named "Lamp" is on the shelf',
        '    When the operator looks up the item "i-1"',
        '    Then the operator is shown the item "i-1" named "Lamp"',
        '',
        '  @family:state-row @withheld',
        '  Scenario: state-row, the effect withheld',
        '    When the operator looks up the item "i-1"',
        '    Then the operator is shown the item "i-1" named "Lamp"',
        '',
      ].join('\n'),
    );
  });

  it('played with other values, put on trial the phrase with those values, not the one the assistant was given', () => {
    const feature = trialFeatureOf({
      id: 'state-row-other',
      actor: 'Given Olga is an operator',
      step: 'Given the item "i-1" named "Lamp" is on the shelf',
      act: 'When the operator looks up the item "i-1"',
      probe: 'Then the operator is shown the item "i-1" named "Lamp"',
      playedAs: {
        step: 'Given the item "i-2" named "Chair" is on the shelf',
        act: 'When the operator looks up the item "i-2"',
        probe: 'Then the operator is shown the item "i-2" named "Chair"',
      },
    });

    expect(feature.split('\n').filter((line) => line.startsWith('    '))).toEqual([
      '    Given Olga is an operator',
      '    Given the item "i-2" named "Chair" is on the shelf',
      '    When the operator looks up the item "i-2"',
      '    Then the operator is shown the item "i-2" named "Chair"',
      '    When the operator looks up the item "i-2"',
      '    Then the operator is shown the item "i-2" named "Chair"',
    ]);
  });

  it('for a When, check what it left with the values of its step in the first scenario, and with other values in the second', () => {
    const feature = trialFeatureOf({
      id: 'when-existing',
      actor: 'Given Olga is an operator',
      step: 'When the operator adds the item "i-3" named "Vase"',
      probe: 'Then the shelf holds the item "i-3" named "Vase"',
      otherwise: 'Then the shelf holds the item "i-3" named "Pot"',
    });

    expect(feature.split('\n').filter((line) => line.startsWith('    '))).toEqual([
      '    Given Olga is an operator',
      '    When the operator adds the item "i-3" named "Vase"',
      '    Then the shelf holds the item "i-3" named "Vase"',
      '    When the operator adds the item "i-3" named "Vase"',
      '    Then the shelf holds the item "i-3" named "Pot"',
    ]);
  });

  it('for a check of absence, play the withheld twin where the check must pass', () => {
    const feature = trialFeatureOf({
      id: 'not-created',
      actor: 'Given Olga is an operator',
      act: 'When the operator creates the item "i-1" named "Lamp"',
      step: 'Then no item is recorded',
      checksAbsence: true,
    });

    expect(feature.split('\n').filter((line) => line.trimStart().startsWith('When'))).toEqual([
      '    When the operator creates the item "i-1" named "Lamp", which the bench withholds',
      '    When the operator creates the item "i-1" named "Lamp"',
    ]);
  });
});
